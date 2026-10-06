/**
 * GATE MAGNET × THANH NGUỒN PHỤ (Mũi M1, 21/08) — tái hiện lời Đại ca «add 3 video; cầm khúc đầu
 * video 3 thu ngắn lại, kéo dời video ra xa một chút, sau đó không kéo nó dính lại source video
 * được dù magnet đang bật», bằng store thật + SegmentCard thật trên jsdom + chuỗi chuột thật.
 *
 * GỐC (đo trên vite + Chromium): `SegmentCard` loại `isSource` khỏi MỌI công thức bố cục —
 * `ripple = magnet && !isSource && ...`, `reorderMode = magnet && !isSource && ...`, vòng kẹp khe
 * bỏ qua hàng xóm isSource. Lý lẽ cũ «thanh nguồn đơn độc trên track» ĐÚNG khi chỉ có một nguồn
 * và SAI từ khi có nhiều nguồn (thanh nguồn phụ isSource + sourceId nối đuôi track). Hệ quả: trim
 * mép trái thanh C với magnet bật không ripple mà ĐỂ KHE (C thành Clip 01, timelineStart 38.07
 * thay vì 35), và kéo thanh nguồn phụ không reorder/dồn khít được.
 *
 * HÀNH VI ĐÍCH: thanh nguồn phụ là công dân hạng nhất của track như clip. «Đơn độc» đo bằng SỐ
 * segment không-isGroup trên track (`laneCensus.ts`), không bằng cờ isSource.
 *
 * Chạy: npx tsx scripts/cut/verify-source-bar-magnet.ts   (nằm trong npm run check:cut)
 *
 * Khối cuối: TRIM CLIP ĐỔI TỐC ĐỘ. Cú trim từng đổi giây thước ↔ giây nguồn một-đổi-một
 * («a clip is never time-stretched»), sai từ FC-1: clip 2× kéo mép phải ra 1 s thì chồng lên clip kề
 * sau, clip 0,5× vào 1 s chỉ bớt 0,5 s thước. Mỗi cú kéo có đối chứng 1× chạy cùng kịch bản.
 */

import { moMoiTruong, keoTha } from './dom-that';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};
const gan = (a: number, b: number, eps = 0.05) => Math.abs(a - b) < eps;
/** Cử chỉ kéo đăng ký qua requestAnimationFrame — chờ khung ấy NGAY TRONG act để React không cằn nhằn. */
const choKhung = () => new Promise<void>((r) => setTimeout(r, 40));

import type { ProbeResult } from '../../src/cut/core/types';
function probeOf(durationSec: number): ProbeResult {
  return { durationSec, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] };
}

const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };
const B = { path: '/tmp/nguon-B.mp4', name: 'nguon-B.mp4', sizeBytes: 222 };
const C = { path: '/tmp/nguon-C.mp4', name: 'nguon-C.mp4', sizeBytes: 333 };

/** 10 px = 1 s — mọi quãng kéo dưới đây đọc thẳng ra giây bằng cách chia 10. */
const PPS = 10;

async function main() {
  console.log('\n═══ MAGNET × THANH NGUỒN PHỤ: ripple / reorder / snap như clip\n');

  const { win } = moMoiTruong();
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { SegmentCard } = await import('../../src/cut/components/Timeline/SegmentCard');
  const { setLang } = await import('../../src/lib/i18n');
  setLang('en');

  const segs = () => useStore.getState().segments;
  const byId = (id: string) => segs().find((x) => x.id === id)!;
  // Mọi ghi store trong lúc card đang gắn đều bọc act — card subscribe store, ghi ngoài act là
  // React cằn nhằn «not wrapped in act» cả trăm dòng và che mất dòng ĐỎ thật.
  const datMagnet = (bat: boolean) =>
    act(() => {
      if (useStore.getState().mainTrackMagnet !== bat) useStore.getState().toggleMainTrackMagnet();
    });

  /** Dàn cảnh đúng lời Đại ca: A[0,20) B[20,35) C[35,45), toàn thanh isSource, magnet bật. */
  const danCanh = async () => {
    await act(() => useStore.getState().clearAll());
    await datMagnet(true);
    let idB = '';
    let idC = '';
    await act(() => {
      const s = useStore.getState();
      s.setSourceRef(A);
      s.setProbe(probeOf(20));
      s.loadSourceClip(A.name, 20);
      idB = useStore.getState().addSourceEntry(B)!;
      useStore.getState().loadSourceClip(B.name, 15, { append: true, sourceId: idB });
      useStore.getState().updateSourceMedia(idB, { probe: probeOf(15), url: null });
      idC = useStore.getState().addSourceEntry(C)!;
      useStore.getState().loadSourceClip(C.name, 10, { append: true, sourceId: idC });
      useStore.getState().updateSourceMedia(idC, { probe: probeOf(10), url: null });
    });
    const barA = segs().find((x) => x.isSource && !x.sourceId)!;
    const barB = segs().find((x) => x.isSource && x.sourceId === idB)!;
    const barC = segs().find((x) => x.isSource && x.sourceId === idC)!;
    return { barA, barB, barC };
  };

  /** Gắn MỘT SegmentCard thật lên DOM; trả về card + hai tay nắm. */
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const moCard = async (id: string) => {
    const seg = byId(id);
    const index = segs().findIndex((x) => x.id === id);
    await act(async () => {
      root.render(React.createElement(SegmentCard, { segment: seg, index, pixelsPerSecond: PPS, viewLeftPx: 0, viewWidthPx: 0 }));
    });
    const card = host.querySelector('[data-seg-id]') as HTMLElement;
    const tay = card.querySelectorAll('.cursor-ew-resize');
    return { card, tayTrai: tay[0], tayPhai: tay[1] };
  };
  /** Chuỗi chuột thật + chờ khung rAF mà cử chỉ đã đăng ký, tất cả trong act. */
  const keo = (el: Element, tu: number, den: number) =>
    act(async () => {
      keoTha(win, el, tu, den);
      await choKhung();
    });

  // ── 1. KỊCH BẢN ĐẠI CA: magnet BẬT, trim mép trái thanh C ⇒ RIPPLE, KHÔNG KHE ─────────────
  console.log('─── 1. Magnet bật + trim đầu thanh nguồn phụ ⇒ không khe');
  let { barB, barC } = await danCanh();
  check(
    'dàn cảnh: A[0,20) B[20,35) C[35,45) toàn isSource',
    segs().length === 3 &&
      segs().every((x) => x.isSource) &&
      barB.timelineStart === 20 &&
      barC.timelineStart === 35,
    JSON.stringify(segs().map((x) => [x.tag, x.timelineStart, x.isSource])),
  );
  let ui = await moCard(barC.id);
  check('thanh C có hai tay nắm trim', Boolean(ui.tayTrai) && Boolean(ui.tayPhai));
  await keo(ui.tayTrai, 350, 380); // +3 s trượt vào trong (3.07 của Đại ca làm tròn)
  let c = byId(barC.id);
  check(
    'C đã thành clip (in-point 3 s)',
    !c.isSource && gan(c.startTime, 3),
    `startTime=${c.startTime} isSource=${c.isSource}`,
  );
  check(
    'KHÔNG KHE: timelineStart của C == đuôi thanh B (35), không phải 38',
    gan(c.timelineStart, 35),
    `timelineStart=${c.timelineStart}`,
  );

  // ── 2. Magnet TẮT kéo C ra xa ⇒ CÓ khe; bật magnet ⇒ dồn dính lại mép B ────────────────────
  console.log('─── 2. Magnet tắt kéo ra xa có khe; bật magnet kéo lại dính mép B');
  await datMagnet(false);
  ui = await moCard(barC.id);
  await keo(ui.card, 400, 450); // +5 s
  c = byId(barC.id);
  check('magnet tắt: C dời ra 40, khe 5 s sau B', gan(c.timelineStart, 40), `timelineStart=${c.timelineStart}`);
  await datMagnet(true);
  c = byId(barC.id);
  check('bật magnet: track dồn khít, C về 35', gan(c.timelineStart, 35), `timelineStart=${c.timelineStart}`);
  // Kéo C lùi 2 s với magnet bật: reorder không đổi chỗ ⇒ thả là dính, không trôi lơ lửng.
  ui = await moCard(barC.id);
  await keo(ui.card, 400, 380);
  c = byId(barC.id);
  check('magnet bật kéo nhẹ: thả vẫn dính mép B (35)', gan(c.timelineStart, 35), `timelineStart=${c.timelineStart}`);

  // ── 3. Magnet TẮT, kéo C lại gần mép B ⇒ SNAP vào mép thanh nguồn phụ như clip ─────────────
  console.log('─── 3. Magnet tắt: snap vào mép thanh nguồn phụ');
  await datMagnet(false);
  ui = await moCard(barC.id);
  await keo(ui.card, 400, 450); // ra 40
  ui = await moCard(barC.id);
  await keo(ui.card, 400, 355); // về 35.5 — cách mép B 0.5 s < ngưỡng 0.8 s (8px / 10pps)
  c = byId(barC.id);
  check(
    'C hít vào đúng mép B (35) dù thả cách 0.5 s',
    gan(c.timelineStart, 35, 1e-6),
    `timelineStart=${c.timelineStart}`,
  );

  // ── 4. Magnet BẬT, kéo THANH NGUỒN PHỤ B (vẫn isSource) qua A ⇒ REORDER, dồn khít ──────────
  console.log('─── 4. Magnet bật: kéo thanh nguồn phụ isSource ⇒ reorder như clip');
  let barA: ReturnType<typeof byId>;
  ({ barA, barB, barC } = await danCanh());
  ui = await moCard(barB.id);
  check('B vẫn là thanh isSource', byId(barB.id).isSource === true);
  await keo(ui.card, 300, 100); // −20 s: tâm B (27.5 → 7.5) vượt tâm A (10) ⇒ B đứng trước A
  check('B reorder lên đầu (timelineStart 0)', gan(byId(barB.id).timelineStart, 0), `B=${byId(barB.id).timelineStart}`);
  check('A dồn sát sau B (15)', gan(byId(barA.id).timelineStart, 15), `A=${byId(barA.id).timelineStart}`);
  check('C vẫn sát đuôi (35)', gan(byId(barC.id).timelineStart, 35), `C=${byId(barC.id).timelineStart}`);
  check('B vẫn isSource sau khi kéo (kéo là bố cục, không cắt)', byId(barB.id).isSource === true);

  // ── 5. Magnet TẮT, kẹp khe: clip không được đè lên thanh nguồn phụ bên cạnh ────────────────
  console.log('─── 5. Magnet tắt: thanh nguồn phụ là hàng xóm chắn khe');
  ({ barB, barC } = await danCanh());
  await datMagnet(false);
  ui = await moCard(barC.id);
  await keo(ui.card, 400, 300); // −10 s thẳng vào lòng B ⇒ phải bị kẹp ở 35
  check(
    'kéo C đè lên B bị kẹp tại mép B (35)',
    gan(byId(barC.id).timelineStart, 35, 1e-6),
    `C=${byId(barC.id).timelineStart}`,
  );

  // ── 6. ĐỐI CHỨNG: một nguồn đơn độc, trim đầu thanh chính ⇒ hành vi cũ (mép theo chuột) ───
  console.log('─── 6. Đối chứng: nguồn đơn độc giữ hành vi cũ');
  await act(() => useStore.getState().clearAll());
  await datMagnet(true);
  await act(() => {
    const s = useStore.getState();
    s.setSourceRef(A);
    s.setProbe(probeOf(20));
    s.loadSourceClip(A.name, 20);
  });
  const bar = segs()[0];
  ui = await moCard(bar.id);
  await keo(ui.tayTrai, 0, 30); // +3 s
  const one = byId(bar.id);
  check(
    'đơn độc: in-point 3, mép vẽ theo chuột (timelineStart 3)',
    gan(one.startTime, 3) && gan(one.timelineStart, 3),
    JSON.stringify({ start: one.startTime, tl: one.timelineStart }),
  );

  // ══════════════════════════════════════════════════════════════════════════════════════════
  // 7. TRIM PHẢI GIỮ ĐƯỢC KẾT QUẢ — lỗi ① Đại ca báo 04/09 chiều
  // ══════════════════════════════════════════════════════════════════════════════════════════
  /*
   * LỜI ĐẠI CA (nguyên văn): «Tôi add vào 2 source, để chuột ở giữa 2 đoạn video để kéo chỉnh hay
   * thu gọn lại đoạn video 1 cho ngắn lại, thì sau khi thu xong nó TỰ ĐỘNG BUNG RA LẠI».
   *
   * «Giữa 2 đoạn video» là chỗ nguy hiểm nhất của track dồn khít: mép PHẢI của clip 1 và mép TRÁI
   * của clip 2 là CÙNG MỘT CON SỐ. `collectSnapEdges` loại clip đang thao tác ra theo `id`, nhưng
   * con số ấy vẫn còn nguyên trong danh sách vì nó cũng là mép của HÀNG XÓM — nên nam châm hút
   * mép đang kéo NGƯỢC VỀ đúng chỗ nó vừa rời đi, với mọi cú tỉa nhỏ hơn ngưỡng 8 px.
   *
   * ĐỎ TRÊN MÃ CŨ (đo trước khi sửa, chính chuỗi chuột dưới đây, 10 px/s):
   *     kéo tay phải A vào 6 px  ⇒ A.endTime = 20   (mong 19,4) — nam châm kéo ngược
   *     và A vẫn bị thăng cấp thành «Clip 01» + một bậc UNDO rỗng bị đẩy vào ngăn xếp.
   * Cú kéo 20 px (2 s, vượt ngưỡng) thì cũ đã xanh — nên phép nhỏ mới là cái lưới thật.
   *
   * NỬA CÒN LẠI của lời Đại ca («và nhảy thanh timeline tùm lum chỗ») không nằm ở cử chỉ mà ở
   * luật tự-vừa-khung; nó được canh ở `check:cut:vuakhung` mục 6-bis và `check:cut:daorec` mục F.
   */
  console.log('─── 7. Trim giữ được kết quả (không đàn hồi về cũ)');
  /** Dàn cảnh hai nguồn: A[0,20) B[20,35). Mép chung nằm đúng ở giây 20. */
  const haiNguon = async (magnet: boolean) => {
    await act(() => useStore.getState().clearAll());
    await datMagnet(magnet);
    await act(() => {
      const s = useStore.getState();
      s.setSourceRef(A);
      s.setProbe(probeOf(20));
      s.loadSourceClip(A.name, 20);
      const id = useStore.getState().addSourceEntry(B)!;
      useStore.getState().loadSourceClip(B.name, 15, { append: true, sourceId: id });
      useStore.getState().updateSourceMedia(id, { probe: probeOf(15), url: null });
    });
    const segments = segs();
    return { a: segments[0], b: segments[1] };
  };

  for (const magnet of [true, false]) {
    const nhan = magnet ? 'magnet BẬT' : 'magnet TẮT';
    // (a) Tỉa 2 s — quá ngưỡng nam châm, phải giữ nguyên.
    let { a, b } = await haiNguon(magnet);
    ui = await moCard(a.id);
    await keo(ui.tayPhai, 200, 180); // −20 px = −2 s
    check(
      `${nhan} · tỉa mép phải 2 s ⇒ endTime GIỮ 18, không bung về 20`,
      gan(byId(a.id).endTime, 18),
      `endTime=${byId(a.id).endTime}`,
    );
    check(
      `${nhan} · clip 2 ${magnet ? 'ripple theo (18)' : 'KHÔNG bị dời oan (20)'}`,
      gan(byId(b.id).timelineStart, magnet ? 18 : 20),
      `B=${byId(b.id).timelineStart}`,
    );

    // (b) Tỉa 0,6 s — DƯỚI ngưỡng nam châm 0,8 s (8 px / 10 pps). Đây là phép ĐỎ trên mã cũ.
    ({ a, b } = await haiNguon(magnet));
    ui = await moCard(a.id);
    await keo(ui.tayPhai, 200, 194); // −6 px = −0,6 s
    check(
      `${nhan} · tỉa 0,6 s (dưới ngưỡng nam châm) ⇒ endTime 19,4 — nam châm KHÔNG kéo ngược`,
      gan(byId(a.id).endTime, 19.4),
      `endTime=${byId(a.id).endTime} — mép của chính mình vẫn nằm trong danh sách mốc`,
    );
  }

  /* ĐỐI CHỨNG: nam châm vẫn phải HÚT VÀO HÀNG XÓM. Phép trừ ở trên chỉ được lấy đi hai mép của
     CHÍNH clip đang trim, không được làm cùn cả cái nam châm. Magnet tắt (mép vẽ không ripple):
     tỉa A về [0,15) trước, rồi kéo mép phải ra tới 19,6 s — cách mép B (20) 0,4 s < ngưỡng 0,8 s
     ⇒ phải hít đúng vào 20. */
  {
    const { a } = await haiNguon(false);
    ui = await moCard(a.id);
    await keo(ui.tayPhai, 200, 150); // A về [0,15)
    check('đối chứng · dựng xong A = [0,15)', gan(byId(a.id).endTime, 15), `endTime=${byId(a.id).endTime}`);
    ui = await moCard(a.id);
    await keo(ui.tayPhai, 150, 196); // ra 19,6 s — cách mép B 0,4 s
    check(
      'đối chứng · nam châm VẪN hút mép trim vào mép clip bên cạnh (19,6 → 20)',
      gan(byId(a.id).endTime, 20, 1e-6),
      `endTime=${byId(a.id).endTime} — trừ mép của mình không được làm cùn cả nam châm`,
    );
  }

  /* ── 8. TRIM CLIP ĐỔI TỐC ĐỘ — thước ↔ nguồn đi qua `rate` ───────────────────────────────────
     A nguồn [10,20] ở thước [0, 10/rate), B kề sát sau. Mỗi cú kéo ±10 px = ±1 s THƯỚC. Clip 1× là
     đối chứng: cùng cú kéo, cùng số mong đợi của công thức (nguồn đổi = thước đổi × rate). */
  console.log('─── 8. Trim clip đổi tốc độ: nguồn đổi = thước đổi × rate, không chồng clip kề');
  {
    const probe60 = probeOf(60);
    const hai = async (rate: number, magnet: boolean) => {
      await act(() => useStore.getState().clearAll());
      await datMagnet(magnet);
      const daiA = 10 / rate;
      await act(() =>
        useStore.setState({
          sources: [{ id: 'S', ref: A, probe: probe60, url: null }] as never,
          probe: probe60 as never,
          videoDuration: 60,
          segments: [
            { id: 'tA', tag: 'tA', startTime: 10, endTime: 20, timelineStart: 0, isRetained: true, overlayIds: [], musicIds: [], sourceId: 'S', ...(rate === 1 ? {} : { tocDo: { rate, giuCaoDo: true } }) },
            { id: 'tB', tag: 'tB', startTime: 30, endTime: 40, timelineStart: daiA, isRetained: true, overlayIds: [], musicIds: [], sourceId: 'S' },
          ] as never,
        }),
      );
      return { ui: await moCard('tA'), px: daiA * PPS };
    };
    const tA = () => byId('tA');
    const tB = () => byId('tB');
    const { segmentDuration } = await import('../../src/cut/core/segmentQueries');
    const moTa = () => `A nguồn [${tA().startTime}, ${tA().endTime}] thước [${tA().timelineStart}, ${(tA().timelineStart + segmentDuration(tA())).toFixed(3)}) · B ${tB().timelineStart}`;
    for (const rate of [1, 2, 0.5]) {
      const nhan = rate === 1 ? '1× (đối chứng)' : `${rate}×`;
      let h = await hai(rate, false);
      await keo(h.ui.tayPhai, h.px, h.px - 10);
      check(`${nhan} · mép PHẢI vào 1 s thước ⇒ nguồn end ${20 - rate}`, gan(tA().endTime, 20 - rate, 1e-6), moTa());
      h = await hai(rate, false);
      await keo(h.ui.tayPhai, h.px, h.px + 10);
      check(`${nhan} · mép PHẢI ra 1 s, B kề sát (magnet tắt) ⇒ bị chặn, KHÔNG chồng lên B`,
        gan(tA().endTime, 20, 1e-6) && tA().timelineStart + segmentDuration(tA()) <= tB().timelineStart + 1e-6, moTa());
      h = await hai(rate, false);
      await keo(h.ui.tayTrai, 0, 10);
      check(`${nhan} · mép TRÁI vào 1 s thước (magnet tắt) ⇒ nguồn start ${10 + rate}, thước bắt đầu 1, đuôi đứng yên ${10 / rate}`,
        gan(tA().startTime, 10 + rate, 1e-6) && gan(tA().timelineStart, 1, 1e-6) && gan(tA().timelineStart + segmentDuration(tA()), 10 / rate, 1e-6), moTa());
      h = await hai(rate, true);
      await keo(h.ui.tayPhai, h.px, h.px - 10);
      check(`${nhan} · magnet BẬT, mép PHẢI vào 1 s ⇒ nguồn end ${20 - rate}, B dồn về ${10 / rate - 1}`,
        gan(tA().endTime, 20 - rate, 1e-6) && gan(tB().timelineStart, 10 / rate - 1, 1e-6), moTa());
    }
  }

  /* ── 9. RIPPLE DÀI HƠN CLIP KẾ GIỮ THỨ TỰ (rà soát vòng 1, 26/09) ────────────────────────────
     A [0,10) · B 2 s · C 2 s, magnet BẬT. Kéo A dài thêm 4 s (> bề dài B): commit cũ chỉ dời RIÊNG B đúng Δ ⇒ B vượt C,
     `packTimeline` xếp lại A·C·B. Mong: cả đoàn dời, A·B·C khít. Hai mép — mép trái kéo ra là điểm vào lùi 4 s. */
  console.log('─── 9. Magnet bật: trim dài thêm hơn bề dài clip kế ⇒ thứ tự A·B·C giữ nguyên');
  {
    const probe60 = probeOf(60);
    for (const [mep, tu, den] of [['PHẢI', 100, 140], ['TRÁI', 0, -40]] as const) {
      await act(() => useStore.getState().clearAll());
      await datMagnet(true);
      await act(() =>
        useStore.setState({
          sources: [{ id: 'S', ref: A, probe: probe60, url: null }] as never,
          probe: probe60 as never,
          videoDuration: 60,
          segments: [
            { id: 'rA', tag: 'rA', startTime: 10, endTime: 20, timelineStart: 0, isRetained: true, overlayIds: [], musicIds: [], sourceId: 'S' },
            { id: 'rB', tag: 'rB', startTime: 30, endTime: 32, timelineStart: 10, isRetained: true, overlayIds: [], musicIds: [], sourceId: 'S' },
            { id: 'rC', tag: 'rC', startTime: 40, endTime: 42, timelineStart: 12, isRetained: true, overlayIds: [], musicIds: [], sourceId: 'S' },
          ] as never,
        }),
      );
      ui = await moCard('rA');
      await keo(mep === 'PHẢI' ? ui.tayPhai : ui.tayTrai, tu, den);
      const [a, b, c] = ['rA', 'rB', 'rC'].map(byId);
      check(`mép ${mep} ra 4 s ⇒ A dài 14 s ở 0, B khít ở 14, C khít ở 16, mảng A·B·C`,
        gan(a.endTime - a.startTime, 14, 1e-6) && gan(a.timelineStart, 0, 1e-6) && gan(b.timelineStart, 14, 1e-6) && gan(c.timelineStart, 16, 1e-6)
          && segs().map((x) => x.id).join() === 'rA,rB,rC',
        `A nguồn [${a.startTime}, ${a.endTime}] @${a.timelineStart} · B @${b.timelineStart} · C @${c.timelineStart} · mảng ${segs().map((x) => x.id).join()}`);
    }
  }

  await act(async () => {
    root.unmount();
  });

  console.log('');
  if (failures.length > 0) {
    console.error(`✗ ${failures.length} phép thử ĐỎ:\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ magnet × thanh nguồn phụ: trọn bộ XANH');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
