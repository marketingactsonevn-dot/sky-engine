/**
 * GATE CỠ CHỮ NUNG THEO NGUỒN (Mũi M2, 21/08) — tái hiện lời Đại ca «vị trí layer ảnh đúng;
 * nhưng tỉ lệ text với source HD khác tỉ lệ text ở source Full HD», bằng store thật → plan thật
 * → `rasterisePlanCaptions` với máy nung GIẢ chỉ ghi lại chiều cao khung nó được đưa.
 *
 * GỐC BỆNH: `runBulkExport` gọi `rasterisePlanCaptions(..., request.probe.video.height)` — chiều cao
 * NGUỒN CHÍNH — rồi hàm ấy áp MỘT con số cho mọi item/piece. Clip nguồn B 720p nhận scale
 * 1080/720 = 1,5 ⇒ chữ to gấp rưỡi preview (preview vẽ fontSize × rect.height/720 theo khung của
 * CHÍNH clip đang xem). Ảnh không bệnh vì `overlayScaleFilter` đã đọc `CutTask.probe` per-task.
 *
 * HÀNH VI ĐÍCH: mỗi item/piece nung theo `probe.video.height` của NGUỒN CỦA NÓ; clip nguồn chính
 * (probe bị lột để giữ fixture) và clip nguồn phụ chưa đo ⇒ rơi về nguồn chính như cũ.
 *
 * Không cần canvas: máy nung giả trả caption «đã nung» với pngPath giả, nên gate đo được cả hai
 * đường (item thường + mảnh nhóm gộp) trên node trần.
 *
 * Chạy: npx tsx scripts/cut/verify-caption-scale.ts   (nằm trong npm run check:cut)
 */

/* Cần window.__TAURI_INTERNALS__ TRƯỚC khi nạp engine: `isDesktop` được tính lúc import, và
   không phải desktop thì resolveClipAddIns ghi chú «browser build cannot write the caption image»
   thay vì mô tả caption ⇒ không có gì để nung, gate đo hụt. Dùng lại dom-that, không tự dựng. */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();
win.__TAURI_INTERNALS__ = {};

import type { ExportSourceEntry } from '../../src/cut/services/mediaExportService';
import type { RasterisedCaptions } from '../../src/cut/services/textRender';
import type { TextAddIn } from '../../src/cut/engine';
import type { ProbeResult } from '../../src/cut/core/types';
import type { OverlayItem } from '../../src/cut/types';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

/** Probe có stream video THẬT — chiều cao là thứ gate này đo. */
function probeOf(durationSec: number, width: number, height: number): ProbeResult {
  return {
    durationSec,
    startTimeSec: 0,
    sizeBytes: 1,
    formatName: 'mov,mp4',
    bitrateBps: 0,
    streams: [],
    video: { index: 0, codecType: 'video', codecName: 'h264', width, height },
  };
}

const A = { path: '/tmp/nguon-A-fhd.mp4', name: 'nguon-A-fhd.mp4', sizeBytes: 111 };
const B = { path: '/tmp/nguon-B-hd.mp4', name: 'nguon-B-hd.mp4', sizeBytes: 222 };
const FHD = probeOf(100, 1920, 1080);
const HD = probeOf(60, 1280, 720);

/** Máy nung giả: ghi (segmentId theo text, frameHeight) từng lần gọi, trả caption «đã nung». */
function fakeRasteriser(log: Array<{ text: string; frameHeight: number | null | undefined }>) {
  return async (
    items: readonly TextAddIn[],
    frameHeight?: number | null,
  ): Promise<RasterisedCaptions> => {
    for (const item of items) log.push({ text: item.text, frameHeight });
    return {
      captions: items.map((item) => ({ ...item, pngPath: `/tmp/fake-${item.text}.png` })),
      notes: [],
    };
  };
}

async function main() {
  console.log('\n═══ CỠ CHỮ NUNG: chiều cao khung theo NGUỒN CỦA TỪNG CLIP\n');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { buildExportPlan, rasterisePlanCaptions, toCutTasks } = await import(
    '../../src/cut/services/mediaExportService'
  );
  const { captionFrameHeightOf } = await import('../../src/cut/services/captionFrameHeight');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const storeSourcesAsExport = (): ExportSourceEntry[] =>
    useStore.getState().sources.map((e) => ({ id: e.id, ref: e.ref, probe: e.probe }));

  // ── 0. Hàm thuần ───────────────────────────────────────────────────────────
  console.log('─── 0. captionFrameHeightOf');
  check('probe riêng 720 thắng nguồn chính 1080', captionFrameHeightOf(HD, 1080) === 720);
  check('undefined (clip nguồn chính) ⇒ nguồn chính', captionFrameHeightOf(undefined, 1080) === 1080);
  check('null (nguồn phụ chưa đo) ⇒ nguồn chính', captionFrameHeightOf(null, 1080) === 1080);
  check(
    'probe không có stream video ⇒ nguồn chính',
    captionFrameHeightOf({ ...HD, video: undefined }, 1080) === 1080,
  );
  check('không gì cả ⇒ undefined (scale 1 như cũ)', captionFrameHeightOf(undefined, undefined) === undefined);

  // ── 1. Dàn cảnh THẬT: A FHD 100 s, B HD 60 s nối đuôi, một overlay chữ phủ cả hai ──
  console.log('\n─── 1. Lô 2 nguồn FHD + HD, overlay chữ phủ cả hai clip');
  const s = useStore.getState();
  s.clearAll();
  s.setSourceRef(A);
  s.setProbe(FHD);
  s.loadSourceClip(A.name, 100); // thanh A [0..100]
  const idB = useStore.getState().addSourceEntry(B)!;
  useStore.getState().loadSourceClip(B.name, 60, { append: true, sourceId: idB }); // thanh B [100..160]
  useStore.getState().updateSourceMedia(idB, { probe: HD, url: null });

  // Cắt mỗi thanh một nhát để có clip thật: A [0..40], A [40..100], B [100..130], B [130..160].
  const barA = useStore.getState().segments.find((x) => x.isSource && !x.sourceId)!;
  useStore.getState().splitSegmentAt(barA.id, 40);
  const barB = useStore.getState().segments.find((x) => x.isSource && x.sourceId === idB)!;
  useStore.getState().splitSegmentAt(barB.id, 130);

  const clips = () => useStore.getState().segments.filter((x) => !x.isSource);
  check('4 clip sau hai nhát cắt', clips().length === 4, `${clips().length}`);

  // Overlay chữ phủ TOÀN timeline [0..160], gắn vào clip A đầu (nung-theo-giao sẽ lan sang mọi clip nó đè).
  const overlay: OverlayItem = {
    id: 'chu-phu',
    type: 'text',
    text: 'XIN CHAO',
    startTime: 0,
    duration: 160,
    positionX: 50,
    positionY: 80,
    fontSize: 24,
    color: '#ffffff',
    opacity: 1,
  };
  useStore.getState().addOverlay(overlay);
  const firstClip = clips().find((c) => c.timelineStart === 0)!;
  useStore.getState().updateSegment(firstClip.id, { overlayIds: ['chu-phu'] });

  const plan = buildExportPlan({
    segments: useStore.getState().segments,
    settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
    sourceName: A.name,
    sourceDurationSec: 100,
    sources: storeSourcesAsExport(),
    addIns: { overlays: useStore.getState().overlays, musicTracks: [] },
  });
  check('plan 4 item, mỗi item có caption chờ nung', plan.items.length === 4 && plan.items.every((i) => i.addIns?.text?.length === 1));

  const segmentById = new Map(useStore.getState().segments.map((x) => [x.id, x]));
  const log: Array<{ text: string; frameHeight: number | null | undefined }> = [];
  // Gọi ĐÚNG như runBulkExport: chiều cao đưa xuống là của NGUỒN CHÍNH (1080).
  await rasterisePlanCaptions(plan, segmentById, 'copy', FHD.video!.height, fakeRasteriser(log));

  const heightsByItem = plan.items.map((item, idx) => ({
    segmentId: item.segmentId,
    sourceB: item.inputPath === B.path,
    frameHeight: log[idx]?.frameHeight,
  }));
  const itemsA = heightsByItem.filter((h) => !h.sourceB);
  const itemsB = heightsByItem.filter((h) => h.sourceB);
  check('2 item nguồn A, 2 item nguồn B', itemsA.length === 2 && itemsB.length === 2, JSON.stringify(heightsByItem));
  check(
    'clip FHD nung với chiều cao 1080 (scale 1080/720)',
    itemsA.every((h) => h.frameHeight === 1080),
    JSON.stringify(itemsA),
  );
  check(
    'clip HD nung với chiều cao 720 (scale 720/720 = 1) — KHÔNG phải 1080 của nguồn chính',
    itemsB.every((h) => h.frameHeight === 720),
    JSON.stringify(itemsB),
  );
  check(
    'caption đã nung giữ positionX/Y % khung (overlay W/H của CHÍNH clip, không đổi theo nguồn)',
    plan.items.every((i) => i.addIns?.text?.[0].positionX === 50 && i.addIns?.text?.[0].positionY === 80),
  );
  // Ảnh heightPercent per-clip: task B mang probe B để overlayScaleFilter tính theo 720.
  const tasks = toCutTasks(plan);
  check(
    'CutTask nguồn B mang probe 720 (ảnh overlay scale theo khung thật của clip)',
    tasks.filter((t) => t.inputPath === B.path).every((t) => t.probe?.video?.height === 720),
  );
  check(
    'CutTask nguồn A KHÔNG mang khoá probe (fixture argv bất biến)',
    tasks.filter((t) => !('inputPath' in t)).every((t) => !('probe' in t)),
  );

  // ── 2. Nhóm gộp: mảnh A + mảnh B trong cùng item — mỗi mảnh nung theo nguồn của mảnh ──
  console.log('\n─── 2. Nhóm gộp xuyên nguồn: từng mảnh theo nguồn của mảnh');
  const A2 = clips().find((c) => !c.sourceId && c.timelineStart === 40)!;
  const B1 = clips().find((c) => c.sourceId === idB && c.timelineStart === 100)!;
  useStore.getState().setSelectedSegmentId(A2.id);
  useStore.getState().toggleSegmentInSelection(B1.id);
  const merged = useStore.getState().mergeSelectedSegments();
  if (!merged) {
    // Store từ chối gộp xuyên nguồn (Mũi M) — gán mergeGroupId tay để thử đường pieces của plan.
    useStore.getState().updateSegment(A2.id, { mergeGroupId: 'nhom-xuyen' });
    useStore.getState().updateSegment(B1.id, { mergeGroupId: 'nhom-xuyen' });
  }
  const plan2 = buildExportPlan({
    segments: useStore.getState().segments,
    settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
    sourceName: A.name,
    sourceDurationSec: 100,
    sources: storeSourcesAsExport(),
    addIns: { overlays: useStore.getState().overlays, musicTracks: [] },
  });
  const group = plan2.items.find((i) => i.pieces && i.pieces.length === 2);
  check('plan có item nhóm gộp 2 mảnh', !!group, JSON.stringify(plan2.items.map((i) => i.pieces?.length ?? 0)));
  if (group) {
    const log2: Array<{ text: string; frameHeight: number | null | undefined }> = [];
    const byId2 = new Map(useStore.getState().segments.map((x) => [x.id, x]));
    await rasterisePlanCaptions(plan2, byId2, 'copy', 1080, fakeRasteriser(log2));
    // Thứ tự log = thứ tự duyệt plan2.items/pieces; lấy riêng 2 lần gọi của item nhóm.
    const before = plan2.items.slice(0, plan2.items.indexOf(group)).reduce(
      (n, i) => n + (i.pieces ? i.pieces.length : 1), 0,
    );
    const pieceHeights = group.pieces!.map((p, k) => ({ sourceB: p.inputPath === B.path, h: log2[before + k]?.frameHeight }));
    check(
      'mảnh A nung 1080, mảnh B nung 720 trong CÙNG một item gộp',
      pieceHeights.some((p) => !p.sourceB && p.h === 1080) && pieceHeights.some((p) => p.sourceB && p.h === 720),
      JSON.stringify(pieceHeights),
    );
  }

  // ── 3. Đối chứng: một nguồn FHD như cũ — mọi item vẫn 1080 ───────────────
  console.log('\n─── 3. Đối chứng một nguồn FHD (đường cũ không đổi)');
  useStore.getState().clearAll();
  useStore.getState().setSourceRef(A);
  useStore.getState().setProbe(FHD);
  useStore.getState().loadSourceClip(A.name, 100);
  const bar = useStore.getState().segments.find((x) => x.isSource)!;
  useStore.getState().splitSegmentAt(bar.id, 50);
  useStore.getState().addOverlay({ ...overlay, duration: 100 });
  const c0 = clips().find((c) => c.timelineStart === 0)!;
  useStore.getState().updateSegment(c0.id, { overlayIds: ['chu-phu'] });
  const plan3 = buildExportPlan({
    segments: useStore.getState().segments,
    settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
    sourceName: A.name,
    sourceDurationSec: 100,
    addIns: { overlays: useStore.getState().overlays, musicTracks: [] },
  });
  const log3: Array<{ text: string; frameHeight: number | null | undefined }> = [];
  await rasterisePlanCaptions(plan3, new Map(useStore.getState().segments.map((x) => [x.id, x])), 'copy', 1080, fakeRasteriser(log3));
  check('một nguồn: mọi caption nung 1080 như trước', log3.length === 2 && log3.every((l) => l.frameHeight === 1080), JSON.stringify(log3));
  check('một nguồn, không probe: chiều cao undefined (scale 1 như trước)', await (async () => {
    const l: Array<{ text: string; frameHeight: number | null | undefined }> = [];
    const p = buildExportPlan({
      segments: useStore.getState().segments,
      settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
      sourceName: A.name,
      sourceDurationSec: 100,
      addIns: { overlays: useStore.getState().overlays, musicTracks: [] },
    });
    await rasterisePlanCaptions(p, new Map(useStore.getState().segments.map((x) => [x.id, x])), 'copy', undefined, fakeRasteriser(l));
    return l.every((x) => x.frameHeight === undefined);
  })());

  // ── 4. FC-11 (22/08): kiểu chữ caption đi tới rasteriser, vắng mặt thì TextAddIn y cũ ─────
  console.log('\n─── 4. FC-11: màu chữ / pill / họ chữ qua plan → TextAddIn; hàm thuần kiểu chữ');
  {
    const stage = await import('../../src/cut/components/overlayStage');
    const st0 = stage.captionStyleOf({});
    check('vắng mọi trường ⇒ trắng, pill bật, slate-900 75%, sans (hành vi lịch sử)',
      st0.color === '#ffffff' && st0.pill === true && st0.pillColor === '#0f172a' && st0.pillOpacity === 0.75 && st0.fontFamily === 'sans', JSON.stringify(st0));
    check('pillFillCss mặc định = đúng chuỗi cũ rgba(15, 23, 42, 0.75)', stage.pillFillCss(st0.pillColor, st0.pillOpacity) === 'rgba(15, 23, 42, 0.75)');
    check('captionFontCss sans = 600 + stack sans; script = 400 (không bôi đậm giả)',
      stage.captionFontCss(40, 'sans').startsWith('600 40px ') && stage.captionFontCss(40, 'script').startsWith('400 40px ') && stage.captionFontCss(40, 'serif').includes('serif'));
    check('pillFillCss(#fff, 0.4) + hex 3 ký tự', stage.pillFillCss('#fff', 0.4) === 'rgba(255, 255, 255, 0.4)');
    check('màu hỏng ⇒ rơi về slate-900, độ mờ kẹp 0..1', stage.pillFillCss('xanh', 3) === 'rgba(15, 23, 42, 1)');
    check('captionStyleOf bỏ fontFamily lạ', stage.captionStyleOf({ fontFamily: 'comic' as never }).fontFamily === 'sans');

    // Caption CHƯA ghi kiểu chữ ⇒ TextAddIn KHÔNG có 4 khoá (plan/fixture y cũ).
    const items3: TextAddIn[] = [];
    const plain = buildExportPlan({
      segments: useStore.getState().segments,
      settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
      sourceName: A.name,
      sourceDurationSec: 100,
      addIns: { overlays: useStore.getState().overlays, musicTracks: [] },
    });
    await rasterisePlanCaptions(plain, new Map(useStore.getState().segments.map((x) => [x.id, x])), 'copy', 1080, async (items) => {
      items3.push(...items);
      return { captions: items.map((i) => ({ ...i, pngPath: '/tmp/x.png' })), notes: [] };
    });
    check('caption chưa ghi kiểu ⇒ TextAddIn không mang pill/pillColor/pillOpacity/fontFamily',
      items3.length > 0 && items3.every((i) => !('pill' in i) && !('pillColor' in i) && !('pillOpacity' in i) && !('fontFamily' in i)), JSON.stringify(items3[0]));

    // Ghi kiểu chữ ⇒ đi tới rasteriser nguyên vẹn.
    useStore.getState().updateOverlay('chu-phu', { color: '#fde047', pill: false, pillColor: '#be123c', pillOpacity: 0.4, fontFamily: 'script' });
    const items4: TextAddIn[] = [];
    const styled = buildExportPlan({
      segments: useStore.getState().segments,
      settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
      sourceName: A.name,
      sourceDurationSec: 100,
      addIns: { overlays: useStore.getState().overlays, musicTracks: [] },
    });
    await rasterisePlanCaptions(styled, new Map(useStore.getState().segments.map((x) => [x.id, x])), 'copy', 1080, async (items) => {
      items4.push(...items);
      return { captions: items.map((i) => ({ ...i, pngPath: '/tmp/x.png' })), notes: [] };
    });
    check('caption có kiểu ⇒ TextAddIn mang đúng color/pill/pillColor/pillOpacity/fontFamily',
      items4.length > 0 && items4.every((i) => i.color === '#fde047' && i.pill === false && i.pillColor === '#be123c' && i.pillOpacity === 0.4 && i.fontFamily === 'script'), JSON.stringify(items4[0]));
    // Digest: đổi kiểu chữ ⇒ clip stale (con dấu add-in đổi).
    const { addInsDigestOf, attachedAddInIds } = await import('../../src/cut/core/addInCoverage');
    const seg0 = useStore.getState().segments.find((x) => !x.isSource && x.timelineStart === 0)!;
    const att = attachedAddInIds(useStore.getState().segments);
    const d1 = addInsDigestOf(seg0, att, useStore.getState().overlays, []).overlays;
    useStore.getState().updateOverlay('chu-phu', { fontFamily: 'serif' });
    const d2 = addInsDigestOf(seg0, att, useStore.getState().overlays, []).overlays;
    check('đổi họ chữ ⇒ addInsDigest của clip đổi (RENDER pass 2 thấy stale)', d1 !== d2 && d1.length > 0);
  }

  /* ── 5. FC-11 lát 3 + FC-12 xoay: VẮNG TRƯỜNG MỚI ⇒ ARGV BYTE-MỘT ───────────────────────
   *
   * Bất biến đắt nhất của lát này, và là thứ duy nhất không nhìn thấy được bằng mắt trên stage:
   * năm trường mới đều TUỲ CHỌN, và một clip không dùng chúng phải cho ra ĐÚNG dãy tham số của
   * hôm qua — không thừa một mắt xích lọc, không thiếu một khoá trên TextAddIn. Bên trên
   * (`verify-cut.ts`) đã đo trên ffmpeg THẬT rằng chuỗi `rotate` chạy và bốn góc thừa trong
   * suốt; ở đây đo phần đối xứng: KHÔNG xoay thì không có gì mọc thêm.
   */
  console.log('\n─── 5. FC-11 lát 3 + FC-12 xoay: trường mới vắng ⇒ argv/TextAddIn y hệt');
  {
    const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
    const stage = await import('../../src/cut/components/overlayStage');

    // 5a ── caption: năm khoá mới chỉ có mặt khi overlay thật sự ghi chúng.
    useStore.getState().updateOverlay('chu-phu', {
      color: undefined, pill: undefined, pillColor: undefined, pillOpacity: undefined, fontFamily: undefined,
      strokeWidth: undefined, strokeColor: undefined, shadow: undefined, align: undefined, rotationDeg: undefined,
    });
    const gomCaption = async (): Promise<TextAddIn[]> => {
      const thu: TextAddIn[] = [];
      const p = buildExportPlan({
        segments: useStore.getState().segments,
        settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
        sourceName: A.name,
        sourceDurationSec: 100,
        addIns: { overlays: useStore.getState().overlays, musicTracks: [] },
      });
      await rasterisePlanCaptions(p, new Map(useStore.getState().segments.map((x) => [x.id, x])), 'copy', 1080, async (items) => {
        thu.push(...items);
        return { captions: items.map((i) => ({ ...i, pngPath: '/tmp/x.png' })), notes: [] };
      });
      return thu;
    };
    const KHOA_MOI = ['strokeWidth', 'strokeColor', 'shadow', 'align', 'rotationDeg'] as const;
    const tron = await gomCaption();
    check('caption chưa chỉnh ⇒ TextAddIn KHÔNG mang strokeWidth/strokeColor/shadow/align/rotationDeg',
      tron.length > 0 && tron.every((i) => KHOA_MOI.every((k) => !(k in i))), JSON.stringify(tron[0]));
    useStore.getState().updateOverlay('chu-phu', { strokeWidth: 4, strokeColor: '#000000', shadow: true, align: 'left', rotationDeg: -30 });
    const kieu = await gomCaption();
    check('caption có chỉnh ⇒ TextAddIn mang đủ năm trường, nguyên giá trị',
      kieu.length > 0 && kieu.every((i) => i.strokeWidth === 4 && i.strokeColor === '#000000' && i.shadow === true && i.align === 'left' && i.rotationDeg === -30),
      JSON.stringify(kieu[0]));

    // 5b ── digest: chưa chỉnh ⇒ chuỗi con dấu KHÔNG mọc thêm ô nào; chỉnh ⇒ clip stale.
    const { addInsDigestOf, attachedAddInIds } = await import('../../src/cut/core/addInCoverage');
    const seg0 = useStore.getState().segments.find((x) => !x.isSource && x.timelineStart === 0)!;
    const att = attachedAddInIds(useStore.getState().segments);
    const dauCua = () => addInsDigestOf(seg0, att, useStore.getState().overlays, []).overlays;
    useStore.getState().updateOverlay('chu-phu', { strokeWidth: undefined, strokeColor: undefined, shadow: undefined, align: undefined, rotationDeg: undefined });
    const dTron = dauCua();
    check('[bất biến] overlay chưa chỉnh: bản ghi con dấu vẫn ĐÚNG 16 ô như trước lát này (dự án cũ không stale oan)',
      JSON.parse(dTron).length === 16, `${JSON.parse(dTron).length} ô`);
    for (const [nhan, vaCham] of [
      ['xoay', { rotationDeg: 30 }],
      ['viền', { strokeWidth: 3 }],
      ['bóng', { shadow: true }],
      ['canh lề', { align: 'right' as const }],
    ] as const) {
      useStore.getState().updateOverlay('chu-phu', { strokeWidth: undefined, strokeColor: undefined, shadow: undefined, align: undefined, rotationDeg: undefined });
      const truoc = dauCua();
      useStore.getState().updateOverlay('chu-phu', vaCham);
      check(`đổi ${nhan} ⇒ addInsDigest đổi (RENDER pass 2 thấy stale, không báo «không có gì đổi»)`, dauCua() !== truoc);
    }
    useStore.getState().updateOverlay('chu-phu', { strokeWidth: undefined, strokeColor: undefined, shadow: undefined, align: undefined, rotationDeg: undefined });
    check('bỏ hết trường mới ⇒ con dấu trở lại ĐÚNG chuỗi cũ (không kẹt trạng thái 21 ô)', dauCua() === dTron);

    // 5c ── argv của ẢNH: vắng rotationDeg ⇒ không mắt xích rotate; có ⇒ đúng một mắt xích.
    const anh = { path: '/tmp/logo.png', positionX: 50, positionY: 50, opacity: 1, startSec: 0, endSec: 2 };
    const yeuCau = (rotationDeg?: number) => ({
      inputPath: '/tmp/a.mp4', outputPath: '/tmp/ra.mp4', start: 7, end: 9, mode: 'precise' as const,
      settings: { encoder: 'h264' as const, quality: 20, overwrite: true }, probe: FHD,
      addIns: { images: [rotationDeg === undefined ? anh : { ...anh, rotationDeg }] },
    });
    const aVang = buildCutArgs(yeuCau());
    const aKhong = buildCutArgs(yeuCau(0));
    const aXoay = buildCutArgs(yeuCau(30));
    check('[bất biến] ảnh VẮNG rotationDeg ⇒ argv không có mắt xích rotate nào', aVang.every((s) => !s.includes('rotate=')));
    check('[bất biến] rotationDeg = 0 cho argv BYTE-MỘT với khi vắng hẳn (0 không phải một mắt xích rỗng)',
      JSON.stringify(aKhong) === JSON.stringify(aVang));
    check('rotationDeg = 360 cũng quy về không xoay (chuẩn hoá cùng luật normaliseRotation)',
      JSON.stringify(buildCutArgs(yeuCau(360))) === JSON.stringify(aVang));
    check('ảnh CÓ xoay ⇒ đúng một mắt xích rotate=…:c=black@0, và chỉ MỘT phần tử argv đổi',
      aXoay.filter((s) => s.includes('rotate=a=')).length === 1 &&
        aXoay.join(' ').includes(':c=black@0') &&
        aVang.length === aXoay.length &&
        aVang.filter((s, i) => s !== aXoay[i]).length === 1,
      aXoay.join(' '));
    check('mắt xích rotate đứng SAU format=rgba (c=black@0 chỉ trong suốt khi luồng đã có alpha)',
      /format=rgba,rotate=a=/.test(aXoay.join(' ')), aXoay.find((s) => s.includes('rotate=')) ?? '');
    check('góc trong argv là RADIAN, khớp rotatedSize/rotw của cùng góc',
      aXoay.join(' ').includes(`rotate=a=${Number(((30 * Math.PI) / 180).toFixed(4))}`), aXoay.join(' '));

    // 5d ── caption xoay KHÔNG đụng argv: PNG mang sẵn góc nghiêng.
    const chu = { text: 'A', positionX: 50, positionY: 50, fontSize: 40, color: '#fff', opacity: 1, startSec: 0, endSec: 2, pngPath: '/tmp/c.png' };
    const cauChu = (extra: Record<string, unknown>) => ({
      inputPath: '/tmp/a.mp4', outputPath: '/tmp/ra.mp4', start: 7, end: 9, mode: 'precise' as const,
      settings: { encoder: 'h264' as const, quality: 20, overwrite: true }, probe: FHD,
      addIns: { text: [{ ...chu, ...extra }] },
    });
    check('[bất biến] caption xoay/viền/bóng/canh lề KHÔNG đổi một byte argv (PNG mang hết)',
      JSON.stringify(buildCutArgs(cauChu({ rotationDeg: -30, strokeWidth: 4, shadow: true, align: 'left' }))) ===
        JSON.stringify(buildCutArgs(cauChu({}))));

    // 5e ── hộp PNG nở đúng công thức rotw/roth mà bộ lọc FFmpeg dùng cho ảnh.
    const s45 = stage.rotatedSize(200, 100, 45);
    check('rotatedSize (dùng cho PNG caption) = rotw/roth (dùng cho ảnh) — hai đường xoay, một hộp bao',
      Math.abs(s45.w - (200 * Math.cos(Math.PI / 4) + 100 * Math.sin(Math.PI / 4))) < 1e-9);
  }

  console.log('');
  if (failures.length > 0) {
    console.error(`✗ ${failures.length} phép thử đỏ:\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ cỡ chữ nung theo nguồn của từng clip — xanh trọn bộ');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
