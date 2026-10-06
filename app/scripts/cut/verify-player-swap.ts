/**
 * GATE PREVIEW LIỀN MẠCH QUA MỐI NỐI NGUỒN (FC-09, 22/08) — VideoPlayer THẬT trong jsdom, store
 * thật, hai `<video>` xen kẽ.
 *
 * GỐC BỆNH (bản một element): tới ranh giới A→B là đổi `src` → loadstart → loadedmetadata → seek
 * mồi → play; trên file 4K trong WKWebView mỗi bước một vòng I/O — khựng 0,5–2 s đúng chỗ người
 * dựng cần xem chuyển cảnh. HÀNH VI ĐÍCH gate canh:
 *
 *   1. Hàm thuần: `upcomingSourceSwitch` chỉ báo nguồn KHÁC, trong PRELOAD_AHEAD_SEC, không báo
 *      khi clip kế cùng nguồn / xa / đang giữa cú đổi; `deriveSlots` hoán đổi khe khi khe rỗi đã
 *      giữ đúng URL, đổi nguội khi không, không bao giờ nạp trùng.
 *   2. DOM: cách ranh giới > 2 s ⇒ MỘT <video>; vào trong 2 s ⇒ khe rỗi xuất hiện với src của
 *      nguồn kế, vai `standby`, opacity 0, mồi tới startTime clip kế khi metadata về.
 *   3. Tới ranh giới (ended của A lúc đang phát): `videoUrl` đổi sang B ⇒ CÙNG NODE DOM của khe
 *      rỗi thành `active` (không mount lại, `src` không đổi), element A cũ thành rỗi và được thả;
 *      không có loadstart nào; play() được gọi lên element B; playhead = 60; không có tấm che
 *      (hasFrame giữ từ khe rỗi); isPlaying còn bật.
 *   4. Nguồn kế decode lỗi ⇒ khe rỗi gỡ, ranh giới đổi nguội (src đổi trên khe hoạt động) — bản
 *      cũ còn sống làm đường lui.
 *
 * jsdom không có HTMLMediaElement thật: play/pause/load/readyState/rVFC được vá ở đây (ghi sổ),
 * còn `currentTime` jsdom giữ như một số thường — đủ để đo «ai được mồi tới đâu».
 *
 * Chạy: npx tsx scripts/cut/verify-player-swap.ts   (nằm trong npm run check:cut)
 */
import { moMoiTruong } from './dom-that';
import type { ProbeResult } from '../../src/cut/core/types';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

function probeOf(durationSec: number, startTimeSec = 0): ProbeResult {
  return { durationSec, startTimeSec, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] };
}
const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };
const B = { path: '/tmp/nguon-B.mov', name: 'nguon-B.mov', sizeBytes: 222 };
const C = { path: '/tmp/nguon-C.mp4', name: 'nguon-C.mp4', sizeBytes: 333 };
const URL_A = 'blob:http://localhost/A';
const URL_B = 'blob:http://localhost/B';
const URL_C = 'blob:http://localhost/C';

async function main() {
  console.log('\n═══ FC-09: hai <video> xen kẽ — preload nguồn kế, hoán đổi không tải lại\n');
  const { win } = moMoiTruong();

  // ── Vá HTMLMediaElement của jsdom: sổ ghi play/load, readyState theo từng element ─────────
  const soPlay: Element[] = [];
  const soLoad: Element[] = [];
  const playMuted: { el: Element; muted: boolean; role: string | undefined }[] = [];
  const readyOf = new WeakMap<Element, number>();
  // dom-that không gán HTMLMediaElement lên global — VideoPlayer đọc hằng HAVE_METADATA của nó.
  (globalThis as any).HTMLMediaElement = win.HTMLMediaElement;
  const proto = win.HTMLMediaElement.prototype;
  proto.play = function (this: HTMLVideoElement) { soPlay.push(this); playMuted.push({ el: this, muted: this.muted, role: this.dataset.videoRole }); return Promise.resolve(); };
  proto.pause = function () {};
  proto.load = function (this: HTMLVideoElement) { soLoad.push(this); };
  Object.defineProperty(proto, 'readyState', { get(this: Element) { return readyOf.get(this) ?? 0; }, configurable: true });
  const datRs = (el: Element, rs: number) => readyOf.set(el, rs);
  const banSuKien = (el: Element, type: string) => el.dispatchEvent(new win.Event(type));

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { VideoPlayer, datKhoiDongBo } = await import('../../src/cut/components/VideoPlayer');
  const { upcomingSourceSwitch, previewKeyOf, PRELOAD_AHEAD_SEC } = await import('../../src/cut/store/timeMap');
  const { deriveSlots, EMPTY_SLOTS } = await import('../../src/cut/components/videoSlots');

  // ── Dàn cảnh: A [0,60) tại [0,60) · B [0,90) tại [60,150) — cùng track của gate player-map ──
  const s = useStore.getState();
  s.clearAll();
  s.setSourceRef(A);
  s.setProbe(probeOf(60));
  s.setVideoSource(URL_A, A.name, 60);
  s.loadSourceClip(A.name, 60);
  const idB = useStore.getState().addSourceEntry(B)!;
  useStore.getState().loadSourceClip(B.name, 90, { append: true, sourceId: idB });
  useStore.getState().updateSourceMedia(idB, { probe: probeOf(90), url: URL_B });
  const mainId = useStore.getState().sources[0].id;
  const segs = () => useStore.getState().segments;

  // ── 1. Hàm thuần ─────────────────────────────────────────────────────────────────────────
  console.log('─── 1. upcomingSourceSwitch / deriveSlots');
  const keyA = previewKeyOf(null, mainId);
  const keyB = previewKeyOf(idB, mainId);
  check('playhead 50 (cách B 10 s) ⇒ null (chưa tới lúc)', upcomingSourceSwitch(segs(), 50, keyA, mainId) === null);
  const u = upcomingSourceSwitch(segs(), 58.5, keyA, mainId);
  check(`playhead 58,5 ⇒ (nguồn B, mồi 0, ranh giới 60)`, u?.sourceKey === idB && u.sourceTime === 0 && u.timelineStart === 60, JSON.stringify(u));
  check('đúng ngưỡng PRELOAD_AHEAD_SEC: 60-2 báo, 60-2-0,01 không', upcomingSourceSwitch(segs(), 60 - PRELOAD_AHEAD_SEC, keyA, mainId) !== null && upcomingSourceSwitch(segs(), 60 - PRELOAD_AHEAD_SEC - 0.01, keyA, mainId) === null);
  check('preview đang là B, playhead trên clip A (giữa cú đổi) ⇒ báo A tại vị trí playhead', (() => { const r = upcomingSourceSwitch(segs(), 59, keyB, mainId); return r?.sourceKey === '' && Math.abs((r?.sourceTime ?? -1) - 59) < 1e-9; })());
  check('preview B, playhead 149 ⇒ phía trước hết clip ⇒ null', upcomingSourceSwitch(segs(), 149, keyB, mainId) === null);
  {
    // Cùng nguồn: A[50,60) rồi A[0,50) xếp sau ⇒ clip kế cùng nguồn ⇒ không cần khe rỗi.
    const cung = [
      { ...segs()[0], id: 'a1', startTime: 50, endTime: 60, timelineStart: 0, isSource: false },
      { ...segs()[0], id: 'a2', startTime: 0, endTime: 50, timelineStart: 10, isSource: false },
    ];
    check('clip kế CÙNG nguồn ⇒ null', upcomingSourceSwitch(cung, 9, '', mainId) === null);
  }
  check('khe trống trước clip B (preview A, playhead 59,5 ngoài clip) vẫn báo B', (() => {
    const khe = segs().map((x) => (x.sourceId === idB ? x : { ...x, endTime: 59, }));
    return upcomingSourceSwitch(khe, 59.5, keyA, mainId)?.sourceKey === idB;
  })());
  {
    const many = [
      { ...segs()[0], id: 'a1', startTime: 0, endTime: 1, timelineStart: 0 },
      { ...segs()[0], id: 'a2', startTime: 1, endTime: 1.5, timelineStart: 1 },
      { ...segs()[1], id: 'b', timelineStart: 1.5 },
    ];
    check('nạp nguồn B sớm xuyên qua split A dài 0,5s', upcomingSourceSwitch(many, .3, keyA, mainId)?.sourceKey === idB);
  }
  {
    /* `spliceAt` (17/09, review R1) = nơi cú hoán đổi XẢY RA (đuôi chuỗi clip đang phát), tách khỏi
       `timelineStart` = nơi clip kế BẮT ĐẦU. Hai clip sát nhau thì bằng nhau; có khe trống thì khác. */
    check('clip sát nhau ⇒ spliceAt = timelineStart = 60', u?.spliceAt === 60, JSON.stringify(u));
    const khe = [
      { ...segs()[0], id: 'a1', startTime: 0, endTime: 50, timelineStart: 0 },
      { ...segs()[1], id: 'b', timelineStart: 58 },
    ];
    const r = upcomingSourceSwitch(khe, 47, keyA, mainId);
    check('khe trống 8 s trước clip B: playhead 47 ⇒ vẫn báo B (mối nối ở 50, cách 3 s) với spliceAt 50 · timelineStart 58',
      r?.sourceKey === idB && r.spliceAt === 50 && r.timelineStart === 58, JSON.stringify(r));
    check('… playhead 45 (mối nối cách 5 s > PRELOAD_AHEAD_SEC) ⇒ null', upcomingSourceSwitch(khe, 45, keyA, mainId) === null);
    const xuyen = [
      { ...segs()[0], id: 'a1', startTime: 0, endTime: 30, timelineStart: 0 },
      { ...segs()[0], id: 'a2', startTime: 40, endTime: 50, timelineStart: 30 },
      { ...segs()[1], id: 'b', timelineStart: 40 },
    ];
    const rx = upcomingSourceSwitch(xuyen, 37, keyA, mainId);
    check('nhìn xuyên split cùng nguồn: spliceAt = đuôi split CUỐI (40)', rx?.spliceAt === 40 && rx.timelineStart === 40, JSON.stringify(rx));
    check('… đứng ở split ĐẦU, mối nối còn 12 s ⇒ null', upcomingSourceSwitch(xuyen, 28, keyA, mainId) === null);
  }
  // deriveSlots
  check('deriveSlots: không còn gì trên màn (activeUrl null) ⇒ khe rỗi KHÔNG giữ nguồn cũ', (() => {
    const r = deriveSlots({ active: 1, urls: [URL_A, URL_B] }, null, null);
    return r.slots.urls[0] === null && r.slots.urls[1] === null;
  })());
  const d0 = deriveSlots(EMPTY_SLOTS, URL_A, null);
  check('deriveSlots: trống + A ⇒ khe 0 = A, không hoán đổi', d0.slots.active === 0 && d0.slots.urls[0] === URL_A && d0.slots.urls[1] === null && !d0.swapped);
  const d1 = deriveSlots(d0.slots, URL_A, URL_B);
  check('… + muốn nạp B ⇒ khe 1 = B', d1.slots.urls[1] === URL_B && d1.slots.active === 0);
  const d2 = deriveSlots(d1.slots, URL_B, null);
  // 17/09: khe rỗi GIỮ nguồn cũ (A) — thả = `load()` tháo decoder 4K chặn main-thread 210–280 ms ngay sau hoán đổi.
  check('store đổi sang B khi khe 1 đã giữ B ⇒ HOÁN ĐỔI (active=1, swapped, src không đổi, khe 0 GIỮ A)', d2.slots.active === 1 && d2.swapped && d2.slots.urls[1] === URL_B && d2.slots.urls[0] === URL_A, JSON.stringify(d2));
  const d2b = deriveSlots(d2.slots, URL_B, URL_C);
  check('cần nguồn thứ ba ⇒ khe 0 đổi src sang C (tháo + nạp một lượt)', d2b.slots.urls[0] === URL_C && d2b.slots.active === 1 && !d2b.swapped, JSON.stringify(d2b));
  check('quay về A khi khe 0 còn giữ A ⇒ hoán đổi, không nạp lại', deriveSlots(d2.slots, URL_A, null).swapped === true);
  check('khe rỗi giữ URL decode lỗi ⇒ thả (thaUrl)', deriveSlots(d2.slots, URL_B, null, URL_A).slots.urls[0] === null);
  const d3 = deriveSlots(d0.slots, URL_B, null);
  check('store đổi sang B khi KHÔNG nạp sẵn ⇒ đổi nguội (khe 0 nhận B, không swapped)', d3.slots.active === 0 && d3.slots.urls[0] === URL_B && !d3.swapped);
  check('muốn nạp sẵn chính URL đang xem ⇒ khe rỗi vẫn trống', deriveSlots(d0.slots, URL_A, URL_A).slots.urls[1] === null);
  check('không đổi gì ⇒ trả đúng tham chiếu cũ', deriveSlots(d1.slots, URL_A, URL_B).slots === d1.slots);

  // ── 2. DOM: mount VideoPlayer ─────────────────────────────────────────────────────────────
  console.log('\n─── 2. Mount VideoPlayer: khe rỗi xuất hiện khi vào trong 2 s');
  useStore.getState().setCurrentTime(50);
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer)));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
  // Khe trống vẫn mount (vai 'empty') — đếm theo element CÓ src.
  const videos = () => (Array.from(host.querySelectorAll('video')) as HTMLVideoElement[]).filter((v) => v.getAttribute('src') !== null);
  const active = () => host.querySelector('video[data-video-role="active"]') as HTMLVideoElement | null;
  const standby = () => host.querySelector('video[data-video-role="standby"]') as HTMLVideoElement | null;
  check('cách ranh giới 10 s ⇒ đúng MỘT <video>, src A, vai active', videos().length === 1 && active()?.getAttribute('src') === URL_A, `${videos().length} video`);
  const elA = active()!;
  // Element A «có metadata + ảnh»: loadedmetadata → ready, seeked → có ảnh (không rVFC trong jsdom).
  datRs(elA, 4);
  await act(async () => {
    banSuKien(elA, 'loadedmetadata');
    banSuKien(elA, 'seeked');
  });
  check('A sẵn sàng: không còn tấm che bg-canvas', !host.querySelector('.bg-canvas.absolute'));

  await act(async () => {
    useStore.getState().setCurrentTime(58.5);
  });
  check('vào trong 2 s ⇒ HAI <video>: khe rỗi src B, vai standby, opacity 0, aria-hidden',
    videos().length === 2 && standby()?.getAttribute('src') === URL_B && standby()?.style.opacity === '0' && standby()?.getAttribute('aria-hidden') === 'true',
    `${videos().length} video, standby src=${standby()?.getAttribute('src')}`);
  check('khe hoạt động vẫn là node A, src A', active() === elA && elA.getAttribute('src') === URL_A);
  const elB = standby()!;
  elB.currentTime = 33; // giá trị rác — metadata về phải mồi lại
  datRs(elB, 1);
  await act(async () => {
    banSuKien(elB, 'loadedmetadata');
  });
  check('metadata của khe rỗi về ⇒ mồi tới startTime clip B (0)', elB.currentTime === 0, `ct=${elB.currentTime}`);
  datRs(elB, 4);
  await act(async () => {
    banSuKien(elB, 'seeked');
  });
  const playTruoc = soPlay.length;
  const loadTruoc = soLoad.length;

  // 17/09: lùi ra xa ⇒ khe rỗi GIỮ B (không gỡ src, không load()) — tháo decoder 4K là cú chặn main-thread 210–280 ms đo trên bản cài; hai khe ⇒ tối đa hai decoder.
  await act(async () => {
    useStore.getState().setCurrentTime(40);
  });
  check('lùi ra xa ranh giới ⇒ khe rỗi GIỮ src B, KHÔNG load() (không tháo decoder vô ích)', videos().length === 2 && elB.getAttribute('src') === URL_B && soLoad.length === loadTruoc, `${videos().length} video, src B=${elB.getAttribute('src')}, load +${soLoad.length - loadTruoc}`);
  await act(async () => {
    useStore.getState().setCurrentTime(58.5);
  });
  const elB2 = standby()!;
  check('vào lại ⇒ khe rỗi nạp B lại (cùng node khe 1)', elB2 === elB && elB2.getAttribute('src') === URL_B);
  datRs(elB2, 1);
  await act(async () => {
    banSuKien(elB2, 'loadedmetadata');
  });
  datRs(elB2, 4);
  await act(async () => {
    banSuKien(elB2, 'seeked');
  });

  // ── 3. Tới ranh giới lúc đang phát: hoán đổi, không tải lại ─────────────────────────────
  console.log('\n─── 3. ended của A lúc đang phát ⇒ hoán đổi khe');
  await act(async () => {
    useStore.getState().setIsPlaying(true);
  });
  const loadStartDem = { n: 0 };
  elB.addEventListener('loadstart', () => { loadStartDem.n += 1; });
  const playTruocSwap = soPlay.length;
  elA.currentTime = 60; // ended ⇒ currentTime == duration
  await act(async () => {
    banSuKien(elA, 'ended');
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  const st = useStore.getState();
  check('playhead nhảy tới mép B (60) và isPlaying còn bật', Math.abs(st.currentTime - 60) < 0.05 && st.isPlaying === true, `t=${st.currentTime} playing=${st.isPlaying}`);
  check('preview đổi sang B (videoUrl = URL_B)', st.previewSourceId === idB && st.videoUrl === URL_B);
  check('CÙNG NODE khe rỗi thành active — không mount lại, src không đổi', active() === elB && elB.getAttribute('src') === URL_B && videos().length >= 1, `active===elB: ${active() === elB}`);
  check('không có loadstart nào trên element B (không tải lại)', loadStartDem.n === 0, `${loadStartDem.n}`);
  check('play() được gọi lên element B sau hoán đổi', soPlay.slice(playTruocSwap).includes(elB), `play sau swap: ${soPlay.length - playTruocSwap}`);
  check('không có tấm che bg-canvas (ảnh giữ từ khe rỗi)', !host.querySelector('.bg-canvas.absolute'));
  check('element A cũ không còn là active; khe A GIỮ src A (17/09: không tháo decoder ngay sau hoán đổi)', active() !== elA && elA.getAttribute('src') === URL_A && !soLoad.includes(elA), `src A = ${elA.getAttribute('src')}`);
  check('element B ngồi ở source-time 0 (đã mồi), không seek lại', Math.abs(elB.currentTime - 0) < 0.05, `ct=${elB.currentTime}`);
  check('khe rỗi không chạy lúc timeline đang dừng', !soPlay.slice(0, playTruoc).includes(elB));
  const warmCalls = playMuted.filter(p => p.el === elB && p.role === 'standby');
  // Khe rỗi còn ẩn KHÔNG được play() — mục 7 bật rVFC giả và canh đủ hợp đồng ấy; jsdom ở các mục 2–6 không có rVFC,
  // nên ở đây chỉ canh phần lưới an toàn: ≤ 1 lần, luôn câm.
  check('khe rỗi được bấm phát nhiều nhất MỘT lần trước hoán đổi, luôn tắt tiếng khi còn là standby', warmCalls.length <= 1 && warmCalls.every(p => p.muted));

  // ── 4. Nguồn kế lỗi decode ⇒ đổi nguội (đường lui của bản cũ) ─────────────────────────────
  console.log('\n─── 4. Khe rỗi lỗi ⇒ gỡ, ranh giới đổi nguội');
  await act(async () => {
    useStore.getState().setIsPlaying(false);
  });
  // Quay về A để có ranh giới A→B lần nữa.
  await act(async () => {
    useStore.getState().setCurrentTime(30);
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  check('về clip A ⇒ preview A', useStore.getState().previewSourceId === mainId, `${useStore.getState().previewSourceId}`);
  const actA = active()!;
  datRs(actA, 4);
  await act(async () => {
    banSuKien(actA, 'loadedmetadata');
    banSuKien(actA, 'seeked');
  });
  await act(async () => {
    useStore.getState().setCurrentTime(58.5);
  });
  const sbB = standby();
  check('khe rỗi lại nạp B', sbB?.getAttribute('src') === URL_B);
  await act(async () => {
    if (sbB) banSuKien(sbB, 'error');
  });
  check('khe rỗi báo error ⇒ bị gỡ, chỉ còn một <video>', videos().length === 1 && !standby(), `${videos().length}`);
  await act(async () => {
    useStore.getState().setCurrentTime(65);
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  check('tới B ⇒ đổi NGUỘI trên khe hoạt động (src đổi sang B, vẫn một <video>)', active()?.getAttribute('src') === URL_B && videos().length === 1, `src=${active()?.getAttribute('src')} n=${videos().length}`);

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * 5. FC-01 (vòng 4, 06/09) — PHÁT XUYÊN **HAI** MỐI NỐI, CÓ MỘT DẢI NHẠC DÀI HƠN HÌNH
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * VÌ SAO PHẢI CÓ MỤC NÀY TRONG KHI MỤC 3 ĐÃ XANH TỪ 22/08: mục 3 đo ĐÚNG MỘT mối nối rồi dừng.
   * Bệnh Đại ca báo («chạy hết source đầu thì đứng, nút vẫn sáng như đang phát») nằm ở mối nối
   * THỨ HAI, và chỉ lộ ra khi có một add-in dài hơn hình — vì lúc ấy máy đuôi mới nhận cú `done`
   * sai và giữ `isPlaying` bật trên một khung đứng.
   *
   * CƠ CHẾ (đo bằng repro `VideoPlayer` thật, xem `store/timeMap.ts` §autoAdvanceDecision):
   * `handleEnded` của element B đặt playhead vào đầu clip C và effect đổi preview ghi
   * `previewSourceId = C` NGAY; thẻ `<video>` chỉ đổi ở lượt render KẾ. Trong cửa sổ ấy, effect
   * play hỏi `autoAdvanceDecision` bằng đồng hồ 90 s của element B với bản đồ clip của nguồn C
   * (dài 30 s) ⇒ «C xong rồi» ⇒ hết timeline ⇒ vào đuôi tại 180 trong khi C chưa chiếu gì.
   *
   * PHÉP ĐỎ TRƯỚC BẢN VÁ: playhead 180 (không phải 150) và có `[data-phat-duoi]`.
   */
  console.log('\n─── 5. FC-01: hai mối nối liên tiếp + nhạc dài hơn hình');
  {
    const idC = useStore.getState().addSourceEntry(C)!;
    useStore.getState().loadSourceClip(C.name, 30, { append: true, sourceId: idC });
    useStore.getState().updateSourceMedia(idC, { probe: probeOf(30), url: URL_C });
    useStore.getState().addMusicTrack({
      id: 'nhac-fc01', title: 'nhac.mp3', audioUrl: 'blob:http://localhost/nhac',
      startTime: 0, duration: 400, volume: 1, isMuted: false, sourceOffsetSec: 0, sourceDurationSec: 400,
    } as never);
    check('dàn cảnh: A[0,60) · B[60,150) · C[150,180) và một dải nhạc tới 400 s',
      useStore.getState().segments.length === 3 && useStore.getState().musicTracks.length === 1);

    // Về nguồn A, sát mối nối thứ nhất.
    await act(async () => { useStore.getState().setCurrentTime(59.5); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const elA2 = active()!;
    datRs(elA2, 4);
    await act(async () => {
      banSuKien(elA2, 'loadedmetadata');
      banSuKien(elA2, 'seeked');
    });
    await act(async () => { useStore.getState().setIsPlaying(true); });

    // ── MỐI NỐI 1: A → B ─────────────────────────────────────────────────────────────────
    elA2.currentTime = 60;
    await act(async () => { banSuKien(elA2, 'ended'); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const st5a = useStore.getState();
    check('mối nối 1 ⇒ playhead 60, preview B, còn phát', Math.abs(st5a.currentTime - 60) < 0.05 && st5a.previewSourceId === idB && st5a.isPlaying,
      `t=${st5a.currentTime} preview=${st5a.previewSourceId} playing=${st5a.isPlaying}`);

    // ── MỐI NỐI 2: B → C — chính chỗ bệnh ────────────────────────────────────────────────
    const elB3 = active()!;
    datRs(elB3, 4);
    await act(async () => { banSuKien(elB3, 'loadedmetadata'); banSuKien(elB3, 'seeked'); });
    await act(async () => { useStore.getState().setCurrentTime(149.5); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    elB3.currentTime = 90; // đuôi FILE B — đồng hồ này KHÔNG được nói thay cho nguồn C
    await act(async () => { banSuKien(elB3, 'ended'); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const st5b = useStore.getState();
    check('mối nối 2 ⇒ playhead ĐẦU clip C (150), KHÔNG nhảy tới đuôi timeline',
      Math.abs(st5b.currentTime - 150) < 0.6, `t=${st5b.currentTime} (bản cũ: 180)`);
    check('mối nối 2 ⇒ preview đổi sang C và vẫn đang phát', st5b.previewSourceId === idC && st5b.isPlaying === true,
      `preview=${st5b.previewSourceId} playing=${st5b.isPlaying}`);
    check('KHÔNG vào máy đuôi (không có khung đen) khi clip C chưa chiếu một khung nào',
      !host.querySelector('[data-phat-duoi]'), 'khung đen đã hiện — đuôi vào sớm cả một clip');
    await act(async () => { useStore.getState().setIsPlaying(false); });
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * 6. FC-03 (vòng 4, 06/09) — KẾT QUẢ SEEK VỀ MUỘN KHÔNG ĐƯỢC GHI ĐÈ VỊ TRÍ VỪA CHỌN
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Đại ca: lướt REC nhanh thì giật. Mỗi `mousemove` là một cú `currentTime =`; WebKit trả
   * `seeked` của cú TRƯỚC khi con trỏ đã đi xa, `publishFromElement` nghe theo và kéo REC lùi.
   * Đo bằng repro có độ trễ (`scripts/cut/_repro-luot.ts` lúc dựng mũi): 14 lần REC bị kéo lùi
   * trong một cú lướt có đổi hướng; sau bản vá còn 0, và số lượt nạp `<video>` từ 8 xuống 5.
   *
   * PHÉP ĐỎ TRƯỚC BẢN VÁ: playhead bị kéo về 3.
   */
  console.log('\n─── 6. FC-03: `seeked` về muộn không kéo được playhead');
  {
    await act(async () => { useStore.getState().setCurrentTime(10); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const el6 = active()!;
    datRs(el6, 4);
    await act(async () => { banSuKien(el6, 'loadedmetadata'); banSuKien(el6, 'seeked'); });
    await act(async () => { useStore.getState().setCurrentTime(40); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const truoc6 = useStore.getState().currentTime;
    // Kết quả VỀ MUỘN của một cú seek đã bị bỏ: element báo đang ở giây 3.
    el6.currentTime = 3;
    await act(async () => { banSuKien(el6, 'seeked'); });
    check('đang DỪNG: `seeked` của cú cũ (giây 3) KHÔNG kéo playhead khỏi 40',
      Math.abs(useStore.getState().currentTime - truoc6) < 1e-6, `t=${useStore.getState().currentTime} (bản cũ: 3)`);
    // Câu trả lời của chính cú seek hiện tại (lệch một khung) thì VẪN được publish — nếu chặn cả
    // ca này thì effect sync và element seek đuổi nhau vô tận.
    const el6b = active()!;
    el6b.currentTime = 40.02;
    await act(async () => { banSuKien(el6b, 'seeked'); });
    check('… nhưng câu trả lời của cú seek HIỆN TẠI (lệch 0,02 s) vẫn được nghe',
      Math.abs(useStore.getState().currentTime - 40.02) < 0.05, `t=${useStore.getState().currentTime}`);
  }

  await act(async () => {
    root.unmount();
  });

  /* ── 7. MỐI NỐI QUA KHE RỖI: ĐỖ ĐÚNG ĐIỂM VÀO → LẬT VAI THEO KHUNG → PHÁT ──────────────────────────────────────
     Bất biến: thẻ rỗi KHÔNG được tiến qua điểm vào lúc còn ẨN — cho nó phát trước (hâm nóng, play() sớm) là các khung
     đầu clip được TRÌNH khi chưa ai thấy (đo trên bản cài: X3/X4/X5 bỏ 2–4 khung).
     Hợp đồng: khe rỗi ĐỖ ĐÚNG điểm vào, không một cú play() nào lên nó khi còn ẩn; khung HỢP LỆ CUỐI của thẻ ra ⇒
     hẹn; khung kế (đã qua điểm ra) ⇒ LẬT NGAY trong cùng lượt (thẻ ra dừng, thẻ vào thành active, thước = đúng mốc,
     nguồn preview đổi), thẻ vào `play()` lúc ĐÃ là active và còn CÂM, mở tiếng ở khung tiến đầu; sau lật KHÔNG seek
     thẻ vào; dừng phát khi đã hẹn ⇒ không lật. rVFC là vật giả NHIỀU callback mỗi thẻ (máy phát + chờ đỗ + chờ mở tiếng
     cùng xin khung của một thẻ). Đồng hồ `now` = `performance.now()` thật để vòng rAF hẹn lật so cùng một thước. */
  console.log('\n─── 7. Gói A: đỗ ĐÚNG điểm vào → lật vai theo khung → phát câm rồi mở tiếng; không khung nào trình lúc còn ẩn');
  /* §7–§16 canh ĐƯỜNG KHÔNG BÒ (`play()` sau lật) — đường của mọi mối nối mà khe rỗi không bò được (pts khung đỗ chưa biết,
     dự án có clip giữ khung, cờ tắt). Đường BÒ (26/09) có hợp đồng riêng ở §17. */
  datKhoiDongBo(false);
  const ds7 = useStore.getState().segments; // dàn cảnh A · B · C cho §17
  {
    const cb7 = new Map<Element, ((n: number, m: { mediaTime: number }) => void)[]>();
    (proto as any).requestVideoFrameCallback = function (this: Element, cb: any) { const l = cb7.get(this) ?? []; l.push(cb); cb7.set(this, l); return l.length; };
    (proto as any).cancelVideoFrameCallback = function () {};
    /** Thẻ trình một khung ở giây nguồn `mt`: đồng hồ thẻ dời tới đó (không phải cú seek của app), mọi rVFC đang chờ nổ. */
    const ban = async (el: HTMLVideoElement, mt: number, soGan?: number[]) => {
      el.currentTime = mt;
      if (soGan) soGan.length = 0;
      const l = cb7.get(el) ?? [];
      cb7.delete(el);
      await act(async () => { const now = performance.now(); for (const f of l) f(now, { mediaTime: mt }); await new Promise((r) => setTimeout(r, 5)); });
    };
    const theoDoiGan7 = (el: HTMLVideoElement) => {
      const so: number[] = [];
      let gt = el.currentTime;
      Object.defineProperty(el, 'currentTime', { configurable: true, get: () => gt, set: (v: number) => { so.push(v); gt = v; } });
      return so;
    };
    const root7 = createRoot(host);
    await act(async () => { root7.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(58); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const a7 = active()!;
    datRs(a7, 4);
    a7.currentTime = 58;
    await act(async () => { banSuKien(a7, 'loadedmetadata'); banSuKien(a7, 'seeked'); });
    await act(async () => { useStore.getState().setCurrentTime(58.2); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const b7 = standby()!;
    check('7 · dàn cảnh: A đang xem, khe rỗi giữ B', !!a7 && !!b7 && a7.getAttribute('src') === URL_A && b7.getAttribute('src') === URL_B,
      `${a7?.getAttribute('src')} / ${b7?.getAttribute('src')}`);
    datRs(b7, 4);
    b7.currentTime = 12; // rác — metadata về phải ĐỖ đúng chỗ
    const ganB = theoDoiGan7(b7);
    const ganA = theoDoiGan7(a7);
    let pauseA = 0;
    const pauseGocA = (a7 as any).pause;
    (a7 as any).pause = () => { pauseA += 1; return pauseGocA?.call(a7); };
    await act(async () => { banSuKien(b7, 'loadedmetadata'); });
    check('7 · metadata về ⇒ khe rỗi ĐỖ ĐÚNG điểm vào 0 (một cú seek, không lùi hai khung)', ganB.length === 1 && ganB[0] === 0, JSON.stringify(ganB));
    await ban(b7, 0); // khung điểm vào được TRÌNH (ẩn) ⇒ khe rỗi sẵn sàng
    await act(async () => { useStore.getState().setIsPlaying(true); });
    const playB = () => playMuted.filter((q) => q.el === b7);
    const p0 = playB().length;
    for (const mt of [58.5, 59.2, 59.6, 59.9]) await ban(a7, mt, ganA);
    check('7 · còn 1,5 → 0,1 s: KHÔNG một cú play() nào lên khe rỗi (không hâm nóng, không bấm sớm — thẻ không được tiến qua điểm vào lúc còn ẩn)',
      playB().length === p0 && active() === a7, `${playB().length - p0} lần`);
    await ban(a7, 60 - 1 / 30, ganA);
    check('7 · khung HỢP LỆ CUỐI của A (59,967) ⇒ chỉ HẸN lật: A vẫn đang xem, B chưa phát',
      active() === a7 && playB().length === p0 && useStore.getState().previewSourceId !== idB, `active=A:${active() === a7}`);
    ganB.length = 0;
    /* Sổ GHI `muted` của B: từ lúc lật tới khung tiến đầu KHÔNG được có một cú mở tiếng nào — kể cả cú mở rồi câm lại
       ngay trong cùng lượt commit (biên nhận native 18:36: React mở tiếng thẻ vừa lật, `applyMute` câm lại trước
       `play()` ⇒ khung điểm vào đứng 165–500 ms; khung xem câm 52–67 ms). */
    const ghiMuted: boolean[] = [];
    {
      const mo = Object.getOwnPropertyDescriptor(win.HTMLMediaElement.prototype, 'muted')!;
      Object.defineProperty(b7, 'muted', { configurable: true, get() { return mo.get!.call(b7); }, set(v: boolean) { ghiMuted.push(v); mo.set!.call(b7, v); } });
    }
    // Khung kế đã ở điểm ra ⇒ lật NGAY. Đếm `play()` lên B ĐỒNG BỘ ngay sau callback (trước mọi task kế): cú lật phải
    // lên màn TRƯỚC `play()` — trong app `play()` chặn luồng chính 65–233 ms và giữ cả lượt vẽ của cú lật (biên nhận 18:43).
    let phatTrongLuotLat = -1;
    let activeTrongLuotLat = false;
    {
      a7.currentTime = 60;
      ganA.length = 0;
      const l = cb7.get(a7) ?? [];
      cb7.delete(a7);
      await act(async () => {
        const now = performance.now();
        for (const f of l) f(now, { mediaTime: 60 });
        phatTrongLuotLat = playMuted.filter((q) => q.el === b7).length - p0;
        activeTrongLuotLat = active() === b7;
        await new Promise((r) => setTimeout(r, 5));
      });
    }
    check('7 · cú lật ĐỒNG BỘ trong lượt của khung (B đã là active khi callback trả về) mà `play()` CHƯA được gọi — hoãn sang task kế',
      activeTrongLuotLat && phatTrongLuotLat === 0, `active ngay=${activeTrongLuotLat} play trong lượt=${phatTrongLuotLat}`);
    const st7 = useStore.getState();
    const lanPhat = playB().slice(p0);
    check('7 · khung qua điểm ra ⇒ LẬT trong cùng lượt: B là thẻ đang xem, preview B, còn phát',
      active() === b7 && st7.previewSourceId === idB && st7.isPlaying === true, `active=B:${active() === b7} preview=${st7.previewSourceId}`);
    check('7 · thước đặt ĐÚNG mốc 60 (khung điểm vào), không phải 60,066 của bản 17/09', Math.abs(st7.currentTime - 60) < 1e-6, `t=${st7.currentTime}`);
    check('7 · thẻ ra A được DỪNG ngay lúc lật (không trình tiếp khung đã cắt, không tiếng thừa)', pauseA >= 1, `pause A ${pauseA}`);
    /* ĐÚNG MỘT: `lanPhat` chụp sau lượt act của cú lật — đã qua task hoãn (setTimeout 0) mà chưa tới nhịp thước nào của
       effect play (nó gọi `play()` lại mỗi nhịp thước; review tích hợp C5: bản trước hỏi `>= 1`, một cú play() thứ hai
       trong commit lật vẫn xanh). */
    check('7 · B `play()` đúng MỘT lần, lúc ĐÃ là active và còn CÂM (hình chạy trước, tiếng theo sau)',
      lanPhat.length === 1 && lanPhat[0].role === 'active' && lanPhat[0].muted === true, JSON.stringify(lanPhat.map((q) => [q.muted, q.role])));
    check('7 · sau lật KHÔNG seek thẻ vào (nó đứng đúng điểm vào)', ganB.length === 0, JSON.stringify(ganB));
    check('7 · từ lúc lật tới khung tiến đầu: KHÔNG một cú mở tiếng nào lên B (không mở-rồi-câm-lại trong commit lật)',
      !ghiMuted.includes(false) && b7.muted === true, `ghi muted: ${JSON.stringify(ghiMuted)}`);
    await ban(b7, 1 / 30);
    check('7 · khung TIẾN đầu của B ⇒ mở tiếng theo luật câm/mở thường', b7.muted === false, `muted=${b7.muted}`);
    ganB.length = 0;
    await act(async () => { useStore.getState().setCurrentTime(60.15); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    check('7 · cú seek NHỎ (+0,15 s) của người dùng ngay sau lật ĐƯỢC tôn trọng',
      ganB.length === 1 && Math.abs(ganB[0] - 0.15) < 1e-6, JSON.stringify(ganB));

    // Dừng khi ĐÃ HẸN lật (khung hợp lệ cuối vừa trình): không được lật, khe rỗi đứng yên ở điểm vào.
    await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(148.4); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const b8 = active()!;
    const c8 = standby();
    if (c8) {
      datRs(c8, 4);
      const ganC = theoDoiGan7(c8);
      await act(async () => { banSuKien(c8, 'loadedmetadata'); });
      await ban(c8, 0);
      await act(async () => { useStore.getState().setIsPlaying(true); });
      const pc0 = playMuted.filter((q) => q.el === c8).length;
      await ban(b8, 90 - 1 / 30); // B[0,90)@60: khung hợp lệ cuối ⇒ hẹn lật ở 150
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { await new Promise((r) => setTimeout(r, 80)); }); // quá hẹn: vòng rAF không được lật
      check('7 · dừng khi đã hẹn lật ⇒ KHÔNG lật, khe rỗi C không phát, vẫn đỗ đúng điểm vào 0',
        active() === b8 && playMuted.filter((q) => q.el === c8).length === pc0 && c8.currentTime === 0 && ganC.every((v) => v === 0),
        `active=B:${active() === b8} play C +${playMuted.filter((q) => q.el === c8).length - pc0} ct=${c8.currentTime} gán ${JSON.stringify(ganC)}`);
      // Thẻ ra KHÔNG còn khung nào (đuôi file): vòng rAF tới hẹn tự lật.
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await ban(b8, 90 - 1 / 30);
      await act(async () => { await new Promise((r) => setTimeout(r, 90)); });
      check('7 · thẻ ra không trình thêm khung nào (đuôi file) ⇒ vòng rAF LẬT đúng hẹn sang C',
        active() === c8 && Math.abs(useStore.getState().currentTime - 150) < 1e-6, `active=C:${active() === c8} t=${useStore.getState().currentTime}`);
    } else {
      check('7 · dàn cảnh mối nối thứ hai (B→C) có khe rỗi', false, 'không thấy standby ở 148,4');
    }
    await act(async () => { useStore.getState().setIsPlaying(false); });
    await act(async () => { root7.unmount(); });
  }

  /* ── 8. THẺ HẾT PHIM GIỮA LÚC ĐANG PHÁT ⇒ effect play KHÔNG được `play()` nó (17/09, R1) ───────────────
     Đo trên bản cài bằng `check:cut:phat:app` (2/6 lượt ba nguồn): file dài ĐÚNG bằng clip, luồng chính trễ
     sát mối nối ⇒ effect play (dep `currentTime`) chạy SAU lúc thẻ đã `ended` ⇒ `play()` tua về giây 0 và phát
     LẠI cả clip. Ở đây `ended` là cờ giả bật bằng tay; một lượt đổi `currentTime` của store đóng vai lượt commit
     trễ. ĐỐI CHỨNG DƯƠNG đi trước: cùng cú đổi ấy khi thẻ CHƯA hết phim thì `play()` CÓ được gọi — tức sổ ghi
     nhìn thấy đúng cái nó canh. */
  console.log('\n─── 8. R1: thẻ `ended` giữa lúc đang phát ⇒ không `play()` lại, nhảy sang clip kế');
  {
    const root8 = createRoot(host);
    await act(async () => { root8.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(58); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const a8 = active()!;
    datRs(a8, 4);
    a8.currentTime = 58;
    await act(async () => { banSuKien(a8, 'loadedmetadata'); banSuKien(a8, 'seeked'); });
    const b8s = standby();
    if (b8s) { datRs(b8s, 4); await act(async () => { banSuKien(b8s, 'loadedmetadata'); banSuKien(b8s, 'seeked'); }); }
    await act(async () => { useStore.getState().setIsPlaying(true); });
    const demPlayA = () => soPlay.filter((el) => el === a8).length;
    const p0 = demPlayA();
    a8.currentTime = 58.5;
    await act(async () => { useStore.getState().setCurrentTime(58.5); });
    check('8 · ĐỐI CHỨNG DƯƠNG: thẻ CHƯA hết phim, `currentTime` đổi ⇒ effect play CÓ gọi play() lên nó', demPlayA() > p0, `play A: ${p0} → ${demPlayA()}`);

    let hetPhim = true;
    Object.defineProperty(a8, 'ended', { configurable: true, get: () => hetPhim });
    a8.currentTime = 60;
    const p1 = demPlayA();
    await act(async () => { useStore.getState().setCurrentTime(59.97); }); // lượt commit TRỄ: thẻ đã hết phim, sự kiện `ended` CHƯA tới
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const st8 = useStore.getState();
    check('8 · thẻ đã `ended` ⇒ KHÔNG một cú play() nào lên nó (play() = tua về giây 0)', demPlayA() === p1, `play A: ${p1} → ${demPlayA()}`);
    check('8 · thay vào đó: playhead nhảy tới mép clip kế (60), preview sang B, isPlaying còn bật',
      Math.abs(st8.currentTime - 60) < 0.05 && st8.videoUrl === URL_B && st8.isPlaying === true, `t=${st8.currentTime} url=${st8.videoUrl === URL_B ? 'B' : 'A?'} playing=${st8.isPlaying}`);
    // Sự kiện `ended` THẬT tới sau (tin cũ của thẻ đã rời vai): không được nhảy cóc qua clip B.
    await act(async () => { banSuKien(a8, 'ended'); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const st8b = useStore.getState();
    check('8 · `ended` thật tới SAU: không nhảy cóc, playhead vẫn ở clip B', st8b.currentTime >= 60 - 0.05 && st8b.currentTime < 61 && st8b.isPlaying === true, `t=${st8b.currentTime} playing=${st8b.isPlaying}`);
    hetPhim = false;
    await act(async () => { useStore.getState().setIsPlaying(false); });
    await act(async () => { root8.unmount(); });
  }

  /* ── 8b. XEM NHƯ FILE RA: `ended` CŨ tới sau cú nhảy cùng nguồn KHÔNG được thoát buổi chiếu (review vòng hai) ──
     X[50,60)@0 (đuôi clip = đuôi FILE) rồi X[0,50)@10 trong danh sách xuất. Effect play xử thẻ `ended` ⇒ nhảy sang
     clip kế CÙNG NGUỒN, seek thẻ về 0. Sự kiện `ended` thật tới sau đó gặp `wait` trên một thẻ KHÔNG còn `ended`:
     bản đầu đọc mọi thứ khác `jump` là «hết buổi chiếu» ⇒ `exitRenderPreview()` giữa danh sách. */
  console.log('\n─── 8b. R1 × XEM NHƯ FILE RA: `ended` cũ sau cú nhảy cùng nguồn không thoát chế độ');
  {
    const mauA8 = segs().find((x) => !x.sourceId || x.sourceId === mainId)!;
    const segsTruoc8b = segs(); // mục 9 lấy khuôn clip A/B từ đây — trả lại nguyên trạng khi xong
    await act(async () => {
      useStore.setState({ segments: [
        { ...mauA8, id: 'rp1', startTime: 50, endTime: 60, timelineStart: 0, isSource: false },
        { ...mauA8, id: 'rp2', startTime: 0, endTime: 50, timelineStart: 10, isSource: false },
      ] as never, musicTracks: [], undoStack: [], redoStack: [] } as never);
    });
    const root8b = createRoot(host);
    await act(async () => { root8b.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(9); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const a8b = active()!;
    datRs(a8b, 4);
    a8b.currentTime = 59;
    await act(async () => { banSuKien(a8b, 'loadedmetadata'); banSuKien(a8b, 'seeked'); });
    await act(async () => { useStore.getState().enterRenderPreview(['rp1', 'rp2']); });
    await act(async () => { useStore.getState().setIsPlaying(true); });
    a8b.currentTime = 59.5;
    await act(async () => { useStore.getState().setCurrentTime(9.5); });
    // `ended` như trình duyệt thật: đúng khi thẻ đứng ở đuôi file, và TỰ về false ngay khi thẻ bị seek đi chỗ khác.
    let het8b = true;
    Object.defineProperty(a8b, 'ended', { configurable: true, get: () => het8b && a8b.currentTime >= 60 - 1e-6 });
    a8b.currentTime = 60;
    await act(async () => { useStore.getState().setCurrentTime(9.99); }); // lượt commit trễ (lệch < nửa khung ⇒ effect seek KHÔNG dời thẻ) ⇒ effect play gọi hàm `ended`
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const st8c = useStore.getState();
    check('8b · ĐỐI CHỨNG: effect play đã nhảy sang clip kế cùng nguồn (thước 10, thẻ seek về 0)',
      Math.abs(st8c.currentTime - 10) < 0.05 && Math.abs(a8b.currentTime - 0) < 0.05 && st8c.renderPreviewOrder !== null, `t=${st8c.currentTime} ct=${a8b.currentTime}`);
    het8b = false; // thẻ đã bị seek đi: không còn ở đuôi file
    await act(async () => { banSuKien(a8b, 'ended'); }); // sự kiện `ended` THẬT, tới muộn
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const st8d = useStore.getState();
    check('8b · `ended` cũ tới sau: buổi chiếu KHÔNG bị thoát, vẫn đang phát ở clip kế',
      st8d.renderPreviewOrder !== null && st8d.isPlaying === true && Math.abs(st8d.currentTime - 10) < 0.5, `order=${st8d.renderPreviewOrder ? 'còn' : 'MẤT'} playing=${st8d.isPlaying} t=${st8d.currentTime}`);
    await act(async () => { useStore.getState().exitRenderPreview(); useStore.getState().setIsPlaying(false); });
    await act(async () => { root8b.unmount(); });
    await act(async () => { useStore.setState({ segments: segsTruoc8b as never } as never); });
  }

  /* ── 9. CÁC CA NGOÀI ĐƯỜNG LẬT THEO KHUNG — đường lui, đổi điểm vào giữa lúc phát, dừng, tốc độ ─────────────────
     Dàn cảnh insert-edit: X1 = A[0,10)@0 · Y1 = B[20,30)@10 · X2 = A[40,50)@20 · Y2 = B[30,40)@30.
     Vị trí nguồn ngay TRƯỚC điểm vào của Y2 (vd 29,933 = 30 − 2 khung) THUỘC Y1: thẻ đứng đó mà publish là thước nhảy về Y1. */
  console.log('\n─── 9. R1: hoán đổi LẠNH không chiếu khung đã cắt / không nhảy thước; đỗ lại đúng điểm mồi mới; dừng vẫn có khung; tốc độ');
  {
    const khung9 = new Map<Element, (n: number, m: { mediaTime: number }) => void>();
    (proto as any).requestVideoFrameCallback = function (this: Element, cb: any) { khung9.set(this, cb); return 1; };
    (proto as any).cancelVideoFrameCallback = function () {};
    const banKhung9 = async (el: HTMLVideoElement, ct: number) => {
      el.currentTime = ct;
      const cb = khung9.get(el);
      khung9.delete(el);
      await act(async () => { cb?.(performance.now(), { mediaTime: ct }); await new Promise((r) => setTimeout(r, 5)); });
    };
    const mauA = segs().find((x) => !x.sourceId || x.sourceId === mainId)!;
    const mauB = segs().find((x) => x.sourceId === idB)!;
    const dung = (y1Rate: number) => [
      { ...mauA, id: 'x1', startTime: 0, endTime: 10, timelineStart: 0, isSource: false },
      { ...mauB, id: 'y1', startTime: 20, endTime: 30, timelineStart: 10, isSource: false, tocDo: y1Rate === 1 ? null : { rate: y1Rate, giuCaoDo: true } },
      { ...mauA, id: 'x2', startTime: 40, endTime: 50, timelineStart: 10 + 10 / y1Rate, isSource: false }, // KHÔNG liền nguồn với X1: thẻ A không «trôi» từ X1 sang X2
      { ...mauB, id: 'y2', startTime: 30, endTime: 40, timelineStart: 20 + 10 / y1Rate, isSource: false },
    ];
    const KHUNG = 1 / 30;
    const theoDoiGan = (el: HTMLVideoElement, thuoc: 'currentTime' | 'playbackRate') => {
      const so: number[] = [];
      let gt = (el as any)[thuoc] as number;
      Object.defineProperty(el, thuoc, { configurable: true, get: () => gt, set: (v: number) => { so.push(v); gt = v; } });
      return so;
    };
    const moMay = async (tl: number, ctA: number) => {
      const root = createRoot(host);
      await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
      await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(tl); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      const a = active()!;
      datRs(a, 4);
      a.currentTime = ctA;
      await act(async () => { banSuKien(a, 'loadedmetadata'); banSuKien(a, 'seeked'); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      const b = standby()!;
      if (b) { datRs(b, 4); await act(async () => { banSuKien(b, 'loadedmetadata'); banSuKien(b, 'seeked'); }); }
      return { root, a, b };
    };

    // 9a — hoán đổi qua ĐƯỜNG LUI vào Y2 (điểm vào 30): khe rỗi chưa trình khung (không rVFC nào của B nổ) ⇒ không lật
    // theo khung; hoán đổi theo URL. Thẻ B đỗ ĐÚNG 30 ⇒ lên vai ở đúng điểm vào, không một cú gán nào lùi dưới 30.
    await act(async () => { useStore.setState({ segments: dung(1) as never, musicTracks: [], undoStack: [], redoStack: [] } as never); });
    {
      const { root, a, b } = await moMay(29.5, 49.5);
      check('9a · dàn cảnh: đang xem A, khe rỗi B ĐỖ ĐÚNG điểm vào 30 (không lùi hai khung)', !!b && a.getAttribute('src') === URL_A && b.getAttribute('src') === URL_B && Math.abs(b.currentTime - 30) < 1e-9, `ct B=${b?.currentTime}`);
      const ganB = theoDoiGan(b, 'currentTime');
      const thuoc: number[] = [];
      const bo = useStore.subscribe((st) => { thuoc.push(st.currentTime); });
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await banKhung9(a, 50.0); // đuôi X2 ⇒ nhảy sang Y2 (thước 30) ⇒ hoán đổi theo URL (khe rỗi chưa trình khung)
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      bo();
      const st = useStore.getState();
      check('9a · hoán đổi đã xảy ra: B là thẻ đang xem, store ở nguồn B', active() === b && st.videoUrl === URL_B);
      check('9a · thẻ B lên vai ở ĐÚNG điểm vào 30 và không một cú gán nào lùi về trước 30 (29,933 = khung đã cắt bỏ)',
        Math.abs(b.currentTime - 30) < 1e-6 && ganB.every((v) => v >= 30 - 1e-9), `ct=${b.currentTime} gán ${JSON.stringify(ganB)}`);
      check('9a · thước KHÔNG nhảy về Y1 (10–20) dù 29,933 thuộc Y1 của cùng nguồn', thuoc.every((t) => t < 10 - 1e-6 || t >= 20 - 1e-6) && Math.abs(st.currentTime - 30) < 0.05, `thước: ${JSON.stringify(thuoc.slice(-6))}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { root.unmount(); });
    }

    // 9b — đang phát tới Y1 (điểm vào 20) rồi người dùng bấm sang X2: khe rỗi phải ĐỖ LẠI ở điểm vào MỚI (Y2 = 30), và
    // suốt quãng ấy KHÔNG một cú play() nào lên nó khi còn ẩn.
    {
      const { root, a, b } = await moMay(8.5, 8.5);
      await act(async () => { useStore.getState().setIsPlaying(true); });
      const p0 = playMuted.filter((q) => q.el === b).length;
      await banKhung9(a, 9.0); // còn 1,0 s tới mối nối X1→Y1
      const daBam = playMuted.filter((q) => q.el === b).length - p0;
      const ganB = theoDoiGan(b, 'currentTime');
      a.currentTime = 48.5;
      await act(async () => { useStore.getState().setCurrentTime(28.5); }); // vẫn đang phát, vẫn nguồn A, nguồn kế vẫn B — chỉ điểm vào đổi 20 → 30
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      check('9b · còn 1,0 s tới mối nối: khe rỗi còn ẩn không bị play() lần nào', daBam === 0, `bấm ${daBam}`);
      check('9b · điểm vào đổi giữa lúc phát ⇒ khe rỗi ĐỖ LẠI ĐÚNG điểm vào MỚI 30 (không phải 20, không lùi hai khung)',
        ganB.length >= 1 && Math.abs(ganB[ganB.length - 1] - 30) < 1e-9, `gán ${JSON.stringify(ganB)}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { root.unmount(); });
    }

    // 9e — thẻ rỗi đứng SỚM nửa khung (điểm vào − 0,4 khung = đang chiếu khung ĐÃ CẮT): hoán đổi phải seek vào điểm vào.
    {
      const { root, a, b } = await moMay(29.5, 49.5);
      b.currentTime = 30 - 0.4 * KHUNG;
      const ganB = theoDoiGan(b, 'currentTime');
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await banKhung9(a, 50.0);
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      check('9e · thẻ đứng ở điểm vào − 0,4 khung ⇒ vẫn bị SEEK vào đúng điểm vào 30 (dung sai 1 ms, không phải nửa khung)',
        active() === b && ganB.length >= 1 && Math.abs(ganB[ganB.length - 1] - 30) < 1e-6, JSON.stringify(ganB));
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { root.unmount(); });
    }

    // 9f — thước vừa publish ở mốc − 0,9 ms rồi thẻ ra khỏi clip: cú nhảy sang clip kế KHÔNG được coi là «trùng».
    {
      const { root, a, b } = await moMay(8.5, 8.5);
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await banKhung9(a, 9.9991); // X1 = A[0,10)@0 ⇒ thước 9,9991: còn trong clip CŨ, cách mốc 10 chưa tới 1 ms
      const truoc = useStore.getState().currentTime;
      await banKhung9(a, 10.02); // thẻ A đã ra khỏi clip ⇒ phải nhảy sang Y1 (thước 10), đổi nguồn, hoán đổi
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      const st = useStore.getState();
      check('9f · ĐỐI CHỨNG: thước đứng sát mốc (9,999x) trước khi thẻ ra khỏi clip', Math.abs(truoc - 9.9991) < 1e-6, `thước=${truoc}`);
      check('9f · thẻ ra khỏi clip ⇒ thước nhảy ĐÚNG mốc 10 và nguồn đổi sang B (luật «lệch > 1 ms» cũ để máy phát đứng mãi ở 9,999)',
        st.currentTime >= 10 - 1e-9 && st.videoUrl === URL_B && active() === b, `thước=${st.currentTime} url=${st.videoUrl === URL_B ? 'B' : 'A'}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { root.unmount(); });
    }

    // 9c — ĐANG DỪNG, bấm sang clip của nguồn kế mà thẻ rỗi đã đứng ĐÚNG chỗ: vẫn phải có một khung được trình.
    {
      const { root, b } = await moMay(8.5, 8.5);
      b.currentTime = 20; // như một thẻ đã đỗ xong: đứng đúng điểm vào, KHÔNG cần seek
      const ganB = theoDoiGan(b, 'currentTime');
      await act(async () => { useStore.getState().setCurrentTime(10); }); // bấm vào mép Y1 khi đang dừng
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      check('9c · hoán đổi lúc ĐANG DỪNG: thẻ mới là B', active() === b && useStore.getState().videoUrl === URL_B);
      check('9c · … và có một cú gán currentTime = 20 lên nó (tự-seek ⇒ một khung được TRÌNH, rVFC mở `hasFrame` + cửa màu)',
        ganB.some((v) => Math.abs(v - 20) < 1e-6), JSON.stringify(ganB));
      await act(async () => { root.unmount(); });
    }

    // 9d — mối nối 1× → 2×: KHÔNG một cú ghi playbackRate = 2 nào lên thẻ A (thẻ sắp rời vai, đang phát).
    await act(async () => { useStore.setState({ segments: dung(2) as never } as never); });
    {
      const { root, a, b } = await moMay(8.5, 8.5);
      const rateA = theoDoiGan(a, 'playbackRate');
      const rateB0 = b.playbackRate;
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await banKhung9(a, 10.0); // đuôi X1 ⇒ nhảy sang Y1 (2×) ⇒ hoán đổi
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      check('9d · hoán đổi sang Y1 (2×) đã xảy ra', active() === b && useStore.getState().videoUrl === URL_B);
      check('9d · thẻ B mang sẵn tốc độ 2× từ lúc còn ĐỖ ẩn', rateB0 === 2 && b.playbackRate === 2, `trước ${rateB0} · sau ${b.playbackRate}`);
      check('9d · KHÔNG cú ghi playbackRate = 2 nào lên thẻ A đang phát (cú ghi ấy chặn luồng chính ~250 ms đúng mốc cắt)', !rateA.includes(2), JSON.stringify(rateA));
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { root.unmount(); });
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * 10. MỐI NỐI CÙNG NGUỒN (F19-02, 18/09) — cú nhảy phải theo KHUNG, và không khung nào QUÁ MỐC RA
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Mục 7 canh mối nối NGUỒN, nơi `standbyInfoRef.boundary` cho `onFrame` một cái mốc để canh. Mối
   * nối CÙNG NGUỒN (insert-edit: A[0,10)@0 rồi A[40,50)@10 — cùng file, hai vùng rời nhau) không có
   * khe rỗi nên KHÔNG có mốc nào: bản 17/09 chỉ phát hiện cú nhảy SAU khi thẻ đã trôi ra ngoài clip,
   * ở nhịp publish 66 ms kế tiếp.
   *
   * ĐO ĐƯỢC (biên nhận 17/09 `cut-moinoi-1.9-{san,cuoi-1,cuoi-2,chot-1,chot-2,chot-3}.json`, X2, 6/6
   * lượt): `treStoreSoVoiKhungRaMs` = −30…−33 ms ⇒ store biết muộn hơn khung ra một khung tròn ⇒ ít
   * nhất MỘT khung ĐÃ CẮT BỎ lọt lên màn, rồi đứng đó suốt cú seek (`seeking→seeked` 118–141 ms).
   *
   * PHÉP ĐỎ TRƯỚC BẢN VÁ:
   *   10b — khung hợp lệ CUỐI của clip (điểm ra − 1 khung) tới mà thước vẫn nằm ở khung trước đó;
   *   10c — thẻ trôi quá mốc ra một khung và con số ấy rơi trúng cửa sổ source của clip KHÁC (hai
   *         clip trùng vùng file sau khi xếp lại) ⇒ thước bị bắn tới 12,033 thay vì mốc 10.
   *
   * Nhịp `now` của rVFC ở đây đặt 20 ms CỐ Ý: nhịp publish 66 ms phải IM ở các khung 2–4, vì thứ
   * mục này canh là cú nhảy theo KHUNG chứ không phải theo nhịp. Khung ĐẦU vẫn publish (đối chứng
   * dương: sổ ghi nhìn thấy đúng cái nó canh). Ở 30 fps thật hai khung cách nhau 33 ms nên nhịp 66 ms
   * bắt được một khung trên hai — đúng cái xổ số mà biên nhận đo ra −30…−33 ms.
   */
  console.log('\n─── 10. F19-02: mối nối CÙNG NGUỒN — nhảy theo khung, không chiếu khung quá mốc ra');
  {
    const { upcomingJump } = await import('../../src/cut/store/timeMap');
    // Khuôn clip lấy NGAY ở đây: các mục dưới thay `segments` của store, nên tìm khuôn sau đó là
    // tìm trong dàn cảnh của chính mình (10d từng dựng một clip «B» KHÔNG có sourceId vì thế).
    const mauA = segs().find((x) => !x.sourceId || x.sourceId === mainId)!;
    const mauB = segs().find((x) => x.sourceId === idB)!;
    const KHUNG = 1 / 30;
    // J: A[0,10)@0 → A[40,50)@10 — cùng nguồn, hai vùng file RỜI NHAU ⇒ phải seek ở mốc 10.
    const dungJ = () => [
      { ...mauA, id: 'j1', startTime: 0, endTime: 10, timelineStart: 0, isSource: false },
      { ...mauA, id: 'j2', startTime: 40, endTime: 50, timelineStart: 10, isSource: false },
    ];
    // T: A[0,10)@0 → A[8,18)@10 — hai clip TRÙNG vùng file (xếp lại rồi cắt lẹm): giây 10,033 map
    // được qua cửa sổ của T2, nhưng «map được» ≠ «đúng chỗ».
    const dungT = () => [
      { ...mauA, id: 't1', startTime: 0, endTime: 10, timelineStart: 0, isSource: false },
      { ...mauA, id: 't2', startTime: 8, endTime: 18, timelineStart: 10, isSource: false },
    ];

    // ── 10a. Hàm thuần `upcomingJump` ────────────────────────────────────────────────────────
    const keyA10 = previewKeyOf(null, mainId);
    const j = upcomingJump(dungJ(), 9, keyA10, mainId);
    check('10a · A[0,10)@0 → A[40,50)@10, playhead 9 ⇒ (mốc 10, đến 10, giây nguồn 40)',
      j?.spliceAt === 10 && j.timelineStart === 10 && j.sourceTime === 40, JSON.stringify(j));
    check('10a · mối nối còn xa hơn PRELOAD_AHEAD_SEC ⇒ null', upcomingJump(dungJ(), 5, keyA10, mainId) === null);
    check('10a · clip kế NỐI LIỀN trong file (A[0,10)@0 → A[10,20)@10) ⇒ null — thẻ TRÔI, cấm seek',
      upcomingJump([
        { ...mauA, id: 'c1', startTime: 0, endTime: 10, timelineStart: 0, isSource: false },
        { ...mauA, id: 'c2', startTime: 10, endTime: 20, timelineStart: 10, isSource: false },
      ], 9, keyA10, mainId) === null);
    check('10a · nối liền trong file nhưng có KHE TRỐNG trên timeline ⇒ vẫn null (giữ đường trôi 25/08)',
      upcomingJump([
        { ...mauA, id: 'k1', startTime: 0, endTime: 10, timelineStart: 0, isSource: false },
        { ...mauA, id: 'k2', startTime: 10, endTime: 20, timelineStart: 12, isSource: false },
      ], 9, keyA10, mainId) === null);
    check('10a · clip kế thuộc nguồn KHÁC ⇒ null (đó là việc của upcomingSourceSwitch)',
      upcomingJump([
        { ...mauA, id: 'n1', startTime: 0, endTime: 10, timelineStart: 0, isSource: false },
        { ...segs().find((x) => x.sourceId === idB)!, id: 'n2', timelineStart: 10 },
      ], 9, keyA10, mainId) === null);
    check('10a · playhead ở khe trống ⇒ null (không có clip nào đang giữ để rời)',
      upcomingJump([{ ...mauA, id: 'g1', startTime: 0, endTime: 10, timelineStart: 0, isSource: false },
        { ...mauA, id: 'g2', startTime: 40, endTime: 50, timelineStart: 12, isSource: false }], 11, keyA10, mainId) === null);
    check('10a · preview đang ở nguồn KHÁC ⇒ null (chưa tới lượt hàm này)',
      upcomingJump(dungJ(), 9, previewKeyOf(idB, mainId), mainId) === null);
    {
      // XEM NHƯ FILE RA: thứ tự là của danh sách, không phải của timeline.
      const rp = [
        { ...mauA, id: 'r1', startTime: 50, endTime: 60, timelineStart: 0, isSource: false },
        { ...mauA, id: 'r2', startTime: 0, endTime: 50, timelineStart: 10, isSource: false },
      ];
      const jr = upcomingJump(rp, 9, keyA10, mainId, ['r1', 'r2']);
      check('10a · theo DANH SÁCH XUẤT: r1=A[50,60)@0 → r2=A[0,50)@10 ⇒ (mốc 10, giây nguồn 0)',
        jr?.spliceAt === 10 && jr.timelineStart === 10 && jr.sourceTime === 0, JSON.stringify(jr));
    }

    // ── Bàn đo DOM chung cho 10b/10c ────────────────────────────────────────────────────────
    const khung10 = new Map<Element, (n: number, m: { mediaTime: number }) => void>();
    (proto as any).requestVideoFrameCallback = function (this: Element, cb: any) { khung10.set(this, cb); return 1; };
    (proto as any).cancelVideoFrameCallback = function () {};
    let dongHo10 = 1000;
    const theoDoiGan10 = (el: HTMLVideoElement) => {
      const so: number[] = [];
      let gt = el.currentTime;
      Object.defineProperty(el, 'currentTime', { configurable: true, get: () => gt, set: (v: number) => { so.push(v); gt = v; } });
      return so;
    };
    /** Bắn một khung: dời đồng hồ thẻ tới `ct` (KHÔNG tính là seek của app — xoá sổ ngay), rồi gọi rVFC. */
    const banKhung10 = async (el: HTMLVideoElement, ct: number, so: number[], buoc = 20) => {
      dongHo10 += buoc;
      el.currentTime = ct;
      so.length = 0;
      const cb = khung10.get(el);
      khung10.delete(el);
      await act(async () => { cb?.(dongHo10, { mediaTime: ct }); await new Promise((r) => setTimeout(r, 5)); });
    };
    const moMay10 = async (ds: unknown[], tl: number, ctA: number) => {
      await act(async () => { useStore.setState({ segments: ds as never, musicTracks: [], undoStack: [], redoStack: [] } as never); });
      const r = createRoot(host);
      await act(async () => { r.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
      await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(tl); });
      await act(async () => { await new Promise((rs) => setTimeout(rs, 20)); });
      const a = active()!;
      datRs(a, 4);
      a.currentTime = ctA;
      await act(async () => { banSuKien(a, 'loadedmetadata'); banSuKien(a, 'seeked'); });
      await act(async () => { await new Promise((rs) => setTimeout(rs, 20)); });
      return { root: r, a };
    };

    // ── 10b. Cú nhảy theo KHUNG ─────────────────────────────────────────────────────────────
    {
      const { root, a } = await moMay10(dungJ(), 9.5, 9.5);
      const ganA = theoDoiGan10(a);
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await banKhung10(a, 9.9, ganA);
      check('10b · ĐỐI CHỨNG DƯƠNG: khung đầu ĐI QUA nhịp publish ⇒ thước theo thẻ (9,9)',
        Math.abs(useStore.getState().currentTime - 9.9) < 1e-6, `thước=${useStore.getState().currentTime}`);
      await banKhung10(a, 9.9 + KHUNG, ganA);
      check('10b · ĐỐI CHỨNG ÂM: khung kế rơi trong nhịp 66 ms ⇒ KHÔNG publish (thước đứng ở 9,9)',
        Math.abs(useStore.getState().currentTime - 9.9) < 1e-6, `thước=${useStore.getState().currentTime}`);
      await banKhung10(a, 10 - KHUNG, ganA);
      const st10 = useStore.getState();
      check('10b · khung HỢP LỆ CUỐI của clip (mốc − 1 khung) ⇒ nhảy NGAY sang clip kế: thước = 10',
        Math.abs(st10.currentTime - 10) < 1e-6, `thước=${st10.currentTime} (bản 17/09: 9,9 — chờ nhịp 66 ms rồi mới biết)`);
      check('10b · … và thẻ được SEEK thẳng tới giây nguồn 40 (không có khung nào quá mốc ra được chiếu)',
        ganA.some((v) => Math.abs(v - 40) < 1e-6), JSON.stringify(ganA));
      // Sau cú nhảy: thẻ ở vùng mới, publish trở lại bình thường.
      await banKhung10(a, 40 + KHUNG, ganA, 80);
      check('10b · khung đầu của clip kế publish bình thường (thước ≈ 10,033)',
        Math.abs(useStore.getState().currentTime - (10 + KHUNG)) < 1e-6, `thước=${useStore.getState().currentTime}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { root.unmount(); });
    }

    // ── 10c. Không publish một khung QUÁ MỐC RA qua cửa sổ của clip khác ────────────────────
    {
      const { root, a } = await moMay10(dungT(), 9.5, 9.5);
      const ganA = theoDoiGan10(a);
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await banKhung10(a, 9.9, ganA);
      check('10c · ĐỐI CHỨNG DƯƠNG: thước theo thẻ trong clip (9,9)',
        Math.abs(useStore.getState().currentTime - 9.9) < 1e-6, `thước=${useStore.getState().currentTime}`);
      // Khung kế BỊ RƠI (rVFC bỏ khung dưới tải — biên nhận X3 đo boKhung 4): thẻ nhảy thẳng qua mốc.
      await banKhung10(a, 10 + KHUNG, ganA, 80);
      const st10c = useStore.getState();
      check('10c · thẻ quá mốc ra, số 10,033 rơi trúng cửa sổ source của T2 ⇒ thước vẫn phải là MỐC 10',
        Math.abs(st10c.currentTime - 10) < 1e-6, `thước=${st10c.currentTime} (bản 17/09: 12,033 — bắn đi 2 giây giữa mối nối)`);
      check('10c · … và thẻ được seek tới giây nguồn 8 (đầu clip T2), không phát tiếp từ 10,033',
        ganA.some((v) => Math.abs(v - 8) < 1e-6), JSON.stringify(ganA));
      /* MỘT VÒNG NỮA SAU CÚ NHẢY — chỗ bản vá đầu của chính mục này chết (review 18/09).
         Cú nhảy đã seek thẻ về giây nguồn 8, tức VÀO LẠI cửa sổ file của T1 (A[0,10)). Khung kế
         (8,033) thuộc CẢ HAI clip: `segments.find` trả T1 trước ⇒ publish ra thước 8,033 và kéo
         thước LÙI 2 giây về giữa T1. Lần phát tới lại chạm mốc 10, lại nhảy, lại lùi — một vòng
         PHÁT LẠI vĩnh viễn (đo bằng probe: thước 9,9 → 10 → 8,033 → … → 10 → 8,033, giá trị 8
         được ghi vào thẻ hai lần). Bản 17/09 sai chỗ khác (bắn tới 12,033) nhưng ĐI TỚI được.
         Hai khung này là phép duy nhất phân biệt «nhảy đúng» với «nhảy rồi rơi lại». */
      await banKhung10(a, 8 + KHUNG, ganA, 80);
      check('10c · khung kế sau cú nhảy (giây nguồn 8,033 — vẫn nằm trong cửa sổ file của T1) ⇒ thước ĐI TỚI 10,033, không lùi về 8,033',
        Math.abs(useStore.getState().currentTime - (10 + KHUNG)) < 1e-6,
        `thước=${useStore.getState().currentTime} (bản vá đầu: 8,033 — lùi 2 giây, sinh vòng phát lại)`);
      await banKhung10(a, 8 + KHUNG * 2, ganA, 80);
      check('10c · … và khung sau nữa (8,067) ⇒ thước 10,067: KHÔNG có cú seek mới nào, không lặp',
        Math.abs(useStore.getState().currentTime - (10 + KHUNG * 2)) < 1e-6 && ganA.length === 0,
        `thước=${useStore.getState().currentTime} gán=${JSON.stringify(ganA)}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { root.unmount(); });
    }

    /* ── 10e. VÒNG PHÁT LẠI: cú nhảy THEO KHUNG trên bố cục TRÙNG VÙNG FILE ───────────────────
       Soát chéo 18/09 dựng đúng ca này và gọi nó là «vòng phát lại vĩnh viễn»: T1 = A[0,10)@0 và
       T2 = A[8,18)@10 thì ĐIỂM ĐẾN của cú nhảy (giây nguồn 8) nằm NGAY TRONG cửa sổ file của T1.
       10c đi tới cú nhảy qua đường «khung rơi, thẻ đã quá mốc»; mục này đi qua đường cú nhảy THEO
       KHUNG của bản vá (khung hợp lệ CUỐI, thẻ vẫn CÒN TRONG T1) — hai cửa khác nhau trong
       `onFrame`, nên xanh ở cửa kia không nói gì về cửa này.
       Hình dạng của bệnh nếu nó có thật: thước 9,9 → 10 → 8,033 (lùi 2 giây về giữa T1) → phát
       tới 10 → nhảy → lùi, và MỖI vòng là một cú seek mới lên thẻ. Bốn khung liền sau cú nhảy là
       phép đủ để phân biệt: đi tới đều đặn 10,033 · 10,067 · 10,1 · 10,133 và KHÔNG một cú gán
       `currentTime` nào nữa. */
    {
      const { root, a } = await moMay10(dungT(), 9.5, 9.5);
      const ganA = theoDoiGan10(a);
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await banKhung10(a, 9.9, ganA);
      check('10e · ĐỐI CHỨNG DƯƠNG: thước theo thẻ trong T1 (9,9)',
        Math.abs(useStore.getState().currentTime - 9.9) < 1e-6, `thước=${useStore.getState().currentTime}`);
      await banKhung10(a, 10 - KHUNG, ganA);
      check('10e · khung hợp lệ CUỐI của T1 ⇒ nhảy theo khung: thước = 10 và thẻ seek về giây nguồn 8',
        Math.abs(useStore.getState().currentTime - 10) < 1e-6 && ganA.some((v) => Math.abs(v - 8) < 1e-6),
        `thước=${useStore.getState().currentTime} gán=${JSON.stringify(ganA)}`);
      const thuoc: number[] = [];
      const ganSau: number[][] = [];
      for (let i = 1; i <= 4; i += 1) {
        await banKhung10(a, 8 + KHUNG * i, ganA, 80);
        thuoc.push(useStore.getState().currentTime);
        ganSau.push([...ganA]);
      }
      check('10e · bốn khung sau cú nhảy (giây nguồn 8,033…8,133 — VẪN trong cửa sổ file của T1) ⇒ thước ĐI TỚI 10,033…10,133, không lùi về 8,0xx',
        thuoc.every((t, i) => Math.abs(t - (10 + KHUNG * (i + 1))) < 1e-6),
        `thước=${JSON.stringify(thuoc)} (vòng phát lại: 8,033 rồi lặp lại)`);
      check('10e · … và KHÔNG một cú seek nào nữa lên thẻ (vòng phát lại sẽ seek về 8 mỗi vòng)',
        ganSau.every((g) => g.length === 0), JSON.stringify(ganSau));
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { root.unmount(); });
    }

    /* ── 10f. CÚ SEEK ĐÁP HỤT NỬA KHUNG — cùng bố cục trùng vùng ──────────────────────────────
       CÙNG bệnh với 10e, nhưng qua cửa mà 10e KHÔNG đi qua. `video.currentTime = 8` không hứa
       đáp đúng 8: thẻ hạ xuống khung giải mã được gần nhất, và ở 29,97 fps (mọi nguồn quay máy
       ảnh trong kho Demo) mốc khung không rơi trúng số nguyên giây — cú đáp về TRƯỚC điểm vào
       vài ms là ca thường, không phải ca hiếm.
       Lúc ấy gợi ý «clip đang giữ thước» (T2, cửa sổ file [8,18)) KHÔNG phủ con số 7,98 ⇒
       `publishTimelineTarget` rơi về thứ tự mảng ⇒ T1 ([0,10)) nhận ⇒ thước bị kéo LÙI 2 giây về
       giữa T1. Phát tiếp tới mốc 10, lại nhảy, lại đáp hụt, lại lùi: VÒNG PHÁT LẠI vĩnh viễn,
       cộng một cú seek mới mỗi vòng (thẻ dựng lại bộ đệm ⇒ tiếng «cụp»), và bed nhạc thấy một
       bước lùi 2 giây mỗi vòng nên pause/seek theo.
       Phép: thước phải ĐI TỚI qua mốc (10,0xx) dù thẻ đáp hụt, và không được sinh cú seek thứ hai. */
    {
      const { root, a } = await moMay10(dungT(), 9.5, 9.5);
      const ganA = theoDoiGan10(a);
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await banKhung10(a, 9.9, ganA);
      await banKhung10(a, 10 - KHUNG, ganA);
      check('10f · ĐỐI CHỨNG: khung hợp lệ cuối ⇒ nhảy (thước 10, thẻ xin seek tới 8)',
        Math.abs(useStore.getState().currentTime - 10) < 1e-6 && ganA.some((v) => Math.abs(v - 8) < 1e-6),
        `thước=${useStore.getState().currentTime} gán=${JSON.stringify(ganA)}`);
      // Thẻ đáp HỤT nửa khung: 7,9833 thay vì 8 — vẫn nằm trong cửa sổ file của T1.
      await banKhung10(a, 8 - KHUNG / 2, ganA, 80);
      const sauHut = useStore.getState().currentTime;
      check('10f · thẻ đáp HỤT nửa khung (7,9833) ⇒ thước KHÔNG được rơi về giữa T1 (7,98) — nó phải giữ mốc/đi tới',
        sauHut >= 10 - 1e-6,
        `thước=${sauHut} (vòng phát lại: 7,9833 — lùi 2 giây, rồi lặp mãi)`);
      await banKhung10(a, 8 + KHUNG / 2, ganA, 80);
      check('10f · … khung kế (8,0167) ⇒ thước đi tới trong T2 (≥ 10) và KHÔNG có cú seek mới nào',
        useStore.getState().currentTime >= 10 - 1e-6 && ganA.length === 0,
        `thước=${useStore.getState().currentTime} gán=${JSON.stringify(ganA)}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { root.unmount(); });
    }

    /* ── 10g. KHUNG CŨ TỚI KHI CÚ SEEK CHƯA ĐÁP — nửa còn lại của cùng cửa sổ ─────────────────
       Cú nhảy đặt thước ở điểm đến NGAY, nhưng thẻ chỉ đáp sau 118–141 ms (đo 17/09). Khung còn
       trên đường mang vị trí CŨ (9,967 — vẫn trong T1). Với bố cục trùng vùng, con số ấy cũng nằm
       trong cửa sổ file của T2 ⇒ map qua clip ĐANG GIỮ THƯỚC ra 11,967: thước bị bắn TỚI 2 giây,
       `playheadEcho` khoá luôn effect seek, và người xem mất trắng đoạn [8,10) của T2.
       Luật: chỉ khung nào là CÂU TRẢ LỜI của cú seek vừa xin (trong `TRE_SEEK_SEC`) mới được
       publish; khung cũ bị GIỮ, không phải map. */
    {
      const { root, a } = await moMay10(dungT(), 9.5, 9.5);
      const ganA = theoDoiGan10(a);
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await banKhung10(a, 9.9, ganA);
      await banKhung10(a, 10 - KHUNG, ganA);
      check('10g · ĐỐI CHỨNG: khung hợp lệ cuối ⇒ nhảy (thước 10, thẻ xin seek tới 8)',
        Math.abs(useStore.getState().currentTime - 10) < 1e-6 && ganA.some((v) => Math.abs(v - 8) < 1e-6),
        `thước=${useStore.getState().currentTime} gán=${JSON.stringify(ganA)}`);
      // Khung CŨ (thẻ chưa đáp cú seek): vị trí vẫn là 9,967 của T1.
      await banKhung10(a, 10 - KHUNG, ganA, 80);
      check('10g · khung CŨ tới giữa lúc seek chưa đáp ⇒ thước GIỮ mốc 10, không bị bắn tới 11,967',
        Math.abs(useStore.getState().currentTime - 10) < 1e-6,
        `thước=${useStore.getState().currentTime} (map qua T2: 11,967 — nhảy cóc 2 giây, mất đoạn [8,10) của T2)`);
      // Thẻ đáp: khung đầu của T2.
      await banKhung10(a, 8 + KHUNG, ganA, 80);
      check('10g · … rồi thẻ đáp (8,033) ⇒ thước đi tiếp 10,033 như thường',
        Math.abs(useStore.getState().currentTime - (10 + KHUNG)) < 1e-6,
        `thước=${useStore.getState().currentTime}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { root.unmount(); });
    }

    /* ── 10d. CÚ NHẢY CÙNG NGUỒN KHI MỘT MỐI NỐI NGUỒN CŨNG ĐANG TỚI ──────────────────────────
       ĐÂY LÀ DÀN CẢNH X2 CỦA FIXTURE R1, và là lỗi của chính bản vá đầu: nó hỏi `upcomingJump`
       CHỈ KHI không có `standbySwitch` nào — mà ở X2 (S2 = A[6,9)@4 → S3 = A[20,23)@7 → S4 = B@10)
       khe rỗi đã đỗ sẵn B cho mối nối NGUỒN ở thước 10 trong suốt quãng ấy. Cửa gác ấy tắt đúng cú
       nhảy mà cả mũi này sinh ra để chữa; không có mục này thì 10b vẫn xanh và bệnh vẫn nguyên.
       Hai mốc SỐNG CÙNG LÚC và mốc cùng-nguồn luôn gần hơn. */
    {
      const dsD = [
        { ...mauA, id: 'd1', startTime: 0, endTime: 10, timelineStart: 0, isSource: false },
        { ...mauA, id: 'd2', startTime: 40, endTime: 42, timelineStart: 10, isSource: false },
        { ...mauB, id: 'd3', startTime: 0, endTime: 5, timelineStart: 12, isSource: false },
      ];
      const { upcomingSourceSwitch: uss } = await import('../../src/cut/store/timeMap');
      check('10d · ĐỐI CHỨNG: ở thước 9,9 CÓ mối nối nguồn đang tới (khe rỗi lo B ở mốc 12)',
        uss(dsD, 9.9, keyA10, mainId)?.spliceAt === 12, JSON.stringify(uss(dsD, 9.9, keyA10, mainId)));
      check('10d · … và ĐỒNG THỜI có cú nhảy cùng nguồn ở mốc 10 (gần hơn)',
        upcomingJump(dsD, 9.9, keyA10, mainId)?.spliceAt === 10);
      const { root, a } = await moMay10(dsD, 9.5, 9.5);
      const ganA = theoDoiGan10(a);
      await act(async () => { useStore.getState().setIsPlaying(true); });
      await banKhung10(a, 9.9, ganA);
      await banKhung10(a, 10 - KHUNG, ganA);
      const stD = useStore.getState();
      check('10d · khung hợp lệ cuối ⇒ VẪN nhảy theo khung sang clip cùng nguồn (thước 10, thẻ seek 40) dù khe rỗi đang bận nguồn B',
        Math.abs(stD.currentTime - 10) < 1e-6 && ganA.some((v) => Math.abs(v - 40) < 1e-6),
        `thước=${stD.currentTime} gán=${JSON.stringify(ganA)} (bản vá đầu: 9,9 và không seek)`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { root.unmount(); });
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * 11. CÚ NHẢY CÙNG NGUỒN QUA KHE RỖI (19/09 tối, gói A PRO-NEXT) — X2 hết seek tại chỗ
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Seek TẠI CHỖ trên thẻ có tiếng tốn 398–416 ms (biên nhận 2.1 X2, cả bật lẫn tắt ứng viên); cùng cú nhảy với khung
   * xem câm 50–54 ms ⇒ cái chờ là đường tiếng CỦA CHÍNH THẺ dựng lại sau seek. Hợp đồng mới: mối nối kế là cú nhảy cùng
   * nguồn (và mối nối NGUỒN kế còn xa ≥ 2,5 s) ⇒ khe rỗi giữ CHÍNH file đang xem, ĐỖ ở điểm đến; tới mốc thì LẬT VAI
   * như mọi mối nối — thẻ đang xem KHÔNG bị seek. Khe rỗi chưa trình khung ⇒ đường lui seek tại chỗ (mục 10 canh).
   * Đối chứng dương đi trước: mục 10b/10d (cùng bố cục, khe rỗi chưa sẵn) VẪN seek tại chỗ — sổ ghi thấy đúng cái nó canh. */
  console.log('\n─── 11. Gói A: cú nhảy CÙNG NGUỒN đi qua khe rỗi (thẻ thứ hai cùng src đỗ ở điểm đến) — không seek tại chỗ');
  {
    const cb11 = new Map<Element, ((n: number, m: { mediaTime: number }) => void)[]>();
    (proto as any).requestVideoFrameCallback = function (this: Element, cb: any) { const l = cb11.get(this) ?? []; l.push(cb); cb11.set(this, l); return l.length; };
    (proto as any).cancelVideoFrameCallback = function () {};
    const ban = async (el: HTMLVideoElement, mt: number) => {
      // Thẻ đã bị bọc sổ gán `currentTime` thì người gọi tự dời đồng hồ của nó (không ghi thành một cú seek của app).
      if (!Object.getOwnPropertyDescriptor(el, 'currentTime')) el.currentTime = mt;
      const l = cb11.get(el) ?? [];
      cb11.delete(el);
      await act(async () => { const now = performance.now(); for (const f of l) f(now, { mediaTime: mt }); await new Promise((r) => setTimeout(r, 5)); });
    };
    const mauA = segs().find((x) => !x.sourceId || x.sourceId === mainId) ?? useStore.getState().segments[0];
    const ds11 = [
      { ...mauA, id: 'n1', sourceId: undefined, startTime: 0, endTime: 10, timelineStart: 0, isSource: false, tocDo: null },
      { ...mauA, id: 'n2', sourceId: undefined, startTime: 40, endTime: 50, timelineStart: 10, isSource: false, tocDo: null },
    ];
    await act(async () => { useStore.setState({ segments: ds11 as never, musicTracks: [], undoStack: [], redoStack: [] } as never); });
    const r11 = createRoot(host);
    await act(async () => { r11.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(8.5); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const a = active()!;
    datRs(a, 4);
    a.currentTime = 8.5;
    await act(async () => { banSuKien(a, 'loadedmetadata'); banSuKien(a, 'seeked'); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const b = standby();
    check('11 · dàn cảnh: khe rỗi giữ CHÍNH file A (thẻ thứ hai cùng src) cho cú nhảy 10 → giây nguồn 40',
      !!b && b.getAttribute('src') === URL_A && a.getAttribute('src') === URL_A, `standby src=${b?.getAttribute('src')}`);
    if (b) {
      datRs(b, 4);
      const ganA: number[] = [];
      let ctA = a.currentTime;
      Object.defineProperty(a, 'currentTime', { configurable: true, get: () => ctA, set: (v: number) => { ganA.push(v); ctA = v; } });
      await act(async () => { banSuKien(b, 'loadedmetadata'); });
      check('11 · khe rỗi ĐỖ ĐÚNG điểm đến 40', Math.abs(b.currentTime - 40) < 1e-9, `ct=${b.currentTime}`);
      await ban(b, 40);
      await act(async () => { useStore.getState().setIsPlaying(true); });
      const pb0 = playMuted.filter((q) => q.el === b).length;
      for (const mt of [9.5, 9.9, 10 - 1 / 30]) { ctA = mt; await ban(a, mt); }
      check('11 · tới khung hợp lệ cuối: CHƯA seek tại chỗ, CHƯA lật (chỉ hẹn)', ganA.length === 0 && active() === a, JSON.stringify(ganA));
      ctA = 10;
      await ban(a, 10);
      const st = useStore.getState();
      check('11 · khung qua điểm ra ⇒ LẬT sang thẻ thứ hai: nó là thẻ đang xem, thước ĐÚNG 10, nguồn preview không đổi',
        active() === b && Math.abs(st.currentTime - 10) < 1e-6 && st.videoUrl === URL_A, `active=b:${active() === b} t=${st.currentTime}`);
      check('11 · thẻ đang xem cũ KHÔNG bị seek tại chỗ (đường 398–416 ms)', ganA.length === 0, JSON.stringify(ganA));
      const lp = playMuted.filter((q) => q.el === b).slice(pb0);
      check('11 · thẻ thứ hai `play()` lúc đã là active, còn câm', lp.length >= 1 && lp.every((q) => q.role === 'active') && lp[0].muted === true,
        JSON.stringify(lp.map((q) => [q.muted, q.role])));
      await ban(b, 40 + 1 / 30);
      check('11 · khung tiến đầu ⇒ thước theo thẻ mới (10,033) và mở tiếng', Math.abs(useStore.getState().currentTime - (10 + 1 / 30)) < 1e-3 && b.muted === false,
        `t=${useStore.getState().currentTime} muted=${b.muted}`);
      check('11 · thẻ cũ lui về khe rỗi, GIỮ file (không tháo decoder ngay sau mối nối)', standby() === a && a.getAttribute('src') === URL_A && !soLoad.includes(a));
    }
    await act(async () => { useStore.getState().setIsPlaying(false); });
    await act(async () => { r11.unmount(); });
    /* 11b — khe rỗi «đã đỗ + đã trình» nhưng NHÍCH khỏi điểm đến 5 ms (thẻ trần có thể đáp lệch): `latKheRoi` từ chối lật
       ⇒ đường lui seek tại chỗ PHẢI bắn ở khung hợp lệ cuối. Bản 19:33 hỏi hai phép khác nhau ở hai chỗ: đường lui tắt vì
       «khe đã sẵn», cú lật từ chối vì «lệch điểm» ⇒ không ai làm gì (biên nhận `cuoi-tat-1` X2: thừa-ra 1, seek trễ 370 ms). */
    {
      const r11b = createRoot(host);
      await act(async () => { useStore.setState({ segments: ds11 as never, musicTracks: [], undoStack: [], redoStack: [] } as never); });
      await act(async () => { r11b.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
      await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(8.5); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      const a2 = active()!;
      datRs(a2, 4);
      a2.currentTime = 8.5;
      await act(async () => { banSuKien(a2, 'loadedmetadata'); banSuKien(a2, 'seeked'); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      const b2 = standby();
      if (b2) {
        datRs(b2, 4);
        await act(async () => { banSuKien(b2, 'loadedmetadata'); });
        await ban(b2, 40);
        b2.currentTime = 40.005; // nhích 5 ms khỏi điểm đến sau khi đã trình
        const gan2: number[] = [];
        let ct2 = a2.currentTime;
        Object.defineProperty(a2, 'currentTime', { configurable: true, get: () => ct2, set: (v: number) => { gan2.push(v); ct2 = v; } });
        await act(async () => { useStore.getState().setIsPlaying(true); });
        for (const mt of [9.5, 9.9, 10 - 1 / 30]) { ct2 = mt; await ban(a2, mt); }
        check('11b · khe rỗi lệch điểm đến 5 ms ⇒ KHÔNG lật, và đường lui seek tại chỗ bắn NGAY ở khung hợp lệ cuối (thước 10, thẻ xin seek 40)',
          active() === a2 && gan2.some((v) => Math.abs(v - 40) < 1e-6) && Math.abs(useStore.getState().currentTime - 10) < 1e-6,
          `active=a:${active() === a2} gán ${JSON.stringify(gan2)} thước ${useStore.getState().currentTime}`);
      } else check('11b · dàn cảnh có khe rỗi', false, 'không thấy standby');
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { r11b.unmount(); });
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * 12. HAI MỐI NỐI GẦN NHAU (X4 → X5 của fixture R1): lật X4 xong, mục tiêu X5 (cách 2 s) KHÔNG được lật sớm
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Biên nhận native 19:07 (`cut-moinoi-t4-moinhip-2`, X4): ngay sau cú lật B→A ở 14, một cú lật THỨ HAI sang mục tiêu X5
   * (B@5, mốc 16) bắn gần như tức thì ⇒ clip S5 (A[12,16)@14, 2×) bị bỏ qua, thước tới 17,06 thay vì 16,0. */
  console.log('\n─── 12. Gói A: hai mối nối gần nhau — sau khi lật, mục tiêu KẾ không được lật trước mốc của nó');
  {
    const cb12 = new Map<Element, ((n: number, m: { mediaTime: number }) => void)[]>();
    (proto as any).requestVideoFrameCallback = function (this: Element, cb: any) { const l = cb12.get(this) ?? []; l.push(cb); cb12.set(this, l); return l.length; };
    (proto as any).cancelVideoFrameCallback = function () {};
    const ban = async (el: HTMLVideoElement, mt: number, datCt = true) => {
      if (datCt) el.currentTime = mt;
      const l = cb12.get(el) ?? [];
      cb12.delete(el);
      await act(async () => { const now = performance.now(); for (const f of l) f(now, { mediaTime: mt }); await new Promise((r) => setTimeout(r, 5)); });
    };
    const mauA = { ...(useStore.getState().segments.find((x) => !x.sourceId) ?? useStore.getState().segments[0]), sourceId: undefined };
    const mauB = { ...(useStore.getState().segments.find((x) => x.sourceId === idB) ?? useStore.getState().segments[0]), sourceId: idB };
    const ds12 = [
      { ...mauB, id: 's4', startTime: 0, endTime: 4, timelineStart: 10, isSource: false, tocDo: null },
      { ...mauA, id: 's5', startTime: 12, endTime: 16, timelineStart: 14, isSource: false, tocDo: { rate: 2, giuCaoDo: true } },
      { ...mauB, id: 's6', startTime: 5, endTime: 8, timelineStart: 16, isSource: false, tocDo: null },
    ];
    await act(async () => { useStore.setState({ segments: ds12 as never, musicTracks: [], undoStack: [], redoStack: [] } as never); });
    const r12 = createRoot(host);
    await act(async () => { r12.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(12.5); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const b = active()!;
    datRs(b, 4);
    b.currentTime = 2.5;
    await act(async () => { banSuKien(b, 'loadedmetadata'); banSuKien(b, 'seeked'); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const a = standby();
    check('12 · dàn cảnh: đang xem B (S4), khe rỗi giữ A cho X4', !!a && b.getAttribute('src') === URL_B && a?.getAttribute('src') === URL_A,
      `active=${b.getAttribute('src')} standby=${a?.getAttribute('src')}`);
    if (a) {
      datRs(a, 4);
      await act(async () => { banSuKien(a, 'loadedmetadata'); });
      await ban(a, 12); // A đỗ ở 12, trình khung
      await act(async () => { useStore.getState().setIsPlaying(true); });
      for (const mt of [3.5, 3.9, 4 - 1 / 30]) await ban(b, mt);
      await ban(b, 4); // qua điểm ra ⇒ lật X4
      const sau1 = useStore.getState();
      check('12 · lật X4: A đang xem, thước 14, preview A', active() === a && Math.abs(sau1.currentTime - 14) < 1e-6 && sau1.videoUrl === URL_A,
        `active=A:${active() === a} t=${sau1.currentTime}`);
      // Khe rỗi (B) nhận mục tiêu X5 ngay (mốc 16 cách 2 s < hoãn) và đỗ ở 5; nó trình khung ⇒ sẵn sàng.
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      await ban(b, 5, false);
      // Thẻ A (vừa lật) trình vài khung đầu ở 2×: 12,0 (khung đỗ) → 12,067 → 12,133.
      for (const mt of [12, 12 + 2 / 30, 12 + 4 / 30]) await ban(a, mt);
      await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
      const sau2 = useStore.getState();
      check('12 · vài khung đầu sau lật X4: KHÔNG lật tiếp sang X5 (A vẫn đang xem, thước ~14,1, preview A)',
        active() === a && sau2.currentTime < 15 && sau2.videoUrl === URL_A, `active=A:${active() === a} t=${sau2.currentTime} url=${sau2.videoUrl === URL_A ? 'A' : 'B'}`);
      /* Khung CŨ/sai mốc: rVFC của A báo `mediaTime` 23,0 (chỗ A đứng hồi còn là thẻ RA của X3) trong khi đồng hồ A vẫn
         ở 12,2. Tính còn-lại bằng số ấy là «đã qua điểm ra» ⇒ lật sang X5 ở thước 14,1 — đúng hình dạng cú lật kép 19:07. */
      a.currentTime = 12 + 6 / 30;
      await ban(a, 23, false);
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      const sau3 = useStore.getState();
      check('12 · khung báo `mediaTime` SAI (23,0 — chỗ cũ) giữa clip S5: KHÔNG lật sang X5, thước không nhảy',
        active() === a && sau3.currentTime < 15 && sau3.videoUrl === URL_A, `active=A:${active() === a} t=${sau3.currentTime} url=${sau3.videoUrl === URL_A ? 'A' : 'B'}`);
      /* 12b — X5, thẻ ra ở 2×: `currentTime` CHẠY TRƯỚC khung đang trình. Khung hợp lệ cuối (15,967) tới khi đồng hồ thẻ
         đã 16,01 (quá điểm ra): onFrame HẸN lật cho lượt vẽ kế, và lượt publish ngay sau đó KHÔNG được đổi khe theo URL
         (biên nhận 20:07 `t7-bat-*`: đổi theo URL trước hẹn ⇒ thẻ vào play() có tiếng ngay, giữ khung đầu 483–500 ms). */
      await ban(b, 5, false); // B đã đỗ ở 5 từ sau cú lật X4 — trình lại khung (sẵn sàng)
      for (const mt of [15.5, 15.9]) await ban(a, mt); // thẻ A chạy tới gần mốc (thước theo nó)
      a.currentTime = 16.01; // đồng hồ thẻ đã quá điểm ra…
      const pub0 = useStore.getState().currentTime;
      await ban(a, 16 - 1 / 30, false); // …trong khi khung đang TRÌNH là khung hợp lệ cuối (15,967)
      const sauHen = { active: active() === a, url: useStore.getState().videoUrl === URL_A, t: useStore.getState().currentTime, pub0 };
      await ban(a, 16, false); // khung kế (đã qua điểm ra) ⇒ LẬT
      const sauLat = { active: active() === b, t: useStore.getState().currentTime };
      check('12b · thẻ ra 2× chạy trước khung: ở khung hợp lệ cuối KHÔNG đổi khe theo URL (A vẫn đang xem, preview A)',
        sauHen.active && sauHen.url, JSON.stringify(sauHen));
      check('12b · … khung kế ⇒ LẬT sang B ở đúng mốc 16', sauLat.active && Math.abs(sauLat.t - 16) < 1e-6, JSON.stringify(sauLat));
    }
    await act(async () => { useStore.getState().setIsPlaying(false); });
    await act(async () => { r12.unmount(); });
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * 12c. KHÔNG LẬT TRONG CHÍNH LƯỢT VẼ CỦA KHUNG HỢP LỆ CUỐI — nhận diện bằng dấu lượt vẽ `document.timeline.currentTime`
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Biên nhận 20:33 (A/B 4K): lượt vẽ nặng làm rAF chạy > nửa nhịp sau rVFC trong CÙNG lượt ⇒ phép cũ «đã trôi ≥ nửa nhịp»
   * lật ngay lượt ấy — giấu khung ra cuối, kèm giữ khung đầu 302–399 ms. jsdom không có `document.timeline`: dựng một cái. */
  console.log('\n─── 12c. Gói A: không lật trong CÙNG lượt vẽ với khung hợp lệ cuối (dấu `document.timeline`)');
  {
    const cb12c = new Map<Element, ((n: number, m: { mediaTime: number }) => void)[]>();
    (proto as any).requestVideoFrameCallback = function (this: Element, cb: any) { const l = cb12c.get(this) ?? []; l.push(cb); cb12c.set(this, l); return l.length; };
    (proto as any).cancelVideoFrameCallback = function () {};
    const tl = { currentTime: 5000 };
    Object.defineProperty(win.document, 'timeline', { configurable: true, get: () => tl });
    const ban = async (el: HTMLVideoElement, mt: number, cho = 5) => {
      el.currentTime = mt;
      const l = cb12c.get(el) ?? [];
      cb12c.delete(el);
      await act(async () => { const now = performance.now(); for (const f of l) f(now, { mediaTime: mt }); await new Promise((r) => setTimeout(r, cho)); });
    };
    const mauA = { ...(useStore.getState().segments.find((x) => !x.sourceId) ?? useStore.getState().segments[0]), sourceId: undefined };
    const mauB = { ...(useStore.getState().segments.find((x) => x.sourceId === idB) ?? useStore.getState().segments[0]), sourceId: idB };
    await act(async () => { useStore.setState({ segments: [
      { ...mauA, id: 'w1', startTime: 0, endTime: 10, timelineStart: 0, isSource: false, tocDo: null },
      { ...mauB, id: 'w2', startTime: 20, endTime: 30, timelineStart: 10, isSource: false, tocDo: null },
    ] as never, musicTracks: [], undoStack: [], redoStack: [] } as never); });
    const r = createRoot(host);
    await act(async () => { r.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(8.5); });
    await act(async () => { await new Promise((rs) => setTimeout(rs, 20)); });
    const a = active()!;
    datRs(a, 4);
    a.currentTime = 8.5;
    await act(async () => { banSuKien(a, 'loadedmetadata'); banSuKien(a, 'seeked'); });
    await act(async () => { await new Promise((rs) => setTimeout(rs, 20)); });
    const b = standby();
    if (b) {
      datRs(b, 4);
      await act(async () => { banSuKien(b, 'loadedmetadata'); });
      await ban(b, 20);
      await act(async () => { useStore.getState().setIsPlaying(true); });
      for (const mt of [9.5, 9.9]) { tl.currentTime += 33; await ban(a, mt); }
      tl.currentTime += 33;
      await ban(a, 10 - 1 / 30, 60); // khung hợp lệ cuối; CÙNG lượt vẽ kéo dài 60 ms (rAF chạy nhiều lần, dấu lượt KHÔNG đổi)
      const cungLuot = active() === a;
      tl.currentTime += 16.7; // sang lượt vẽ kế
      await act(async () => { await new Promise((rs) => setTimeout(rs, 60)); });
      check('12c · lượt vẽ nặng (> nửa nhịp) mà dấu lượt vẽ CHƯA đổi ⇒ KHÔNG lật (khung ra cuối vẫn được chiếu)', cungLuot, `active=A:${cungLuot}`);
      check('12c · dấu lượt vẽ đổi ⇒ vòng rAF LẬT sang B ở đúng mốc 10', active() === b && Math.abs(useStore.getState().currentTime - 10) < 1e-6,
        `active=B:${active() === b} t=${useStore.getState().currentTime}`);
    } else check('12c · dàn cảnh có khe rỗi', false, 'không thấy standby');
    await act(async () => { useStore.getState().setIsPlaying(false); });
    await act(async () => { r.unmount(); });
    delete (win.document as any).timeline;
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * 14–15. REVIEW TÍCH HỢP 19/09 — bốn chỗ cú lật đi SAI đường mà §7/§11/§12 không chạm tới
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * C2 · Effect play gặp thẻ ra đã `ended` (lượt commit trễ) ⇒ hàm `ended` ⇒ `latKheRoi` ⇒ `flushSync` TỪ TRONG passive
   *      effect: React không flush được, cú hoán đổi xếp hàng, `latKheRoi` tưởng bị từ chối, xoá hẹn phát + chờ mở tiếng
   *      ⇒ commit xếp hàng `play()` thẻ vào CÓ TIẾNG ngay trong commit lật — đúng biến thể đã đo và bỏ.
   * C4 · Chờ mở tiếng tin `mediaTime` của rVFC mà không qua phép đồng hồ 0,5 s của onFrame ⇒ một khung CŨ (chỗ thẻ đứng
   *      trước cú đỗ — hình dạng §12) mở tiếng thẻ vừa lật trước `play()`.
   * C1 · Xem thử màu BẬT (canvas WebGL phủ CẢ HAI thẻ): effect rVFC hạ cửa `khungDaTrinhRef` ở cú lật ⇒ canvas không nạp
   *      khung điểm vào (thẻ đỗ đã trình nó lúc còn ẩn — rVFC kế của nó là khung TIẾN, sau `play()` hoãn) ⇒ khung ra cuối
   *      đứng, khung điểm vào mất. Thước `--moinoi` đo thẻ `<video>`, không đo canvas. Lớp màu giả ghi từng lần vẽ.
   * C3 · Cửa sổ lật 0,25 s hẹp hơn MỘT khung ra (15 khung/s ở 0,25× = 0,267 s timeline), hay thước đứng lại vì khung hợp
   *      lệ cuối không publish được (đồng hồ thẻ đã quá đuôi ⇒ `dangChoLat` nhường) sau một cú kẹt luồng chính ⇒ hẹn lật bị
   *      từ chối trong khi cửa gác đường lui (hỏi KHÔNG cửa sổ) đã tắt đường lui ⇒ khung đã cắt đứng suốt cú seek.
   * rVFC giả có HUỶ thật (`cancelVideoFrameCallback` gỡ đúng callback): callback cũ của thẻ vừa rời vai không được nổ lại. */
  {
    const { LopXemThuMau } = await import('../../src/cut/components/xemThuMau');
    let soHandle = 0;
    const cho14 = new Map<number, { el: Element; cb: (n: number, m: { mediaTime: number }) => void }>();
    (proto as any).requestVideoFrameCallback = function (this: Element, cb: any) { soHandle += 1; cho14.set(soHandle, { el: this, cb }); return soHandle; };
    (proto as any).cancelVideoFrameCallback = function (h: number) { cho14.delete(h); };
    const cho = (ms: number) => act(async () => { await new Promise((rs) => setTimeout(rs, ms)); });
    /** Thẻ trình một khung: `mediaTime` = `mt`; `ct` = đồng hồ thẻ lúc callback chạy (mặc định = mt; null = không đụng).
     *  `ngay` chạy ĐỒNG BỘ ngay sau các callback — trước mọi rAF (vòng hẹn lật có thể lật trong lúc chờ `doi`). */
    const ban = async (el: HTMLVideoElement, mt: number, ct: number | null = mt, doi = 5, ngay?: () => void) => {
      if (ct !== null) el.currentTime = ct;
      const l = [...cho14].filter(([, v]) => v.el === el);
      for (const [h] of l) cho14.delete(h);
      await act(async () => {
        const now = performance.now();
        for (const [, v] of l) v.cb(now, { mediaTime: mt });
        ngay?.();
        await new Promise((rs) => setTimeout(rs, doi));
      });
    };
    const soMuted = (el: HTMLVideoElement): boolean[] => {
      const so: boolean[] = [];
      const mo = Object.getOwnPropertyDescriptor(win.HTMLMediaElement.prototype, 'muted')!;
      Object.defineProperty(el, 'muted', { configurable: true, get() { return mo.get!.call(el); }, set(v: boolean) { so.push(v); mo.set!.call(el, v); } });
      return so;
    };
    /** Sổ gán `currentTime` của thẻ: mọi cú gán của APP là một cú seek; đồng hồ thẻ đổi bằng `datCt`. */
    const soGan = (el: HTMLVideoElement) => {
      const gan: number[] = [];
      let gt = el.currentTime;
      Object.defineProperty(el, 'currentTime', { configurable: true, get: () => gt, set: (v: number) => { gan.push(v); gt = v; } });
      return { gan, datCt: (v: number) => { gt = v; } };
    };
    const mauA = { ...(useStore.getState().segments.find((x) => !x.sourceId) ?? useStore.getState().segments[0]), sourceId: undefined };
    const mauB = { ...(useStore.getState().segments.find((x) => x.sourceId === idB) ?? useStore.getState().segments[0]), sourceId: idB };
    /** A[0,60)@0 → B[0,90)@60: A đang xem, khe rỗi giữ B, ĐỖ ở 0 và đã TRÌNH khung ấy; đang phát, A đã chiếu tới 59,6. */
    const dungCanhAB = async (mau?: Record<string, number>) => {
      await act(async () => { useStore.setState({ segments: [
        { ...mauA, id: 'k1', startTime: 0, endTime: 60, timelineStart: 0, isSource: false, tocDo: null, mau },
        { ...mauB, id: 'k2', startTime: 0, endTime: 90, timelineStart: 60, isSource: false, tocDo: null, mau },
      ] as never, musicTracks: [], undoStack: [], redoStack: [] } as never); });
      const r = createRoot(host);
      await act(async () => { r.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
      await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(58); });
      await cho(20);
      const a = active()!;
      datRs(a, 4);
      a.currentTime = 58;
      await act(async () => { banSuKien(a, 'loadedmetadata'); banSuKien(a, 'seeked'); });
      await act(async () => { useStore.getState().setCurrentTime(58.2); });
      await cho(20);
      const b = standby();
      if (b && b.getAttribute('src') === URL_B) {
        datRs(b, 4);
        await act(async () => { banSuKien(b, 'loadedmetadata'); });
        await ban(b, 0);
        await act(async () => { useStore.getState().setIsPlaying(true); });
        for (const mt of [58.5, 59.2, 59.6]) await ban(a, mt);
      }
      return { r, a, b: b && b.getAttribute('src') === URL_B ? b : null };
    };
    const thaCanh = async (r: ReturnType<typeof createRoot>) => {
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { r.unmount(); });
    };

    console.log('\n─── 14. Review tích hợp: lật từ effect `ended` (C2) · khung cũ không mở tiếng (C4) · canvas màu vẽ khung điểm vào (C1)');
    {
      const { r, a, b } = await dungCanhAB();
      if (b) {
        const ghiB = soMuted(b);
        const p0 = playMuted.filter((q) => q.el === b).length;
        const loi: string[] = [];
        const errGoc = console.error;
        console.error = (...args: unknown[]) => { loi.push(args.map(String).join(' ')); };
        Object.defineProperty(a, 'ended', { configurable: true, get: () => true });
        a.currentTime = 60;
        try {
          await act(async () => { useStore.getState().setCurrentTime(59.99, { lienTuc: true }); }); // lượt commit TRỄ (publish thường, lệch < nửa khung ⇒ không seek): thẻ ra đã hết phim, `ended` chưa tới
          await cho(20);
        } finally {
          console.error = errGoc;
        }
        const st = useStore.getState();
        const lp = playMuted.filter((q) => q.el === b).slice(p0);
        check('14 · C2 · effect play gặp thẻ ra `ended` ⇒ vẫn LẬT sang B ở đúng mốc 60 (B đang xem, preview B)',
          active() === b && Math.abs(st.currentTime - 60) < 1e-6 && st.previewSourceId === idB,
          `active=B:${active() === b} t=${st.currentTime} preview=${st.previewSourceId}`);
        check('14 · C2 · không `flushSync` từ trong effect (React không phải cảnh báo «flushSync was called from inside a lifecycle method»)',
          !loi.some((s) => s.includes('flushSync was called from inside a lifecycle method')), loi.join(' | ').slice(0, 240));
        check('14 · C2 · B `play()` đúng MỘT lần, lúc đã active và còn CÂM; không một cú mở tiếng nào lên B trước khung tiến đầu',
          lp.length === 1 && lp[0].role === 'active' && lp[0].muted === true && !ghiB.includes(false) && b.muted === true,
          JSON.stringify({ play: lp.map((q) => [q.muted, q.role]), ghiMuted: ghiB, muted: b.muted }));
        delete (a as any).ended;
      } else check('14 · C2 · dàn cảnh có khe rỗi giữ B', false, 'không thấy standby');
      await thaCanh(r);
    }
    {
      const { r, a, b } = await dungCanhAB();
      if (b) {
        await ban(a, 60 - 1 / 30); // khung hợp lệ cuối ⇒ hẹn
        await ban(a, 60); // qua điểm ra ⇒ LẬT
        const sauLat = { active: active() === b, muted: b.muted };
        await ban(b, 23, null); // rVFC báo khung CŨ (23,0 — chỗ thẻ đứng trước cú đỗ) trong khi đồng hồ B vẫn ở điểm vào 0
        const sauKhungCu = b.muted;
        await ban(b, 1 / 30); // khung TIẾN thật
        check('14 · C4 · ĐỐI CHỨNG: lật xong, B đang xem và còn câm chờ khung tiến', sauLat.active && sauLat.muted === true, JSON.stringify(sauLat));
        check('14 · C4 · khung báo `mediaTime` CŨ (23,0 — lệch đồng hồ thẻ > 0,5 s) KHÔNG mở tiếng thẻ vừa lật', sauKhungCu === true, `muted=${sauKhungCu}`);
        check('14 · C4 · khung tiến THẬT (1/30) ⇒ mở tiếng như thường', b.muted === false, `muted=${b.muted}`);
      } else check('14 · C4 · dàn cảnh có khe rỗi giữ B', false, 'không thấy standby');
      await thaCanh(r);
    }
    {
      const soVe: { el: HTMLVideoElement; t: number }[] = [];
      const lopGia = {
        song: true,
        get dangSong() { return this.song; },
        datThongSo() {},
        ve(v: HTMLVideoElement) { soVe.push({ el: v, t: v.currentTime }); return true; },
        huy() { this.song = false; },
      };
      const moGoc = LopXemThuMau.mo;
      (LopXemThuMau as any).mo = () => lopGia;
      try {
        const { r, a, b } = await dungCanhAB({ phoiSang: 20 });
        if (b) {
          await cho(40); // vòng vẽ màu chạy vài nhịp trên thẻ ra
          const veA = soVe.filter((x) => x.el === a).length;
          const moc = soVe.length;
          await ban(a, 60 - 1 / 30); // khung hợp lệ cuối ⇒ hẹn (vòng rAF có thể lật ngay trong lúc chờ)
          if (active() === a) await ban(a, 60); // …không thì khung qua điểm ra LẬT
          const latDuoc = active() === b;
          await cho(60); // ~3 nhịp rAF — B CHƯA trình khung tiến nào (play() của jsdom không chạy đồng hồ)
          /* Từ cú lật (lần vẽ ĐẦU TIÊN lên B) trở đi: lần vẽ ấy phải là khung điểm vào (giây 0) và không lần nào về lại A. Trước
             cú lật vòng vẽ có thể còn vẽ khung hợp lệ cuối của A — đúng, đó là khung ra cuối. */
          const sau = soVe.slice(moc).map((x) => [x.el === b ? 'B' : x.el === a ? 'A' : '?', x.t] as const);
          const iB = sau.findIndex(([el]) => el === 'B');
          check('14 · C1 · ĐỐI CHỨNG: xem thử màu bật — canvas vẽ thẻ ra A trước mối nối; cú lật xảy ra', veA >= 1 && latDuoc, `vẽ A ${veA} lần · lật=${latDuoc}`);
          check('14 · C1 · lật xong, TRƯỚC khung tiến đầu của B: canvas màu nạp CHÍNH khung điểm vào của B (thẻ B, giây 0) và không vẽ lại A',
            iB >= 0 && sau[iB][1] === 0 && sau.slice(iB).every(([el]) => el === 'B') && sau.slice(0, iB).every(([el, t]) => el === 'A' && t >= 59.9),
            JSON.stringify(sau));
        } else check('14 · C1 · dàn cảnh có khe rỗi giữ B', false, 'không thấy standby');
        await thaCanh(r);
      } finally {
        (LopXemThuMau as any).mo = moGoc;
        lopGia.song = false;
      }
    }

    /* 15 · C3 — CÙNG NGUỒN qua khe rỗi (thẻ thứ hai cùng src đỗ ở điểm đến), hai ca đường lui bị tắt oan. */
    console.log('\n─── 15. Review tích hợp C3: cửa sổ lật đủ rộng cho MỘT khung ra; thước đứng lại sau cú kẹt vẫn lật (không seek tại chỗ)');
    const canhCungNguon = async (ds: unknown[], thuoc0: number, nguon0: number, dich: number) => {
      await act(async () => { useStore.setState({ segments: ds as never, musicTracks: [], undoStack: [], redoStack: [] } as never); });
      const r = createRoot(host);
      await act(async () => { r.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
      await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(thuoc0); });
      await cho(20);
      const a = active()!;
      datRs(a, 4);
      a.currentTime = nguon0;
      await act(async () => { banSuKien(a, 'loadedmetadata'); banSuKien(a, 'seeked'); });
      await cho(20);
      const b = standby();
      const ok = !!b && b.getAttribute('src') === URL_A;
      if (b && ok) {
        datRs(b, 4);
        await act(async () => { banSuKien(b, 'loadedmetadata'); });
        await ban(b, dich);
      }
      return { r, a, b: ok ? b : null };
    };
    {
      /* 15a — 15 khung/s, clip ra ở 0,25×: một khung ra = 0,267 s timeline. Khung hợp lệ cuối (9,933) cách mốc 40 đúng
         một khung ⇒ thước lúc tới hẹn là 39,733, NGOÀI cửa 0,25 s cũ ⇒ hẹn bị từ chối; khung kế (đã cắt) ⇒ nhảy thước +
         seek tại chỗ (khung đã cắt đứng suốt cú seek). */
      const probe15 = { ...probeOf(60), video: { fps: 15 } } as never;
      const goc = useStore.getState();
      const probeGoc = goc.probe;
      const probeNguonGoc = goc.sources.find((e) => e.id === mainId)?.probe ?? null;
      await act(async () => { useStore.setState((st) => ({ probe: probe15, sources: st.sources.map((e) => (e.id === mainId ? { ...e, probe: probe15 } : e)) }) as never); });
      const { r, a, b } = await canhCungNguon([
        { ...mauA, id: 'q1', startTime: 0, endTime: 10, timelineStart: 0, isSource: false, tocDo: { rate: 0.25, giuCaoDo: true } },
        { ...mauA, id: 'q2', startTime: 40, endTime: 50, timelineStart: 40, isSource: false, tocDo: null },
      ], 38.5, 9.625, 40);
      if (b) {
        await act(async () => { useStore.setState((st) => ({ probe: probe15, sources: st.sources.map((e) => (e.id === mainId ? { ...e, probe: probe15 } : e)) }) as never); });
        const sa = soGan(a);
        await act(async () => { useStore.getState().setIsPlaying(true); });
        for (let k = 145; k <= 149; k++) { sa.datCt(k / 15); await ban(a, k / 15, null, 70); } // mỗi khung publish (≥ nhịp 66 ms)
        await cho(330); // tới hẹn (khung ra 267 ms)
        if (active() === a) { sa.datCt(10); await ban(a, 10, null, 30); } // chưa lật ⇒ khung ĐÃ CẮT tới
        const st = useStore.getState();
        check('15a · C3 · 15 khung/s ở 0,25× (một khung ra 0,267 s > 0,25): tới hẹn ⇒ LẬT sang thẻ thứ hai đúng mốc 40',
          active() === b && Math.abs(st.currentTime - 40) < 1e-6, `active=b:${active() === b} t=${st.currentTime}`);
        check('15a · C3 · … thẻ ra KHÔNG bị seek tại chỗ (khung đã cắt không đứng trên màn suốt cú seek)', sa.gan.length === 0, JSON.stringify(sa.gan));
      } else check('15a · C3 · dàn cảnh: khe rỗi giữ chính file A đỗ ở 40', false, 'không thấy standby');
      await thaCanh(r);
      await act(async () => { useStore.setState((st) => ({ probe: probeGoc, sources: st.sources.map((e) => (e.id === mainId ? { ...e, probe: probeNguonGoc } : e)) }) as never); });
    }
    {
      /* 15b — 30 khung/s, 1×; luồng chính KẸT sau khung 9,5 (thước đứng 9,5): rVFC kế tới là khung hợp lệ cuối 9,967 mà
         đồng hồ thẻ đã 10,005 (quá đuôi) ⇒ publish của khung ấy nhường cú lật đã hẹn (`dangChoLat`), thước VẪN 9,5. Tới hẹn:
         hỏi cửa sổ bằng thước đứng lại ⇒ từ chối; cửa gác đường lui đã hỏi KHÔNG cửa sổ ⇒ không ai làm gì tới khung đã cắt. */
      const { r, a, b } = await canhCungNguon([
        { ...mauA, id: 'j1', startTime: 0, endTime: 10, timelineStart: 0, isSource: false, tocDo: null },
        { ...mauA, id: 'j2', startTime: 40, endTime: 50, timelineStart: 10, isSource: false, tocDo: null },
      ], 8.5, 8.5, 40);
      if (b) {
        const sa = soGan(a);
        await act(async () => { useStore.getState().setIsPlaying(true); });
        sa.datCt(9.5);
        await ban(a, 9.5, null, 5);
        const thuocKet = useStore.getState().currentTime;
        sa.datCt(10.005);
        let thuocSauKhungCuoi = Number.NaN;
        await ban(a, 10 - 1 / 30, null, 5, () => { thuocSauKhungCuoi = useStore.getState().currentTime; }); // khung hợp lệ cuối, đồng hồ thẻ đã quá đuôi
        await cho(50); // tới hẹn
        if (active() === a) { sa.datCt(10.04); await ban(a, 10.033, null, 30); } // chưa lật ⇒ khung ĐÃ CẮT tới
        const st = useStore.getState();
        check('15b · ĐỐI CHỨNG: thước đứng ở 9,5 qua cả khung hợp lệ cuối (khung ấy không publish được)',
          Math.abs(thuocKet - 9.5) < 1e-6 && Math.abs(thuocSauKhungCuoi - 9.5) < 1e-6, `thước ${thuocKet} → ${thuocSauKhungCuoi}`);
        check('15b · C3 · thước đứng lại > 0,25 s sau cú kẹt: tới hẹn vẫn LẬT (vị trí của chính khung hẹn) — B đang xem, thước 10',
          active() === b && Math.abs(st.currentTime - 10) < 1e-6, `active=b:${active() === b} t=${st.currentTime}`);
        check('15b · C3 · … thẻ ra KHÔNG bị seek tại chỗ', sa.gan.length === 0, JSON.stringify(sa.gan));
      } else check('15b · C3 · dàn cảnh: khe rỗi giữ chính file A đỗ ở 40', false, 'không thấy standby');
      await thaCanh(r);
    }
  }

  // A play() rejection belongs to its request, not to a newer playback session on the same element.
  console.log('\n─── 16. Late play rejection cannot stop a restarted session');
  {
    const oldPlay = proto.play;
    const oldPause = proto.pause;
    const oldPaused = Object.getOwnPropertyDescriptor(proto, 'paused');
    const stopped = new WeakMap<Element, boolean>();
    const requests: { el: HTMLVideoElement; reject: (e: Error) => void }[] = [];
    Object.defineProperty(proto, 'paused', { configurable: true, get(this: Element) { return stopped.get(this) ?? true; } });
    proto.play = function (this: HTMLVideoElement) {
      stopped.set(this, false);
      return new Promise<void>((_resolve, reject) => { requests.push({ el: this, reject }); });
    };
    proto.pause = function (this: HTMLVideoElement) { stopped.set(this, true); };
    const sample = useStore.getState().segments[0];
    await act(async () => {
      useStore.getState().setIsPlaying(false);
      useStore.getState().setPreviewSource(mainId);
      useStore.setState({ segments: [{ ...sample, id: 'late-play', sourceId: undefined, startTime: 0, endTime: 60, timelineStart: 0, isSource: false, tocDo: null }], musicTracks: [], overlays: [] } as never);
    });
    const r = createRoot(host);
    await act(async () => { r.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await act(async () => { useStore.getState().setCurrentTime(5); });
    const a = active()!;
    datRs(a, 4);
    await act(async () => { banSuKien(a, 'loadedmetadata'); banSuKien(a, 'seeked'); });
    await act(async () => { useStore.getState().setIsPlaying(true); });
    const previous = requests.filter((q) => q.el === a).at(-1)!;
    await act(async () => { useStore.getState().setIsPlaying(false); });
    await act(async () => { useStore.getState().setIsPlaying(true); });
    const current = requests.filter((q) => q.el === a).at(-1)!;
    check('16 · two separate play requests on the same element', !!previous && !!current && previous !== current);
    await act(async () => { previous?.reject(Object.assign(new Error('old playback interrupted'), { name: 'AbortError' })); });
    check('16 · previous AbortError must not stop the newer playback', useStore.getState().isPlaying);
    await act(async () => { current?.reject(Object.assign(new Error('current codec rejected'), { name: 'NotSupportedError' })); });
    check('16 · current real failure must still stop playback', !useStore.getState().isPlaying);
    await act(async () => { r.unmount(); });
    proto.play = oldPlay;
    proto.pause = oldPause;
    if (oldPaused) Object.defineProperty(proto, 'paused', oldPaused); else delete (proto as any).paused;
  }

  /* ── 17. KHỞI ĐỘNG BÒ (26/09, làn F1) ───────────────────────────────────────────────────────────────────────────
     Bước mối nối còn lại sau 3.4 = độ trễ «đứng → chạy» của thẻ đỗ (`play()` sau lật → khung tiến đầu 50–180 ms trên bản
     cài). Hợp đồng: khe rỗi ĐÃ đỗ + đã trình khung điểm vào (pts biết) ⇒ còn ≤ 0,6 s tới mốc (không sớm hơn) nó được
     `play()` ĐÚNG MỘT lần, còn ẩn + câm, ở tốc độ BÒ: bò 1,5 s vẫn chưa qua nửa khung — không khung nào sau khung điểm vào
     được trình lúc ẩn. Tới mốc: LẬT trong cùng lượt dù thẻ đã bò vài ms (vẫn khung điểm vào), không `play()` thêm, không
     seek, tốc độ clip trả ngay, CÂM tới khung tiến đầu. Dừng giữa lúc bò ⇒ thẻ dừng, tốc độ clip, về ĐÚNG điểm vào; bò quá
     1 s không lật ⇒ tự dừng. ĐỐI CHỨNG ÂM: cờ tắt ⇒ không một `play()` nào lên khe rỗi trước lật (hợp đồng §7). `paused`
     ở đây là cờ thật (play/pause đổi nó) — thiếu nó thì mọi thẻ «đang dừng» và cú lật không thấy thẻ đã chạy. */
  console.log('\n─── 17. Khởi động BÒ: khe rỗi đỗ sẵn play() ở tốc độ bò (≤ nửa khung) trước mốc; cú lật chỉ trả tốc độ');
  {
    datKhoiDongBo(true);
    const playGoc = proto.play;
    const pauseGoc = proto.pause;
    const pausedGoc = Object.getOwnPropertyDescriptor(proto, 'paused');
    const dung = new WeakMap<Element, boolean>();
    Object.defineProperty(proto, 'paused', { configurable: true, get(this: Element) { return dung.get(this) ?? true; } });
    const so17: { el: Element; muted: boolean; role: string | undefined; rate: number }[] = [];
    proto.play = function (this: HTMLVideoElement) {
      dung.set(this, false);
      so17.push({ el: this, muted: this.muted, role: this.dataset.videoRole, rate: this.playbackRate });
      return Promise.resolve();
    };
    proto.pause = function (this: HTMLVideoElement) { dung.set(this, true); };
    const cb = new Map<Element, ((n: number, m: { mediaTime: number }) => void)[]>();
    (proto as any).requestVideoFrameCallback = function (this: Element, f: any) { const l = cb.get(this) ?? []; l.push(f); cb.set(this, l); return l.length; };
    (proto as any).cancelVideoFrameCallback = function () {};
    /** Thẻ trình một khung: đồng hồ thẻ ở `mt`, khung trình có pts `pts` (mặc định = `mt`; khác = điểm vào GIỮA khung). */
    const ban = async (el: HTMLVideoElement, mt: number, pts = mt) => {
      el.currentTime = mt;
      const l = cb.get(el) ?? [];
      cb.delete(el);
      await act(async () => { const now = performance.now(); for (const f of l) f(now, { mediaTime: pts }); await new Promise((r) => setTimeout(r, 5)); });
    };
    const theoDoiGan = (el: HTMLVideoElement) => {
      const so: number[] = [];
      let gt = el.currentTime;
      Object.defineProperty(el, 'currentTime', { configurable: true, get: () => gt, set: (v: number) => { so.push(v); gt = v; } });
      return so;
    };
    const KHUNG = 1 / 30;
    /* fps của B/C: bò chỉ khi nguồn kế KHAI fps (khung dự phòng 1/30 có thể dài hơn khung thật — ca 17h). */
    const datFps = (url: string, fps: number | undefined) => act(async () => {
      const e = useStore.getState().sources.find((x) => x.url === url)!;
      useStore.getState().updateSourceMedia(e.id, { url, probe: { ...e.probe!, video: fps ? { index: 0, codecType: 'video', codecName: 'h264', fps } : undefined } });
    });
    await datFps(URL_B, 30);
    await datFps(URL_C, 30);
    await act(async () => {
      useStore.getState().setIsPlaying(false);
      useStore.setState({ segments: ds7 as never, musicTracks: [], overlays: [] } as never);
      useStore.getState().setPreviewSource(mainId);
    });
    const r17 = createRoot(host);
    await act(async () => { r17.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await act(async () => { useStore.getState().setCurrentTime(58); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const a = active()!;
    datRs(a, 4);
    a.currentTime = 58;
    await act(async () => { banSuKien(a, 'loadedmetadata'); banSuKien(a, 'seeked'); });
    await act(async () => { useStore.getState().setCurrentTime(58.2); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const b = standby();
    if (!a || !b || b.getAttribute('src') !== URL_B) check('17 · dàn cảnh: A đang xem, khe rỗi giữ B', false, `standby ${b?.getAttribute('src')}`);
    else {
      datRs(b, 4);
      await act(async () => { banSuKien(b, 'loadedmetadata'); });
      await ban(b, 0); // khung điểm vào (pts 0) được TRÌNH lúc ẩn ⇒ đỗ xong, trần bò biết
      await act(async () => { useStore.getState().setIsPlaying(true); });
      const playB = () => so17.filter((q) => q.el === b);
      for (const mt of [58.5, 59.2]) await ban(a, mt);
      check('17 · còn 1,5 → 0,8 s (> 0,6 s): KHÔNG play() nào lên khe rỗi', playB().length === 0, `${playB().length} lần`);
      await ban(a, 59.6);
      const p = playB();
      check('17 · còn 0,4 s: khe rỗi play() ĐÚNG MỘT lần, còn ẩn + câm, đang chạy', p.length === 1 && p[0].role === 'standby' && p[0].muted === true && !b.paused,
        JSON.stringify(p.map((q) => [q.role, q.muted])));
      check('17 · tốc độ BÒ: bò 1,5 s vẫn chưa qua nửa khung điểm vào', p.length === 1 && p[0].rate > 0 && p[0].rate * 1.5 <= KHUNG / 2 + 1e-9,
        `rate ${p[0]?.rate} · 1,5 s = ${((p[0]?.rate ?? 0) * 1500).toFixed(2)} ms nguồn, nửa khung ${(KHUNG * 500).toFixed(2)} ms`);
      check('17 · bò với cao độ của thuật toán tốc độ đích 1× (preservesPitch = false ⇒ Varispeed, không đổi thuật toán lúc lật)',
        (b as unknown as { preservesPitch?: boolean }).preservesPitch === false, String((b as unknown as { preservesPitch?: boolean }).preservesPitch));
      b.currentTime = 0.004; // đồng hồ bò 4 ms — vẫn khung điểm vào (không khung mới, không rVFC)
      await ban(a, 60 - KHUNG);
      check('17 · khung hợp lệ cuối của A ⇒ chỉ hẹn: A còn đang xem', active() === a, `active=A:${active() === a}`);
      const ganB = theoDoiGan(b);
      /* Mọi cú gán tốc độ lên thẻ vào kèm VAI của nó lúc gán — hợp đồng «cú lật TỰ trả tốc độ lúc còn ẩn» (xem check dưới). */
      const ghiRate: [number, string | undefined][] = [];
      {
        let r = b.playbackRate;
        Object.defineProperty(b, 'playbackRate', { configurable: true, get: () => r, set: (v: number) => { ghiRate.push([v, b.dataset.videoRole]); r = v; } });
      }
      let latNgay = false;
      {
        a.currentTime = 60;
        const l = cb.get(a) ?? [];
        cb.delete(a);
        await act(async () => {
          const now = performance.now();
          for (const f of l) f(now, { mediaTime: 60 });
          latNgay = active() === b;
          await new Promise((r) => setTimeout(r, 5));
        });
      }
      // Thước = mốc 60 cộng đúng phần đồng hồ thẻ vào đã bò (thước đi theo đồng hồ thẻ) — không lùi, không quá nửa khung.
      const tSauLat = useStore.getState().currentTime;
      check('17 · khung qua điểm ra ⇒ LẬT trong cùng lượt dù thẻ vào đã bò 4 ms (vẫn khung điểm vào), thước 60 + 4 ms',
        latNgay && tSauLat >= 60 - 1e-6 && tSauLat <= 60.004 + 1e-6, `lật ngay=${latNgay} t=${useStore.getState().currentTime}`);
      check('17 · lật KHÔNG play() thêm (thẻ đã chạy) và KHÔNG seek thẻ vào', playB().length === 1 && ganB.length === 0,
        `play ${playB().length} · gán ${JSON.stringify(ganB)}`);
      check('17 · lật trả tốc độ clip (1×) lên thẻ vào; thẻ vẫn chạy, còn CÂM tới khung tiến đầu', b.playbackRate === 1 && !b.paused && b.muted === true,
        `rate ${b.playbackRate} paused ${b.paused} muted ${b.muted}`);
      /* HỢP ĐỒNG ĐỘC LẬP (sau 3.5, brief F1): cú lật TỰ trả tốc độ clip lên thẻ đang BÒ khi nó còn ẨN — không trông vào effect
         TỐC ĐỘ CLIP (chạy sau commit lật, lên thẻ ĐÃ hiện) hay lượt làm mới tốc độ lúc đỗ (17i). Đột biến: bỏ dòng trả tốc độ
         trong `latKheRoi` ⇒ cú gán đầu tiên là của effect, vai 'active' ⇒ đỏ (check trên vẫn xanh — chính cú che đã đo). */
      check('17 · cú lật tự trả tốc độ clip lúc thẻ vào còn ẨN (cú gán đầu sau bò: 1× ở vai standby)',
        ghiRate.length > 0 && ghiRate[0][0] === 1 && ghiRate[0][1] === 'standby', JSON.stringify(ghiRate));
      await ban(b, KHUNG);
      check('17 · khung TIẾN đầu của B ⇒ mở tiếng', b.muted === false, `muted=${b.muted}`);

      // Mối nối B → C (thước 150): dừng giữa lúc bò · bò quá hạn · cờ tắt.
      await act(async () => { useStore.getState().setIsPlaying(false); useStore.getState().setCurrentTime(148.4); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      const b2 = active()!;
      const c = standby();
      if (!c || c.getAttribute('src') !== URL_C) check('17 · dàn cảnh mối nối B→C có khe rỗi giữ C', false, `standby ${c?.getAttribute('src')}`);
      else {
        datRs(c, 4);
        await act(async () => { banSuKien(c, 'loadedmetadata'); });
        await ban(c, 0);
        await act(async () => { useStore.getState().setIsPlaying(true); });
        // Thẻ của C là thẻ cũ của A (hai khe luân phiên) ⇒ đếm từ mốc này.
        const c0 = so17.filter((q) => q.el === c).length;
        const playC = () => so17.filter((q) => q.el === c).length - c0;
        await ban(b2, 89.5);
        check('17 · mối nối 2: còn 0,5 s ⇒ C bò', playC() === 1 && !c.paused, `play ${playC()} paused ${c.paused}`);
        c.currentTime = 0.004; // đồng hồ bò 4 ms
        const ganC = theoDoiGan(c);
        await act(async () => { useStore.getState().setIsPlaying(false); });
        await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
        check('17 · DỪNG giữa lúc bò ⇒ C dừng, tốc độ 1×, KHÔNG seek (4 ms vẫn khung điểm vào), không lật',
          c.paused && c.playbackRate === 1 && ganC.length === 0 && active() === b2,
          `paused ${c.paused} rate ${c.playbackRate} gán ${JSON.stringify(ganC)} active=B:${active() === b2}`);
        await act(async () => { useStore.getState().setIsPlaying(true); });
        await ban(b2, 89.5);
        const lanBo = playC();
        const rate2 = so17.filter((q) => q.el === c).at(-1)?.rate ?? 0;
        check('17 · bò LẠI sau khi dừng: trần là phần CÒN LẠI — 4 ms đã bò + 1,5 s bò mới ≤ nửa khung', lanBo === 2 && rate2 > 0 && 0.004 + rate2 * 1.5 <= KHUNG / 2 + 1e-9,
          `bò ${lanBo} rate ${rate2}`);
        c.currentTime = 0.009; // bò thêm 5 ms rồi quá hạn
        ganC.length = 0; // cú gán vừa rồi là đồng hồ bò của bàn đo, không phải seek của app
        await act(async () => { await new Promise((r) => setTimeout(r, 1150)); }); // thẻ ra không trình thêm khung nào
        check('17 · bò quá 1 s mà không lật ⇒ C tự dừng, tốc độ 1×, vẫn là khe rỗi, không seek', c.paused && c.playbackRate === 1 && active() === b2 && ganC.length === 0,
          `paused ${c.paused} rate ${c.playbackRate} active=B:${active() === b2} gán ${JSON.stringify(ganC)}`);
        datKhoiDongBo(false);
        await act(async () => { useStore.getState().setIsPlaying(false); });
        await act(async () => { useStore.getState().setIsPlaying(true); });
        await ban(b2, 89.5);
        check('17 · ĐỐI CHỨNG: cờ bò tắt ⇒ không play() nào lên C trước lật (hợp đồng §7)', playC() === lanBo, `play C ${lanBo} → ${playC()}`);
        await ban(b2, 90 - KHUNG);
        {
          b2.currentTime = 90;
          const l = cb.get(b2) ?? [];
          cb.delete(b2);
          await act(async () => { const now = performance.now(); for (const f of l) f(now, { mediaTime: 90 }); await new Promise((r) => setTimeout(r, 5)); });
        }
        const lanCuoi = so17.filter((q) => q.el === c).at(-1);
        check('17 · C đã bò 9 ms rồi bị dừng ⇒ vẫn LẬT đúng mốc (không đường lui, không seek), play() sau lật lúc đã active + câm',
          active() === c && ganC.length === 0 && playC() === lanBo + 1 && lanCuoi?.role === 'active' && lanCuoi?.muted === true,
          `active=C:${active() === c} gán ${JSON.stringify(ganC)} play ${playC()} ${JSON.stringify(lanCuoi && [lanCuoi.role, lanCuoi.muted])}`);
        datKhoiDongBo(true);
      }
    }
    await act(async () => { useStore.getState().setIsPlaying(false); });
    await act(async () => { r17.unmount(); });

    /* ── 17b · CA BIÊN CỦA TRẦN BÒ (rà soát vòng 1, 26/09) — mỗi ca một lần gắn mới, mối nối A→B ở 60, điểm vào B = 0.
       Mỗi ca ĐỎ dưới đúng một đột biến (đo): 17e bỏ vế ¾ khung / nới 0,75 → 3 · 17f nới dung sai chỗ đỗ đã bò lên một khung ·
       17f' bỏ `huyBo()` khi từ chối lật · 17g bỏ `|| coClipGiuRef` · 17h bò theo khung dự phòng · 17i giữ tốc độ lúc đỗ. */
    const gan17 = async (doan: typeof ds7, ptsDo = 0) => {
      await act(async () => {
        useStore.getState().setIsPlaying(false);
        useStore.setState({ segments: doan as never, musicTracks: [], overlays: [] } as never);
        useStore.getState().setPreviewSource(mainId);
      });
      const r = createRoot(host);
      await act(async () => { r.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
      await act(async () => { useStore.getState().setCurrentTime(58); });
      await act(async () => { await new Promise((q) => setTimeout(q, 20)); });
      const a = active()!;
      datRs(a, 4);
      a.currentTime = 58;
      await act(async () => { banSuKien(a, 'loadedmetadata'); banSuKien(a, 'seeked'); });
      await act(async () => { useStore.getState().setCurrentTime(58.2); });
      await act(async () => { await new Promise((q) => setTimeout(q, 20)); });
      const b = standby()!;
      datRs(b, 4);
      await act(async () => { banSuKien(b, 'loadedmetadata'); });
      await ban(b, 0, ptsDo); // đỗ ở điểm vào 0; khung trình có pts `ptsDo`
      return { r, a, b, playB: () => so17.filter((q) => q.el === b).length };
    };
    /** Khung A qua điểm ra (60) ⇒ onFrame lật/từ chối; `chup` chụp trạng thái NGAY trong lượt ấy (trước effect, trước hẹn 1 s). */
    const quaDiemRa = async <T,>(a: HTMLVideoElement, chup: () => T): Promise<T> => {
      a.currentTime = 60;
      const l = cb.get(a) ?? [];
      cb.delete(a);
      let kq!: T;
      await act(async () => { const now = performance.now(); for (const f of l) f(now, { mediaTime: 60 }); kq = chup(); await new Promise((q) => setTimeout(q, 5)); });
      return kq;
    };
    const boToi = async (a: HTMLVideoElement) => { await act(async () => { useStore.getState().setIsPlaying(true); }); for (const mt of [58.5, 59.6]) await ban(a, mt); };
    const [idB17, idC17] = [ds7[1].id, ds7[2].id];
    {
      // 17e/f: điểm vào GIỮA khung — pts = điểm vào − 0,6 khung. Khung kế ở pts + 1 khung = 0,4 khung sau điểm vào.
      const PTS = -0.6 * KHUNG;
      const { r, a, b, playB } = await gan17(ds7, PTS);
      await boToi(a);
      const bo = so17.filter((q) => q.el === b).at(-1);
      check('17e · điểm vào giữa khung (pts −0,6 khung): bò 1,5 s KHÔNG tới khung kế (vế ¾ khung của trần)',
        playB() === 1 && !!bo && bo.rate * 1.5 < PTS + KHUNG - 1e-9,
        `bò ${playB()} · tới ${(((bo?.rate ?? 0) * 1.5) * 1000).toFixed(2)} ms, khung kế ở ${((PTS + KHUNG) * 1000).toFixed(2)} ms`);
      b.currentTime = PTS + KHUNG + 1e-3; // thẻ ẩn đã bò SANG khung kế (điểm vào + 1 đã trình)
      await ban(a, 60 - KHUNG); // khung hợp lệ cuối ⇒ hẹn
      const kq = await quaDiemRa(a, () => ({ lat: active() === b, paused: b.paused, rate: b.playbackRate }));
      check('17f · chỗ đỗ đã bò QUA khung điểm vào ⇒ TỪ CHỐI lật (lechDiem), và cùng lượt ấy thẻ ẩn thôi bò: dừng, tốc độ clip',
        !kq.lat && kq.paused && kq.rate === 1, JSON.stringify(kq));
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { r.unmount(); });
    }
    {
      // 17g: dự án có clip GIỮ KHUNG (ở C — xa mối nối A→B) ⇒ không bò, kể cả ở mối nối không giữ.
      const { r, a, playB } = await gan17(ds7.map((x) => (x.id === idC17 ? { ...x, giuKhung: { cuoi: 1 } } : x)));
      await boToi(a);
      check('17g · dự án có clip giữ khung ⇒ KHÔNG play() nào lên khe rỗi trước lật', playB() === 0, `${playB()} lần`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { r.unmount(); });
    }
    {
      // 17h: B không khai fps ⇒ không bò (khung dự phòng 1/30 có thể dài hơn khung thật); cú lật vẫn đi đường cũ.
      await datFps(URL_B, undefined);
      const { r, a, b, playB } = await gan17(ds7);
      await boToi(a);
      check('17h · nguồn kế chưa probe fps ⇒ KHÔNG bò (không play() nào lên khe rỗi trước lật)', playB() === 0, `${playB()} lần`);
      await ban(a, 60 - KHUNG);
      const lat = await quaDiemRa(a, () => active() === b);
      check('17h · … vẫn LẬT đúng mốc bằng đường cũ (play() sau lật)', lat, `active=B:${active() === b}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { r.unmount(); });
      await datFps(URL_B, 30);
    }
    {
      // 17i: đỗ B ở 1× rồi người dựng đặt B 2× (đang dừng) ⇒ mọi lần ghi tốc độ sau đó là 2×, không bao giờ trả 1× cũ —
      // cả khi dừng giữa lúc bò (`huyBo`) lẫn lúc lật.
      const { r, a, b } = await gan17(ds7);
      await act(async () => {
        useStore.setState({ segments: useStore.getState().segments.map((x) => (x.id === idB17 ? { ...x, tocDo: { rate: 2, giuCaoDo: true } } : x)) } as never);
      });
      await act(async () => { await new Promise((q) => setTimeout(q, 20)); });
      const ghi: number[] = [];
      let tocDo = b.playbackRate;
      Object.defineProperty(b, 'playbackRate', { configurable: true, get: () => tocDo, set: (v: number) => { ghi.push(v); tocDo = v; } });
      await boToi(a);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { await new Promise((q) => setTimeout(q, 20)); });
      check('17i · đổi B sang 2× sau khi đỗ, dừng giữa lúc bò ⇒ thẻ đỗ về 2× (không trả 1× lúc đỗ)', b.paused && b.playbackRate === 2 && !ghi.includes(1),
        `rate ${b.playbackRate} ghi ${JSON.stringify(ghi)}`);
      ghi.length = 0;
      await boToi(a);
      await ban(a, 60 - KHUNG);
      const lat = await quaDiemRa(a, () => active() === b);
      check('17i · … bò lại rồi LẬT ⇒ cú lật ghi thẳng 2× (không ghi 1× cũ lên thẻ đang chạy)', lat && b.playbackRate === 2 && !ghi.includes(1),
        `lật ${lat} rate ${b.playbackRate} ghi ${JSON.stringify(ghi)}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { r.unmount(); });
    }

    /* ── 18 · XÁC NHẬN CHỖ ĐỖ (sau 3.5, làn FP — N72 «chỗ đỗ kẹt»). Vòng đời WebKit: thẻ DỪNG báo rVFC MỘT lần sau seek,
       khung chọn theo giờ cache GPU mà seek không xoá ⇒ khung cũ / không gì, rồi im. Hợp đồng: cú seek đỗ tới engine
       (`seeking`) ⇒ khe rỗi bấm phát VI MÔ (ẩn, câm, ≤ ¼ trần bò trên lưới khung danh định, cao độ theo thuật toán của tốc
       độ đích); khung điểm vào nhận theo DANH TÍNH dù `seeking` còn bật ⇒ dừng ngay, tốc độ clip, không seek lại; khung cũ
       không nhận, hết 300 ms ⇒ chỉ dừng (không seek lại, không vòng) và cú lật từ chối như cũ; fps chưa probe ⇒ không bấm.
       jsdom không bắn `seeking` khi gán `currentTime` ⇒ bàn bắn tay, đúng lúc engine nhận cú seek. */
    const gan18 = async (doan: typeof ds7) => {
      await act(async () => {
        useStore.getState().setIsPlaying(false);
        useStore.setState({ segments: doan as never, musicTracks: [], overlays: [] } as never);
        useStore.getState().setPreviewSource(mainId);
      });
      const r = createRoot(host);
      await act(async () => { r.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
      await act(async () => { useStore.getState().setCurrentTime(58); });
      await act(async () => { await new Promise((q) => setTimeout(q, 20)); });
      const a = active()!;
      datRs(a, 4);
      a.currentTime = 58;
      await act(async () => { banSuKien(a, 'loadedmetadata'); banSuKien(a, 'seeked'); });
      await act(async () => { useStore.getState().setCurrentTime(58.2); });
      await act(async () => { await new Promise((q) => setTimeout(q, 20)); });
      const b = standby()!;
      datRs(b, 4);
      await act(async () => { banSuKien(b, 'loadedmetadata'); }); // `doKheRoi`: seek đỗ tới 0 + hẹn bấm phát khi `seeking`
      let dangSeek = false;
      Object.defineProperty(b, 'seeking', { configurable: true, get: () => dangSeek });
      const ganB = theoDoiGan(b); // từ đây mọi cú gán `currentTime` lên B là cú seek của app
      const p0 = so17.filter((q) => q.el === b).length;
      const seekToiEngine = async () => { dangSeek = true; await act(async () => { banSuKien(b, 'seeking'); }); };
      /** rVFC của B báo khung `mt` — KHÔNG dời đồng hồ thẻ (khác `ban`): đây là khung WebKit báo, không phải cú seek. */
      const baoKhung = async (mt: number) => {
        const l = cb.get(b) ?? []; cb.delete(b);
        await act(async () => { for (const f of l) f(performance.now(), { mediaTime: mt }); await new Promise((q) => setTimeout(q, 5)); });
      };
      return { r, a, b, ganB, seekToiEngine, baoKhung, xongSeek: () => { dangSeek = false; }, bam: () => so17.filter((q) => q.el === b).slice(p0) };
    };
    const TRAN_VI_MO = Math.min(KHUNG / 2, KHUNG * 0.75) / 4; // điểm vào 0 trùng ranh khung: tranBo = nửa khung, ¼ của nó
    {
      const { r, a, b, ganB, seekToiEngine, baoKhung, xongSeek, bam } = await gan18(ds7);
      await seekToiEngine();
      const k = bam();
      check('18a · cú seek đỗ tới engine (`seeking`) ⇒ khe rỗi bấm phát MỘT lần, còn ẩn + câm, tốc độ vi mô (300 ms ≤ ¼ trần bò)',
        k.length === 1 && k[0].role === 'standby' && k[0].muted === true && k[0].rate > 0 && k[0].rate * 0.3 <= TRAN_VI_MO + 1e-9 && !b.paused,
        JSON.stringify(k.map((q) => [q.role, q.muted, q.rate])));
      check('18a · … cao độ cho ĐÚNG thuật toán của tốc độ đích 1× (preservesPitch = false ⇒ Varispeed như 1×)',
        (b as unknown as { preservesPitch?: boolean }).preservesPitch === false, String((b as unknown as { preservesPitch?: boolean }).preservesPitch));
      await baoKhung(0); // khung điểm vào (pts 0) tới khi `seeking` CÒN bật — lần báo duy nhất của WebKit
      check('18b · khung điểm vào tới lúc `seeking` còn bật ⇒ nhận theo DANH TÍNH: thẻ dừng, tốc độ clip 1×, không seek lại',
        b.paused && b.playbackRate === 1 && ganB.length === 0, `paused ${b.paused} rate ${b.playbackRate} gán ${JSON.stringify(ganB)}`);
      xongSeek();
      await boToi(a);
      check('18b · … chỗ đỗ đã xác nhận ⇒ BÒ trước mốc được (cao độ vẫn theo thuật toán 1×)', bam().length === 2 && !b.paused &&
        (b as unknown as { preservesPitch?: boolean }).preservesPitch === false, `bấm ${bam().length} paused ${b.paused}`);
      await ban(a, 60 - KHUNG);
      const lat = await quaDiemRa(a, () => active() === b);
      check('18b · … và LẬT đúng mốc (không đường lui, không seek)', lat && ganB.length === 0, `lật ${lat} gán ${JSON.stringify(ganB)}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { r.unmount(); });
    }
    {
      const { r, a, b, ganB, seekToiEngine, baoKhung, xongSeek } = await gan18(ds7);
      await seekToiEngine();
      xongSeek();
      await baoKhung(4); // khung CŨ còn trong hàng đợi (khung ngay sau điểm ra của vai trước)
      check('18c · rVFC mang khung CŨ ⇒ không nhận; thẻ còn bấm phát vi mô', !b.paused, `paused ${b.paused}`);
      await act(async () => { await new Promise((q) => setTimeout(q, 360)); });
      check('18c · hết 300 ms chưa xác nhận ⇒ dừng tại chỗ, tốc độ clip, KHÔNG seek lại (không vòng)', b.paused && b.playbackRate === 1 && ganB.length === 0,
        `paused ${b.paused} rate ${b.playbackRate} gán ${JSON.stringify(ganB)}`);
      await boToi(a);
      await ban(a, 60 - KHUNG);
      const lat = await quaDiemRa(a, () => active() === b);
      check('18c · … chỗ đỗ chưa xác nhận ⇒ cú lật TỪ CHỐI (không lật sang một thẻ chưa trình khung điểm vào)', !lat, `lật ${lat}`);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      await act(async () => { r.unmount(); });
    }
    {
      await datFps(URL_B, undefined);
      const { r, seekToiEngine, bam } = await gan18(ds7);
      await seekToiEngine();
      check('18d · nguồn kế chưa probe fps ⇒ KHÔNG bấm phát (không có lưới khung để giới hạn đồng hồ)', bam().length === 0, `${bam().length} lần`);
      await act(async () => { r.unmount(); });
      await datFps(URL_B, 30);
    }
    for (const [giu, mong] of [[true, true], [false, false]] as const) {
      const { r, b, seekToiEngine } = await gan18(ds7.map((x) => (x.id === ds7[1].id ? { ...x, tocDo: { rate: 2, giuCaoDo: giu } } : x)));
      await seekToiEngine();
      check(`18e · đích 2× ${giu ? 'giữ' : 'không giữ'} cao độ ⇒ bấm phát với preservesPitch = ${mong} (${mong ? 'Spectral' : 'Varispeed'} như ở 2×)`,
        (b as unknown as { preservesPitch?: boolean }).preservesPitch === mong, String((b as unknown as { preservesPitch?: boolean }).preservesPitch));
      await act(async () => { r.unmount(); });
    }
    proto.play = playGoc;
    proto.pause = pauseGoc;
    if (pausedGoc) Object.defineProperty(proto, 'paused', pausedGoc); else delete (proto as any).paused;
  }

  console.log('');
  if (failures.length > 0) {
    console.error(`✗ ĐỎ: ${failures.length} phép thử hỏng\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ XANH: preview nạp sẵn nguồn kế và hoán đổi khe không tải lại.');
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
