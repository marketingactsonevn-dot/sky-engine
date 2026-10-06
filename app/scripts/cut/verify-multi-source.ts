/**
 * GATE MULTI-SOURCE (Mũi M, 20/08) — nghiệm thu bốn lời hứa của bản vẽ bằng CHÍNH mã thật:
 *
 *   1. STORE: thêm 2 nguồn, cắt clip trên TỪNG nguồn, `toCutTasks` trả đúng `inputPath` cho
 *      từng task — clip nguồn chính KHÔNG mang khoá inputPath (fixture check:cut:args so từng
 *      byte, một khoá thừa cũng là lệch), clip nguồn phụ mang đúng path + probe của nó.
 *   2. NHÓM GỘP trộn 2 nguồn ⇒ mustPrecise + mọi mảnh được chuẩn hoá chung hình/fps/âm thanh;
 *      store cho phép tạo nhóm thay vì chặn một thao tác engine đã xử lý an toàn.
 *   3. SCHEMA: file dự án v1 (autosave trên máy Đại ca) parse ra v2 với sourceId đúng — mất
 *      phiên là tội nặng, nên phép thử này phải đỏ TRƯỚC khi một bản build kịp ra cửa.
 *   4. LOG-GATING (lệnh gốc b/c): >1 nguồn ⇒ `applyCsvImport` từ chối; 1 nguồn ⇒ nhận.
 *
 * Chạy: npx tsx scripts/cut/verify-multi-source.ts   (nằm trong npm run check:cut)
 */

import { DEFAULT_LOG_SCHEMA, resolveColumns } from '../../src/cut/core/logSchema';
import { useStore } from '../../src/cut/store/useStore';
import { segmentsShareSource, sourceOf } from '../../src/cut/store/sources';
import { buildExportPlan, toCutTasks } from '../../src/cut/services/mediaExportService';
import { duToanNhomGop } from '../../src/cut/engine/nhomGop';
import type { ExportSourceEntry } from '../../src/cut/services/mediaExportService';
import { buildProjectDocument, parseProjectDocument } from '../../src/cut/services/projectSchema';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import { clipColorAt } from '../../src/cut/components/Timeline/clipColors';
import type { ProbeResult } from '../../src/cut/core/types';
import type { VideoSegment } from '../../src/cut/types';
import type { CSVParseReport } from '../../src/cut/services/csvService';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

/** Probe tối thiểu nhưng ĐỦ THẬT: durationSec nuôi past-end, startTimeSec nuôi sàn seek. */
function probeOf(durationSec: number, startTimeSec = 0): ProbeResult {
  return { durationSec, startTimeSec, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] };
}

const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };
const B = { path: '/tmp/nguon-B.mov', name: 'nguon-B.mov', sizeBytes: 222 };

function storeSourcesAsExport(): ExportSourceEntry[] {
  return useStore.getState().sources.map((e) => ({ id: e.id, ref: e.ref, probe: e.probe }));
}

async function main() {
  console.log('\n═══ MULTI-SOURCE: store → plan → task\n');

  // ── 1. Hai nguồn trong store, cắt tay trên từng nguồn ────────────────────────────────────
  console.log('─── 1. Hai nguồn, cắt trên từng nguồn, inputPath per-task');
  const s = useStore.getState();
  s.clearAll();
  s.setSourceRef(A);
  s.setProbe(probeOf(100));
  s.loadSourceClip(A.name, 100);

  check('setSourceRef sinh entry nguồn chính', useStore.getState().sources.length === 1);
  const mainId = useStore.getState().sources[0].id;
  check('previewSourceId = nguồn chính', useStore.getState().previewSourceId === mainId);
  check('probe gương ghi vào entry preview', useStore.getState().sources[0].probe?.durationSec === 100);

  const idB = useStore.getState().addSourceEntry(B);
  check('addSourceEntry trả id', typeof idB === 'string' && idB !== null, String(idB));
  useStore.getState().loadSourceClip(B.name, 60, { append: true, sourceId: idB! });
  useStore.getState().updateSourceMedia(idB!, { probe: probeOf(60, 0.166), url: null });

  const bars = useStore.getState().segments.filter((x) => x.isSource);
  check('hai thanh nguồn trên track', bars.length === 2, `${bars.length}`);
  const barB = bars.find((x) => x.sourceId === idB)!;
  check('thanh B nối sau đuôi nội dung (timelineStart = 100)', barB?.timelineStart === 100, `${barB?.timelineStart}`);
  check('gương KHÔNG bị probe nguồn phụ đè (vẫn 100s của A)', useStore.getState().probe?.durationSec === 100);

  // Cắt tay: mỗi nguồn một nhát — nửa thanh thành clip thật, sourceId di truyền qua splitInto.
  const barA = bars.find((x) => !x.sourceId)!;
  useStore.getState().splitSegmentAt(barA.id, 40);
  useStore.getState().splitSegmentAt(useStore.getState().segments.find((x) => x.isSource && x.sourceId === idB)!.id, 130);

  const clips = useStore.getState().segments.filter((x) => !x.isSource);
  check('4 clip sau hai nhát cắt', clips.length === 4, `${clips.length}`);
  const clipsA = clips.filter((c) => !c.sourceId);
  const clipsB = clips.filter((c) => c.sourceId === idB);
  check('2 clip thuộc nguồn chính (không sourceId)', clipsA.length === 2, `${clipsA.length}`);
  check('2 clip thừa kế sourceId nguồn B qua split', clipsB.length === 2, `${clipsB.length}`);
  check('sourceOf trỏ clip B về entry B', sourceOf(useStore.getState().sources, clipsB[0])?.id === idB);

  const plan1 = buildExportPlan({
    segments: useStore.getState().segments,
    settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
    sourceName: A.name,
    sourceDurationSec: 100,
    sources: storeSourcesAsExport(),
  });
  const tasks1 = toCutTasks(plan1);
  check('plan đủ 4 task', tasks1.length === 4, `${tasks1.length}`);
  const taskA = tasks1.filter((t) => !('inputPath' in t));
  const taskB = tasks1.filter((t) => t.inputPath === B.path);
  check('task nguồn chính KHÔNG mang khoá inputPath (fixture bất biến)', taskA.length === 2, `${taskA.length}`);
  check('task nguồn B mang inputPath của B', taskB.length === 2, `${taskB.length}`);
  check('task nguồn B mang probe của B (startTimeSec 0,166)', taskB.every((t) => t.probe?.startTimeSec === 0.166));
  check(
    "container 'same': đuôi theo TÊN NGUỒN CỦA CLIP (.mov cho clip B)",
    plan1.items.filter((i) => i.fileName.endsWith('.mov')).length === 2 &&
      plan1.items.filter((i) => i.fileName.endsWith('.mp4')).length === 2,
    plan1.items.map((i) => i.fileName).join(', '),
  );

  // Past-end theo TỪNG nguồn: 70 s nằm trong A (100 s) nhưng vượt B (60 s).
  const pastEnd: VideoSegment = {
    id: 'qua-cuoi-B', sourceId: idB!, startTime: 70, endTime: 75, timelineStart: 200,
    tag: 'qua-cuoi-B', isRetained: true, overlayIds: [], musicIds: [],
  };
  const plan2 = buildExportPlan({
    segments: [...useStore.getState().segments, pastEnd],
    settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
    sourceName: A.name,
    sourceDurationSec: 100,
    sources: storeSourcesAsExport(),
  });
  check(
    'past-end kiểm theo probe TỪNG nguồn (70s bị loại vì B chỉ dài 60s)',
    plan2.excluded.some((x) => x.segmentId === 'qua-cuoi-B'),
    JSON.stringify(plan2.excluded),
  );

  // updateSourceClipDuration nhắm đúng thanh theo sourceId (không còn thanh nào của A — đã cắt).
  // Dùng removeSource làm phép thử tiếp: còn clip trỏ vào B thì TỪ CHỐI.
  const refused = useStore.getState().removeSource(idB!);
  check('removeSource từ chối khi còn clip trỏ vào nguồn', !refused.removed && refused.clipCount === 2, JSON.stringify(refused));
  /* ĐỔI LUẬT 28/08 (mũi FC-STATE, vấn đề 3+4 của Đại ca trên bản cài 3.3): «XOÁ CLIP = XOÁ KHỎI
     DỰ ÁN». `deleteSegment` nay tự gỡ nguồn không còn segment nào trỏ vào (`goNguonMoCoi`), nên
     xoá nốt clip cuối của B là B RỜI DANH SÁCH NGAY — không còn phải bấm thêm nút GỠ.
     Ba dòng cũ ở đây («xoá hết clip B thì removeSource cho gỡ» + «gỡ xong sources còn 1») kiểm
     ĐÚNG hành vi ấy nhưng qua một cửa nay không còn ai đi: `removeSource(idB)` trả
     `{removed:false, clipCount:0}` vì entry đã đi rồi. Ý ĐỊNH của phép thử giữ nguyên và được
     kiểm CHẶT HƠN: nguồn hết clip thì phải biến mất — chỉ khác là không cần ai ra lệnh.
     Luật «còn clip thì TỪ CHỐI» ở dòng ngay trên vẫn nguyên vẹn và vẫn là phép chính. */
  for (const c of clipsB) useStore.getState().deleteSegment(c.id);
  check('xoá hết clip của B ⇒ B tự rời danh sách nguồn (không cần bấm GỠ)',
    useStore.getState().sources.length === 1 && useStore.getState().sources[0].ref.path === A.path,
    useStore.getState().sources.map((e) => e.ref.path).join(','));
  check('gỡ một nguồn đã đi rồi ⇒ removed:false, không nổ',
    useStore.getState().removeSource(idB!).removed === false);

  // ── 2. Nhóm gộp trộn 2 nguồn ⇒ mustPrecise; store từ chối tạo mới ────────────────────────
  console.log('\n─── 2. Nhóm gộp xuyên nguồn');
  useStore.getState().clearAll();
  useStore.getState().setSourceRef(A);
  useStore.getState().setProbe(probeOf(100));
  const idB2 = useStore.getState().addSourceEntry(B)!;
  useStore.getState().updateSourceMedia(idB2, { probe: probeOf(60) });

  const memA: VideoSegment = {
    id: 'manh-A', startTime: 0, endTime: 10, timelineStart: 0, tag: 'manh-A',
    isRetained: true, overlayIds: [], musicIds: [], mergeGroupId: 'gop_xuyen',
  };
  const memB: VideoSegment = {
    id: 'manh-B', sourceId: idB2, startTime: 5, endTime: 15, timelineStart: 10, tag: 'manh-B',
    isRetained: true, overlayIds: [], musicIds: [], mergeGroupId: 'gop_xuyen',
  };
  // Nhóm như thế chỉ có thể đến từ file cũ/sửa tay — plan phải khai precise, engine phải ép.
  const planG = buildExportPlan({
    segments: [memA, memB],
    settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
    sourceName: A.name,
    sourceDurationSec: 100,
    sources: storeSourcesAsExport(),
  });
  const gItem = planG.items.find((i) => i.pieces);
  check('nhóm trộn nguồn ra MỘT item gộp', Boolean(gItem), JSON.stringify(planG.items.map((i) => i.segmentId)));
  check('plan khai mode precise cho nhóm trộn nguồn', gItem?.mode === 'precise', gItem?.mode);
  const gTasks = toCutTasks(planG);
  const gTask = gTasks.find((t) => t.pieces)!;
  // ĐÚNG CÔNG THỨC engine/native.ts (mustPrecise): >1 inputPath trong pieces ⇒ ép cả nhóm.
  const mustPrecise = new Set((gTask.pieces ?? []).map((p) => p.inputPath ?? A.path)).size > 1;
  check('công thức mustPrecise của engine thấy 2 nguồn', mustPrecise === true);
  const keHoachGop = duToanNhomGop({
    task: gTask,
    sourcePath: A.path,
    probe: probeOf(100),
    settings: DEFAULT_RENDER_SETTINGS,
    stageDir: '/tmp/stage',
    outputPath: '/tmp/out.mp4',
  });
  check(
    'mọi mảnh khác nguồn có scale/pad/fps chung trước concat-copy',
    keHoachGop.manh.every((piece) => {
      const args = piece.args.join(' ');
      return args.includes('scale=w=1920:h=1080') && args.includes('setsar=1,fps=30');
    }),
    keHoachGop.manh.map((piece) => piece.args.join(' ')).join('\n'),
  );

  // Store: chọn 2 clip khác nguồn được merge; cùng nguồn vẫn được như trước.
  useStore.setState({
    segments: [
      { ...memA, mergeGroupId: undefined },
      { ...memB, mergeGroupId: undefined },
    ],
    selectedSegmentIds: ['manh-A', 'manh-B'],
  });
  check('segmentsShareSource thấy 2 nguồn khác nhau', segmentsShareSource(useStore.getState().segments, ['manh-A', 'manh-B']) === false);
  check('mergeSelectedSegments CHO PHÉP trộn nguồn', useStore.getState().mergeSelectedSegments() === true);
  useStore.setState({
    segments: [
      { ...memA, mergeGroupId: undefined },
      { ...memB, sourceId: undefined, mergeGroupId: undefined },
    ],
    selectedSegmentIds: ['manh-A', 'manh-B'],
  });
  check('cùng nguồn thì merge vẫn cho (đối chứng âm)', useStore.getState().mergeSelectedSegments() === true);

  // ── 3. Schema v1 → v2 ────────────────────────────────────────────────────────────────────
  console.log('\n─── 3. File dự án v1 mở ra v2 đúng sourceId');
  const v1 = JSON.stringify({
    format: 'fastcut-project', version: 1, savedAt: '2026-08-19T00:00:00Z', appVersion: '0.0.0',
    source: { path: A.path, name: A.name, sizeBytes: A.sizeBytes },
    csvFileName: 'log.csv',
    segments: [
      { id: 'c1', startTime: 0, endTime: 5, timelineStart: 0, tag: 'c1', isRetained: true },
      { id: 'c2', startTime: 5, endTime: 9, timelineStart: 5, tag: 'c2', isRetained: true },
    ],
    overlays: [], musicTracks: [],
    cutSettings: { ...DEFAULT_RENDER_SETTINGS }, autoSnapping: true, mainTrackMagnet: true,
  });
  const doc1 = parseProjectDocument(v1);
  // 10/09 (FC-1): schema lên 3; 11/09 (FC-4): lên 4 — v1 vẫn mở được và ra bản hiện hành.
  check('v1 parse ra version 4', doc1.version === 4, `${doc1.version}`);
  check('v1 ra đúng MỘT nguồn với path cũ', doc1.sources.length === 1 && doc1.sources[0].path === A.path);
  check('mọi segment v1 được gán sourceId của nguồn ấy', doc1.segments.every((x) => x.sourceId === doc1.sources[0].id));

  // v2 tự ghi → tự đọc: id nguồn và sourceId sống nguyên qua vòng lưu-mở.
  useStore.getState().clearAll();
  useStore.getState().setSourceRef(A);
  const idB3 = useStore.getState().addSourceEntry(B)!;
  useStore.setState({
    segments: [
      { id: 'k1', startTime: 0, endTime: 5, timelineStart: 0, tag: 'k1', isRetained: true, overlayIds: [], musicIds: [] },
      { id: 'k2', sourceId: idB3, startTime: 0, endTime: 5, timelineStart: 5, tag: 'k2', isRetained: true, overlayIds: [], musicIds: [] },
    ],
  });
  const doc2 = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
  check('v2 roundtrip giữ 2 nguồn đúng thứ tự', doc2.sources.length === 2 && doc2.sources[1].id === idB3);
  check('v2 roundtrip giữ sourceId của clip nguồn phụ', doc2.segments.find((x) => x.id === 'k2')?.sourceId === idB3);
  check('v2 roundtrip: clip nguồn chính không bịa sourceId lạ',
    doc2.segments.find((x) => x.id === 'k1')?.sourceId === undefined);

  // sourceId ma (nguồn không có trong file) bị tỉa về nguồn chính — tường minh, không id treo.
  const v2ma = JSON.parse(JSON.stringify(JSON.parse(v1)));
  v2ma.version = 2;
  delete v2ma.source;
  v2ma.sources = [{ id: 'nguon_goc', path: A.path, name: A.name, sizeBytes: 1 }];
  v2ma.segments[0].sourceId = 'nguon_khong_ton_tai';
  const docMa = parseProjectDocument(JSON.stringify(v2ma));
  check('sourceId ma bị tỉa (về nguồn chính)', docMa.segments[0].sourceId === undefined);

  // Bản MỚI HƠN vẫn bị chặn bằng lời — không nuốt.
  let newerRefused = false;
  try {
    // 11/09 (FC-4): 4 là bản HIỆN HÀNH — «bản mới hơn» nay là 5.
    parseProjectDocument(JSON.stringify({ ...JSON.parse(v1), version: 5 }));
  } catch {
    newerRefused = true;
  }
  check('version 5 vẫn bị từ chối («bản mới hơn»)', newerRefused);

  // ── 4. Log-gating theo lệnh gốc b/c ──────────────────────────────────────────────────────
  console.log('\n─── 4. applyCsvImport: 1 nguồn nhận, >1 nguồn từ chối');
  const report: CSVParseReport = {
    // Schema 04/09: báo cáo mang cả «ánh xạ cột đã dùng» — dựng từ chính bộ dò với header mặc định.
    resolution: resolveColumns(
      [['START', 'END', 'PART', 'PRODUCT', 'DETAIL INFOR', 'File Name'], ['0:00:00', '0:00:03', 'p', '-', '', 'csv1']],
      DEFAULT_LOG_SCHEMA,
    ),
    rowsExamined: 1, groupCount: 0, skipped: [], issues: [],
    segments: [{ id: 'csv1', startTime: 0, endTime: 3, timelineStart: 0, tag: 'csv1', isRetained: true, overlayIds: [], musicIds: [] }],
  };
  // Đang 2 nguồn (A + B từ mục 3): phải TỪ CHỐI và không đụng timeline.
  const before = useStore.getState().segments;
  check('đang mở 2 nguồn (tiền đề)', useStore.getState().sources.length === 2);
  check('>1 nguồn ⇒ applyCsvImport trả false', useStore.getState().applyCsvImport(report, 'log.csv') === false);
  check('từ chối thì segments không nhúc nhích', useStore.getState().segments === before);
  check('từ chối thì csvImportedAt vẫn null', useStore.getState().csvImportedAt === null);

  /* Gỡ nguồn B rồi nhập lại: phải NHẬN. Từ 28/08 (FC-STATE) không cần gọi `removeSource` nữa —
     xoá clip cuối cùng của B ĐÃ gỡ nguồn B. Phép thử vẫn kiểm đúng tiền đề nó cần (còn 1 nguồn),
     chỉ đi qua cửa mà người dùng thật sự đi. */
  useStore.getState().deleteSegment('k2');
  check('xoá clip cuối của B ⇒ còn đúng 1 nguồn', useStore.getState().sources.length === 1,
    useStore.getState().sources.map((e) => e.ref.path).join(','));
  check('1 nguồn ⇒ applyCsvImport nhận', useStore.getState().applyCsvImport(report, 'log.csv') === true);
  check('nhập xong csvImportedAt có mốc', useStore.getState().csvImportedAt !== null);

  // ── 5. FC-02/FC-04: lịch sử chụp cả `sources` ────────────────────────────────────────────
  console.log('\n─── 5. Undo/redo đi cùng danh sách nguồn (FC-02/FC-04)');
  {
    const st0 = useStore.getState();
    st0.clearAll();
    st0.setSourceRef(A);
    st0.setProbe(probeOf(20));
    st0.loadSourceClip(A.name, 20);
    useStore.getState().splitSegmentAt(useStore.getState().segments[0].id, 10);
    const undoTruoc = useStore.getState().undoStack.length;
    const idB5 = useStore.getState().addSourceEntry(B)!;
    useStore.getState().loadSourceClip(B.name, 15, { append: true, sourceId: idB5 });
    useStore.getState().updateSourceMedia(idB5, { probe: probeOf(15), url: 'blob:giaB' });
    const sauThem = useStore.getState();
    check('FC-04: thêm nguồn = ĐÚNG MỘT bước lịch sử «Add source»', sauThem.undoStack.length === undoTruoc + 1 && sauThem.historyLabel === 'Add source', `undo=${sauThem.undoStack.length} label=${sauThem.historyLabel}`);
    useStore.getState().undo();
    const sauUndo = useStore.getState();
    check('FC-04: ⌘Z sau thêm nguồn: thanh B rời track VÀ sidebar cũng rời (sources=1), nhát cắt A còn', sauUndo.sources.length === 1 && !sauUndo.segments.some((x) => x.sourceId === idB5) && sauUndo.segments.filter((x) => !x.isSource).length === 2, `sources=${sauUndo.sources.length} segs=${sauUndo.segments.map((x) => x.tag).join(',')}`);
    useStore.getState().redo();
    const sauRedo = useStore.getState();
    check('redo trả lại cả nguồn B lẫn thanh B', sauRedo.sources.length === 2 && sauRedo.segments.some((x) => x.isSource && x.sourceId === idB5));
    check('redo: entry B giữ nguyên probe/url (không đốt cache)', sauRedo.sources[1].probe?.durationSec === 15 && sauRedo.sources[1].url === 'blob:giaB');

    // FC-02: cắt B, xoá 2 clip, gỡ B, undo ×2 ⇒ clip về thì NGUỒN cũng về — không mồ côi.
    const barB5 = useStore.getState().segments.find((x) => x.isSource && x.sourceId === idB5)!;
    useStore.getState().splitSegmentAt(barB5.id, barB5.timelineStart + 5);
    const clipsB5 = useStore.getState().segments.filter((x) => !x.isSource && x.sourceId === idB5);
    check('tiền đề: 2 clip B', clipsB5.length === 2);
    /* ĐỔI CỬA 28/08 (FC-STATE 3+4) — BẤT BIẾN KHÔNG ĐỔI, chỉ đường đi tới nó đổi.
       Trước: xoá 2 clip của B rồi BẤM GỠ nguồn B, undo ×3. Nay `deleteSegment` tự gỡ nguồn khi
       nó mất segment cuối, nên cú xoá thứ hai LÀ cú gỡ — và nó nằm TRONG CÙNG một mục lịch sử
       «Delete clip». Đấy chính là điều FC-02 đòi: clip và nguồn phải chết cùng nhau và SỐNG LẠI
       cùng nhau, không bao giờ có một clip mồ côi nguồn ở giữa chừng. Bản mới kiểm chặt hơn bản
       cũ ở chỗ: bản cũ để hai việc ấy ở hai mục lịch sử, nên ⌘Z ĐÚNG MỘT NẤC từng cho ra trạng
       thái mồ côi; nay không nấc nào cho ra được. */
    useStore.getState().deleteSegment(clipsB5[0].id);
    check('xoá 1 trong 2 clip B ⇒ nguồn B Ở LẠI', useStore.getState().sources.length === 2);
    useStore.getState().setPreviewSource(idB5);
    useStore.getState().deleteSegment(clipsB5[1].id);
    check('FC-02: xoá clip CUỐI của B gỡ luôn nguồn B, trong CÙNG mục «Delete clip»',
      useStore.getState().sources.length === 1 && useStore.getState().historyLabel === 'Delete clip',
      `sources=${useStore.getState().sources.length} label=${useStore.getState().historyLabel}`);
    check('nguồn đang preview biến mất ⇒ gương lùi về nguồn chính', useStore.getState().previewSourceId === useStore.getState().sources[0].id);
    useStore.getState().undo(); // trả clip B thứ hai VÀ nguồn B
    const sauUndo1 = useStore.getState();
    check('⌘Z: nguồn B sống lại cùng clip của nó', sauUndo1.sources.length === 2 && sauUndo1.segments.some((x) => x.id === clipsB5[1].id), `sources=${sauUndo1.sources.length}`);
    useStore.getState().setPreviewSource(idB5);
    check('B sống lại còn URL phát được (không thu hồi objectURL sớm — nghĩa địa FC-02)', useStore.getState().videoUrl === 'blob:giaB' && useStore.getState().sources[1].probe?.durationSec === 15, `url=${useStore.getState().videoUrl}`);
    useStore.getState().setPreviewSource(useStore.getState().sources[0].id);
    useStore.getState().undo(); // trả clip B thứ nhất
    const sauUndo3 = useStore.getState();
    const moCoi = sauUndo3.segments.filter((x) => !x.isSource && x.sourceId && !sauUndo3.sources.some((e) => e.id === x.sourceId));
    check('FC-02: clip B về timeline, KHÔNG clip nào mồ côi nguồn', sauUndo3.segments.filter((x) => !x.isSource && x.sourceId === idB5).length === 2 && moCoi.length === 0, `orphan=${moCoi.length}`);
    check('sourceOf clip B trỏ đúng entry B (không fallback về A)', sourceOf(sauUndo3.sources, sauUndo3.segments.find((x) => !x.isSource && x.sourceId === idB5))?.id === idB5);

    // Lưới thứ hai: exporter từ chối clip mồ côi thay vì cắt nhầm file A.
    const moCoiSeg: VideoSegment = {
      id: 'mo-coi', sourceId: 'nguon_da_chet', startTime: 0, endTime: 5, timelineStart: 500,
      tag: 'mo-coi', isRetained: true, overlayIds: [], musicIds: [],
    };
    const planMoCoi = buildExportPlan({
      segments: [...sauUndo3.segments, moCoiSeg],
      settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
      sourceName: A.name,
      sourceDurationSec: 20,
      sources: storeSourcesAsExport(),
    });
    check('exporter LOẠI clip trỏ vào nguồn không còn (không fallback file A)', planMoCoi.excluded.some((x) => x.segmentId === 'mo-coi') && !planMoCoi.items.some((i) => i.segmentId === 'mo-coi'), JSON.stringify(planMoCoi.excluded));
  }

  // ── 6. FC-10: thanh master chưa cắt — dùng trọn video ─────────────────────────────────────
  console.log('\n─── 6. promoteSourceBar / uncutMasterBars (FC-10)');
  {
    const { uncutMasterBars } = await import('../../src/cut/core/segmentQueries');
    const { setNoticeSpeaker } = await import('../../src/cut/store/noticeBridge');
    const st0 = useStore.getState();
    st0.clearAll();
    st0.setSourceRef(A);
    st0.setProbe(probeOf(20));
    st0.loadSourceClip(A.name, 20);
    const idB6 = useStore.getState().addSourceEntry(B)!;
    useStore.getState().loadSourceClip(B.name, 15, { append: true, sourceId: idB6 });
    useStore.getState().updateSourceMedia(idB6, { probe: probeOf(15), url: null });
    const idC6 = useStore.getState().addSourceEntry({ path: '/tmp/nguon-C.mp4', name: 'nguon-C.mp4', sizeBytes: 3 })!;
    useStore.getState().loadSourceClip('nguon-C.mp4', 0, { append: true, sourceId: idC6 }); // provisional
    // Tái hiện: 3 video nạp, bấm RENDER ⇒ plan 0 item, không lời nào.
    const planTruoc = buildExportPlan({
      segments: useStore.getState().segments,
      settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
      sourceName: A.name,
      sourceDurationSec: 20,
      sources: storeSourcesAsExport(),
    });
    check('[tái hiện] 3 video chưa cắt ⇒ plan 0 item, excluded 0 (bỏ qua im lặng)', planTruoc.items.length === 0 && planTruoc.excluded.length === 0);
    const chuaCat = uncutMasterBars(useStore.getState().segments);
    check('uncutMasterBars đếm 2 thanh đã đo (thanh provisional C không tính)', chuaCat.length === 2 && chuaCat.every((b) => b.sourceId !== idC6), `${chuaCat.length}`);

    const loa6: string[] = [];
    setNoticeSpeaker((kind, text) => loa6.push(`${kind}:${text}`));
    const barC6 = useStore.getState().segments.find((x) => x.isSource && x.sourceId === idC6)!;
    check('promote thanh provisional: từ chối CÓ LỜI', useStore.getState().promoteSourceBar(barC6.id) === false && loa6.length === 1 && loa6[0].startsWith('warn:'));
    setNoticeSpeaker(null);

    const undoTruoc6 = useStore.getState().undoStack.length;
    const barA6 = useStore.getState().segments.find((x) => x.isSource && !x.sourceId)!;
    check('promote master A: true', useStore.getState().promoteSourceBar(barA6.id) === true);
    const clipA6 = useStore.getState().segments.find((x) => x.id === barA6.id)!;
    check('master A thành clip nguyên: isSource=false, KEEP, [0,20], tên Clip 01, màu đầu bảng', !clipA6.isSource && clipA6.isRetained === true && clipA6.startTime === 0 && clipA6.endTime === 20 && clipA6.tag === 'Clip 01' && clipA6.color === clipColorAt(0), JSON.stringify({ tag: clipA6.tag, s: clipA6.startTime, e: clipA6.endTime, c: clipA6.color }));
    check('promote = một bước lịch sử «Use whole video»', useStore.getState().undoStack.length === undoTruoc6 + 1 && useStore.getState().historyLabel === 'Use whole video');
    const barB6 = useStore.getState().segments.find((x) => x.isSource && x.sourceId === idB6)!;
    useStore.getState().promoteSourceBar(barB6.id);
    const clipB6 = useStore.getState().segments.find((x) => x.id === barB6.id)!;
    check('promote master B: Clip 02, giữ sourceId B', clipB6.tag === 'Clip 02' && clipB6.sourceId === idB6 && !clipB6.isSource);
    const planSau = buildExportPlan({
      segments: useStore.getState().segments,
      settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' },
      sourceName: A.name,
      sourceDurationSec: 20,
      sources: storeSourcesAsExport(),
    });
    const tasks6 = toCutTasks(planSau);
    check('sau promote: plan 2 item, task B mang inputPath của B', planSau.items.length === 2 && tasks6.some((t) => t.inputPath === B.path), `${planSau.items.length}`);
    check('uncutMasterBars sau promote = 0 (C provisional vẫn không tính)', uncutMasterBars(useStore.getState().segments).length === 0);
    useStore.getState().undo();
    check('⌘Z trả B về thanh master', useStore.getState().segments.find((x) => x.id === barB6.id)?.isSource === true);
  }

  useStore.getState().clearAll();

  console.log('');
  if (failures.length) {
    console.error(`✗ ${failures.length} phép thử multi-source ĐỎ`);
    process.exit(1);
  }
  console.log('✓ multi-source: cả 4 lời hứa của Mũi M đều được mã thật giữ.');
}

main().catch((error) => {
  console.error('✗ verify-multi-source chết giữa chừng:', error);
  process.exit(1);
});
