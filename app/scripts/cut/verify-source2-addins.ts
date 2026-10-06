/**
 * GATE VÙNG NGUỒN 2 (Mũi B, 21/08) — tái hiện lời Đại ca «phần text hay overlay ở khu vực
 * source 2 bị ẩn, không cut hay chỉnh gì được», bằng store thật + jsdom.
 *
 * HAI NỬA CỦA BỆNH:
 *
 *   · NỬA «KHÔNG CHỈNH GÌ ĐƯỢC» — GỐC BỆNH THẬT, chứng minh ĐỎ ở phần B: `SegmentCard` kẹp mọi
 *     phép trim (tay nắm + ô in/out) theo `videoDuration` — GƯƠNG của nguồn đang PREVIEW — thay
 *     vì độ dài nguồn CỦA CHÍNH CLIP. Clip cắt từ đoạn sau của nguồn B có `startTime` vượt độ
 *     dài nguồn A ⇒ vừa chạm tay nắm là bị từ chối thẳng («Not in this video» — còn chỉ tên sai
 *     file), ô out-point thì chối mọi giá trị quá đuôi nguồn A dù nguồn B còn dài. Store đã kẹp
 *     đúng theo nguồn từng clip (Mũi M, `sourceDurationOf`) — component là kẻ tụt hậu.
 *
 *   · NỬA «BỊ ẨN» — nghi phạm willShip/exportWindows/dragLimit được LOẠI TRỪ ở phần A: các hàm
 *     giao–nung–trần-kéo đều mù nguồn (đúng), overlay đè clip nguồn B cho coverage/owned/đủ trần
 *     kéo. Phần ẩn còn lại nằm ở phép chiếu currentTime lúc PHÁT nguồn B (sourceToTimeline quét
 *     mọi segment không phân nguồn) — đất của mũi A, xem chuaXong của mũi B.
 *
 * Chạy: npx tsx scripts/cut/verify-source2-addins.ts   (nằm trong npm run check:cut)
 */

import { moMoiTruong, keoTha, bamTrai, goInput, goPhim } from './dom-that';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

import type { ProbeResult } from '../../src/cut/core/types';
function probeOf(durationSec: number, startTimeSec = 0): ProbeResult {
  return { durationSec, startTimeSec, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] };
}

const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };
const B = { path: '/tmp/nguon-B.mov', name: 'nguon-B.mov', sizeBytes: 222 };

async function main() {
  console.log('\n═══ VÙNG NGUỒN 2: overlay phải nung/kéo được, clip phải trim được\n');

  const { win } = moMoiTruong();
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { SegmentCard } = await import('../../src/cut/components/Timeline/SegmentCard');
  const {
    exportWindowsOf,
    isInsideExportWindows,
    countOverlaysCoveringSegment,
    attachedAddInIds,
  } = await import('../../src/cut/core/addInCoverage');
  const { linkStateOf } = await import('../../src/cut/components/Timeline/linkage');
  const { dragLimitSecOf } = await import('../../src/cut/components/Timeline/dragLimit');
  // Các phép thử dưới soi CHỮ trên DOM (title/aria-label/popup) — ghim tiếng Anh cho ổn định,
  // máy Đại ca mặc định VI thì gate không được lệ thuộc máy ai chạy.
  const { setLang } = await import('../../src/lib/i18n');
  setLang('en');

  // ── Dàn cảnh THẬT: nguồn A 60 s (đang preview), nguồn B 120 s nối đuôi rồi cắt thành clip ──
  const s = useStore.getState();
  s.clearAll();
  s.setSourceRef(A);
  s.setProbe(probeOf(60));
  s.loadSourceClip(A.name, 60); // thanh nguồn A [0..60]
  const idB = useStore.getState().addSourceEntry(B)!;
  useStore.getState().loadSourceClip(B.name, 120, { append: true, sourceId: idB }); // thanh B [60..180]
  useStore.getState().updateSourceMedia(idB, { probe: probeOf(120), url: null });

  const barB = useStore.getState().segments.find((x) => x.isSource && x.sourceId === idB)!;
  useStore.getState().splitSegmentAt(barB.id, 90); // → B1 [60..90] (src 0..30), B2 [90..180]
  const B2 = useStore.getState().segments.find((x) => !x.isSource && x.timelineStart === 90)!;
  useStore.getState().splitSegmentAt(B2.id, 150); // → B2a [90..150], B2b [150..180] (src 90..120)

  const segs = () => useStore.getState().segments;
  const B1 = segs().find((x) => !x.isSource && x.timelineStart === 60)!;
  const B2b = segs().find((x) => !x.isSource && x.timelineStart === 150)!;
  check(
    'dàn cảnh: clip đuôi nguồn B có src in-point (90) VƯỢT độ dài nguồn preview (60)',
    B2b.sourceId === idB && B2b.startTime === 90 && B2b.endTime === 120,
    JSON.stringify({ sourceId: B2b.sourceId, in: B2b.startTime, out: B2b.endTime }),
  );

  // Overlay chữ phủ [65..80] — đè lên clip B1 của nguồn B, gắn vào chính nó.
  useStore.getState().addOverlay({
    id: 'ov-1', type: 'text', text: 'Chú thích nguồn 2', startTime: 65, duration: 15,
    positionX: 50, positionY: 80, fontSize: 24, color: '#ffffff', opacity: 1,
  });
  useStore.getState().attachOverlayToSegment(B1.id, 'ov-1');

  // ── A. HỢP ĐỒNG NUNG-THEO-GIAO + TRẦN KÉO: mù nguồn, không được «mờ = không ship» oan ──────
  console.log('─── A. willShip/coverage/trần kéo với clip nguồn 2');
  const windows = exportWindowsOf(segs());
  check(
    'cửa sổ xuất chứa [60,90] của clip nguồn B',
    windows.some(([a, b]) => a === 60 && b === 90),
    JSON.stringify(windows),
  );
  check('willShip tại giây 70 (trên clip nguồn B): TRUE', isInsideExportWindows(windows, 70));
  check('giây 30 chỉ có thanh nguồn A ⇒ ngoài cửa sổ xuất (mờ là ĐÚNG ở đó)', !isInsideExportWindows(windows, 30));
  check(
    'overlay ĐƯỢC ĐẾM nung vào clip nguồn B',
    countOverlaysCoveringSegment(B1, segs(), useStore.getState().overlays) === 1,
  );
  check('overlay có mặt trong tập «đã gắn»', attachedAddInIds(segs()).overlays.has('ov-1'));
  check(
    'pill overlay là OWNED (đầy alpha, không vệt mồ côi)',
    linkStateOf(segs(), B1.id, 65, 15) === 'owned',
  );
  check(
    'trần kéo add-in phủ hết vùng nguồn 2 dù preview là nguồn A (60 s)',
    dragLimitSecOf(segs(), 60) >= 180,
    `dragLimit = ${dragLimitSecOf(segs(), 60)}`,
  );

  // ── B. TRIM CLIP NGUỒN 2 TRONG KHI PREVIEW NGUỒN A — chỗ ĐỎ của bản 21/08 ──────────────────
  console.log('─── B. SegmentCard: trim clip nguồn 2 phải kẹp theo NGUỒN CỦA CLIP');
  check('gương đang là nguồn A (videoDuration 60)', useStore.getState().videoDuration === 60);

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const indexB2b = segs().findIndex((x) => x.id === B2b.id);
  await act(async () => {
    root.render(React.createElement(SegmentCard, { segment: B2b, index: indexB2b, pixelsPerSecond: 10, viewLeftPx: 0, viewWidthPx: 0 }));
  });
  const cardEl = host.querySelector('[data-seg-id]') as HTMLElement;
  const tayNam = cardEl.querySelectorAll('.cursor-ew-resize');
  check('card + hai tay nắm trim lên DOM', Boolean(cardEl) && tayNam.length === 2);

  // B.1 — kéo tay nắm PHẢI vào trong 10 s: out-point 120 → 110. Bản lỗi từ chối cả cử chỉ
  // («This clip starts at 0:01:30, but nguon-A is only 0:01:00 long») nên số không nhúc nhích.
  await act(async () => {
    keoTha(win, tayNam[1], 300, 200);
  });
  let live = segs().find((x) => x.id === B2b.id)!;
  check(
    'kéo mép phải −10 s ĂN THẬT (120 → 110)',
    Math.abs(live.endTime - 110) < 0.05,
    `endTime = ${live.endTime}${cardEl.textContent?.includes('Not in this video') ? ' (card đang chối «Not in this video»)' : ''}`,
  );
  check(
    'không nổi popup «Not in this video» cho footage CÓ THẬT trong nguồn B',
    !cardEl.textContent?.includes('Not in this video'),
  );

  // B.2 — kéo tay nắm TRÁI lùi 5 s: in-point 90 → 85 (footage có thật của nguồn B).
  await act(async () => {
    keoTha(win, tayNam[0], 300, 250);
  });
  live = segs().find((x) => x.id === B2b.id)!;
  check(
    'kéo mép trái −5 s ĂN THẬT (90 → 85)',
    Math.abs(live.startTime - 85) < 0.05,
    `startTime = ${live.startTime}`,
  );

  // B.3 — Ô IN/OUT: out 1:55 (115 s) hợp lệ với nguồn B (120 s) phải được NHẬN…
  const nutDoDai = cardEl.querySelector('[title^="Length"]') as HTMLElement;
  check('có nút mở ô in/out', Boolean(nutDoDai));
  await act(async () => {
    bamTrai(win, nutDoDai);
  });
  /* TÌM Ở `document`, KHÔNG Ở `cardEl` (đổi 28/08, mũi FC-STATE): hộp «Điểm vào / ra nguồn» nay
     đi qua portal ra `body` với `position: fixed`, vì neo `absolute top-full` trong thẻ đồng
     nghĩa với bị `div.cut-scroll` (`overflow-y: hidden`) xén — đo được 131,4 px tràn ngoài cửa
     sổ, hai nút HUỶ / ÁP DỤNG nằm TRỌN ngoài màn hình. Hộp không còn là con cháu của thẻ nữa. */
  const hopInOut = () => win.document.querySelector('[data-clip-popover]') as HTMLElement | null;
  let oOut = win.document.querySelector('input[aria-label="Source out-point"]') as HTMLInputElement;
  check('ô in/out mở', Boolean(oOut));
  await act(async () => {
    goInput(win, oOut, '0:01:55');
    goPhim(win, oOut, 'Enter');
  });
  live = segs().find((x) => x.id === B2b.id)!;
  check(
    'ô out-point nhận 0:01:55 (115 s ≤ 120 s của nguồn B)',
    Math.abs(live.endTime - 115) < 0.005,
    `endTime = ${live.endTime}`,
  );

  // B.4 — …và out 2:05 (125 s) quá đuôi nguồn B vẫn phải BỊ CHỐI — kẹp không được biến mất,
  // nó chỉ phải kẹp theo ĐÚNG file.
  await act(async () => {
    bamTrai(win, cardEl.querySelector('[title^="Length"]') as HTMLElement);
  });
  oOut = win.document.querySelector('input[aria-label="Source out-point"]') as HTMLInputElement;
  await act(async () => {
    goInput(win, oOut, '0:02:05');
    goPhim(win, oOut, 'Enter');
  });
  live = segs().find((x) => x.id === B2b.id)!;
  check(
    'out-point 125 s VẪN bị chối (quá đuôi nguồn B) — kẹp còn sống, chỉ đổi mốc',
    Math.abs(live.endTime - 115) < 0.005 && Boolean(hopInOut()?.textContent?.includes('Past the end of the source')),
    `endTime = ${live.endTime}`,
  );

  await act(async () => {
    root.unmount();
  });

  // ── C. FC-03: thêm chữ khi playhead đứng trên THANH MASTER ────────────────────────────────
  console.log('─── C. Add text trên master (chưa cắt) ⇒ gắn vào master, split thừa kế, render có chữ');
  {
    const { addInHostAt } = await import('../../src/cut/core/segmentQueries');
    const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
    const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
    const st = useStore.getState();
    st.clearAll();
    st.setSourceRef(A);
    st.setProbe(probeOf(20));
    st.loadSourceClip(A.name, 20); // chỉ thanh master [0..20]
    st.setCurrentTime(5);

    // Tái hiện bệnh cũ: exportableSegmentAt lọc master ⇒ undefined dù có video dưới playhead.
    const { exportableSegmentAt } = await import('../../src/cut/core/segmentQueries');
    check('[tái hiện] exportableSegmentAt(5) = undefined trên master (đường cũ ⇒ mồ côi + «over a gap»)', exportableSegmentAt(segs(), 5) === undefined);
    const hostAt = addInHostAt(segs(), 5);
    check('addInHostAt(5) = thanh master (kind=master)', hostAt?.kind === 'master' && hostAt.segment.isSource === true);
    check('addInHostAt ở khe trống (25) = null', addInHostAt(segs(), 25) === null);

    // Qua nút thật: + ⇒ «+ Text».
    const hostC = win.document.createElement('div');
    win.document.body.appendChild(hostC);
    const rootC = createRoot(hostC);
    await act(async () => {
      rootC.render(React.createElement(Timeline));
    });
    const nutPlus = hostC.querySelector('[aria-label="Add an overlay"]') as HTMLElement | null;
    check('có nút + (Add an overlay)', Boolean(nutPlus));
    await act(async () => {
      bamTrai(win, nutPlus!);
    });
    const nutText = Array.from(hostC.querySelectorAll('button') as NodeListOf<HTMLElement>).find((b) => b.textContent?.trim() === '+ Text');
    check('menu có «+ Text»', Boolean(nutText));
    await act(async () => {
      bamTrai(win, nutText!);
    });
    const ovId = useStore.getState().overlays[0]?.id;
    const master = segs().find((x) => x.isSource)!;
    check('overlay chữ được tạo và GẮN vào master', Boolean(ovId) && (master.overlayIds ?? []).includes(ovId), `ov=${ovId} masterOv=${JSON.stringify(master.overlayIds)}`);
    /* C-04 (rà 05/09 đêm): «+ Chữ» tạo lớp chữ RỖNG — không còn nung «Text Overlay» tiếng Anh vào
       file khi người dùng quên sửa; rỗng = «chưa xong», exporter bỏ qua (không phải lỗi). Gate GÕ
       chữ như người dùng rồi mới hỏi exporter — phép «caption trên master TỚI ĐƯỢC exporter» ở dưới
       giữ nguyên nghĩa: nó đo đường gắn/thừa kế, không đo chữ mặc định. */
    check('[C-04] «+ Chữ» tạo lớp chữ RỖNG (không nung chữ mặc định tiếng Anh)', useStore.getState().overlays[0]?.text === '');
    await act(async () => {
      useStore.getState().updateOverlay(ovId, { text: 'Text Overlay' });
    });
    const loi = hostC.textContent ?? '';
    check('toast KHÔNG nói dối «over a gap»', !loi.includes('Added over a gap'));
    check('toast nói «Placed on the master bar»', loi.includes('Placed on the master bar'), loi.slice(0, 200));

    // FC-10 qua DOM: chuột phải lên thanh master ⇒ menu «Use the whole video as one clip».
    {
      const { chuotPhai } = await import('./dom-that');
      const cardMaster = hostC.querySelector(`[data-seg-id="${master.id}"]`) as HTMLElement | null;
      check('card master lên DOM', Boolean(cardMaster));
      await act(async () => {
        chuotPhai(win, cardMaster!, { clientX: 20, clientY: 20 });
      });
      const mucDungTron = win.document.body.querySelector('[data-promote-master]') as HTMLElement | null;
      check('chuột phải master ⇒ có mục «Use the whole video as one clip»', Boolean(mucDungTron), win.document.body.textContent?.slice(-200));
      check('menu master KHÔNG có bảng màu', !win.document.body.textContent?.includes('CLIP COLOUR'));
      await act(async () => {
        bamTrai(win, mucDungTron!);
      });
      const sauDungTron = segs().find((x) => x.id === master.id)!;
      check('bấm ⇒ master thành clip nguyên (Clip 01, KEEP, overlay vẫn gắn)', !sauDungTron.isSource && sauDungTron.isRetained && sauDungTron.tag === 'Clip 01' && (sauDungTron.overlayIds ?? []).includes(ovId));
      await act(async () => {
        useStore.getState().undo(); // trả master để test split bên dưới
      });
      check('⌘Z trả lại thanh master', segs().find((x) => x.id === master.id)?.isSource === true);
    }

    // Thêm một ảnh gắn master qua store (cùng đường attach) — ảnh nung được cả trên bản node
    // (caption trong node bị chối vì «browser build», nên ảnh là bằng chứng burnsIn).
    await act(async () => {
      useStore.getState().addOverlay({
        id: 'ov-logo', type: 'image', text: 'logo.png', contentUrl: 'blob:x', sourcePath: '/tmp/logo.png',
        startTime: 3, duration: 4, positionX: 20, positionY: 20, heightPercent: 18, opacity: 1,
      });
      useStore.getState().attachOverlayToSegment(addInHostAt(segs(), 5)!.segment.id, 'ov-logo');
    });

    // Split master tại 10 ⇒ Clip 01/02 đều thừa kế overlay; resolveClipAddIns của Clip 01 có caption.
    await act(async () => {
      useStore.getState().setCurrentTime(10);
      useStore.getState().splitSegmentAtCurrentTime();
    });
    const clips = segs().filter((x) => !x.isSource);
    check('split master ⇒ 2 clip, cả hai thừa kế overlayIds', clips.length === 2 && clips.every((c) => (c.overlayIds ?? []).includes(ovId)), JSON.stringify(clips.map((c) => c.overlayIds)));
    check('attachedAddInIds ≠ ∅ sau split', attachedAddInIds(segs()).overlays.has(ovId));
    const clip1 = clips.find((c) => c.timelineStart === 0)!;
    const resolved = resolveClipAddIns(clip1, {
      overlays: useStore.getState().overlays,
      musicTracks: [],
      ...(() => { const a = attachedAddInIds(segs()); return { attachedOverlayIds: a.overlays, attachedMusicIds: a.music }; })(),
    });
    check('resolveClipAddIns(Clip 01): ảnh trên master ĐƯỢC NUNG (burnsIn, images=1)', resolved.burnsIn === true && (resolved.addIns?.images?.length ?? 0) === 1, JSON.stringify(resolved));
    check('caption trên master TỚI ĐƯỢC exporter (chỉ bị chối vì bản node không vẽ PNG, không phải vì mồ côi)', resolved.notes.some((n) => n.includes('Text Overlay') && n.includes('browser build')), JSON.stringify(resolved.notes));

    await act(async () => {
      rootC.unmount();
    });
  }

  console.log('');
  if (failures.length > 0) {
    console.error(`✗ ${failures.length} phép thử ĐỎ:\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ Vùng nguồn 2: coverage/kéo pill đúng hợp đồng, trim kẹp theo nguồn của chính clip.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
