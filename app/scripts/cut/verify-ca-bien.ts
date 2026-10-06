/**
 * GATE CA BIÊN CỦA FAST CUT (mũi A, 26/08) — những hình thù mà một buổi quay thật ném vào app,
 * mà `check:cut:*` cũ chưa ai canh.
 *
 * Danh sách ca do Đại ca đặt: **6 nguồn cùng lúc · nguồn mất file giữa chừng · clip 3 giờ ·
 * timeline 500 clip · overlay chồng nhau · undo sau khi xoá nguồn · CSV 1000 dòng**. Mỗi ca một
 * mục dưới đây, và mỗi mục hỏi đúng một câu: **có gì bị mất hay bị nói dối không?** It never asks
 * «is it fast»: timings live in `scripts/cut/do-muot.ts`, and a time threshold inside a gate makes it
 * randomly red (§P-9 of `docs/BAY-CHUNG.md`).
 *
 * KHÔNG CHỒNG LẤN `check:cut:multi`: file ấy canh hợp đồng multi-source (plan → task, inputPath,
 * gộp xuyên nguồn, schema v1→v2, khoá log). Ở đây là những thứ nó không chạm: TRẦN 6 nguồn, dây
 * chuyền undo sau khi gỡ nguồn, số học của một master 3 giờ, đống overlay chồng nhau, và các phép
 * bố trí trên 500 clip.
 *
 * MỘT LỖI ĐÃ BẮT ĐƯỢC KHI VIẾT FILE NÀY, ghi lại để không ai «dọn» nó đi:
 *   `setTimelineZoom(NaN)` lọt qua `Math.max(2, Math.min(200, zoom))` và ghi NaN vào store —
 *   `Math.min`/`Math.max` KHÔNG kẹp NaN, chúng truyền nó đi. Chú thích trong `Timeline/zoom.ts`
 *   đã cảnh báo đúng câu này («NaN slips straight through the store's 2..200 clamp and blanks the
 *   scale») nhưng cách chữa lúc ấy chỉ bịt MỘT người gọi (`zoomToFitSpan` trả null). Hai cửa còn
 *   mở: thanh trượt zoom (`parseInt(e.target.value, 10)` — `parseInt('')` là NaN) và bất cứ người
 *   gọi nào sau này. Và NaN vào rồi thì KHÔNG CÓ ĐƯỜNG RA trong phiên ấy: nút +/−, con lăn và
 *   phím tắt đều tính từ `timelineZoom` hiện tại, nên NaN − 6 vẫn là NaN. Hậu quả trên màn hình:
 *   `pixelsPerSecond` NaN ⇒ mọi `left`/`width` của clip là `NaNpx` ⇒ trình duyệt bỏ qua ⇒ cả
 *   timeline dồn về mép trái, đúng hạng «app trắng màn» mà file store này sinh ra để chống.
 *   Chữa ở ĐÚNG MỘT chỗ — cái kẹp trong store, cửa duy nhất — chứ không đi vá từng người gọi.
 *
 * Chạy: npx tsx scripts/cut/verify-ca-bien.ts   (nằm trong npm run check:cut)
 */

import { useStore } from '../../src/cut/store/useStore';
import { segmentDuration, timelineEnd } from '../../src/cut/core/segmentQueries';
import { NGUON_DA_DO_SACH, TRAN_NGUON_WEB, sourceOf, tranNguon } from '../../src/cut/store/sources';
import { formatSecondsToTimecode, parseCSVLog } from '../../src/cut/services/csvService';
import { formatDuration, parseTimecode, toFFmpegTime } from '../../src/cut/core/timecode';
import { zoomToFitSpan, zoomToPixelsPerSecond } from '../../src/cut/components/Timeline/zoom';
import {
  addInsDigestOf,
  attachedAddInIds,
  countOverlaysCoveringSegment,
} from '../../src/cut/core/addInCoverage';
import { buildExportPlan, toCutTasks } from '../../src/cut/services/mediaExportService';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { ProbeResult } from '../../src/cut/core/types';
import type { OverlayItem, VideoSegment } from '../../src/cut/types';

const failures: string[] = [];
let checks = 0;
const check = (label: string, ok: boolean, detail = '') => {
  checks += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

const probeOf = (durationSec: number, startTimeSec = 0): ProbeResult => ({
  durationSec,
  startTimeSec,
  sizeBytes: 1,
  formatName: 'mov,mp4',
  bitrateBps: 0,
  streams: [],
});

const S = () => useStore.getState();
const exportSources = () => S().sources.map((e) => ({ id: e.id, ref: e.ref, probe: e.probe }));
const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/clips' };

/** Mọi số trên một clip có hữu hạn không — câu hỏi duy nhất chặn được ca «timeline trắng». */
const soLanh = (s: VideoSegment) =>
  Number.isFinite(s.startTime) && Number.isFinite(s.endTime) && Number.isFinite(s.timelineStart);

function moNguonChinh(path: string, name: string, durationSec: number): string {
  S().clearAll();
  S().setSourceRef({ path, name, sizeBytes: 1 });
  S().setProbe(probeOf(durationSec));
  S().loadSourceClip(name, durationSec);
  return S().sources[0].id;
}

function main() {
  console.log('\n═══ CA BIÊN FAST CUT: nhiều nguồn · mất file · 3 giờ · 500 clip · overlay chồng · undo · CSV 1000\n');

  // ── A · NHIỀU NGUỒN CÙNG LÚC — HAI ĐỜI, HAI LUẬT ────────────────────────────────────────
  /* 08/09: trần 6 nguồn KHÔNG CÒN trên bản cài (đã đo trong WKWebView thật — xem đầu
     `src/cut/store/sources.ts`), nhưng bản WEB thì vẫn còn trần thật vì ở đó mỗi nguồn là một
     objectURL per-file. Nên mục này nay hỏi HAI câu chứ không một.

     VÌ SAO PHẢI DỰNG CẢ ĐỜI «BẢN CÀI» Ở ĐÂY. Gate chạy dưới `tsx`, không có `window`, nên
     `tranNguon()` tự nhiên trả nhánh WEB. Để nguyên thế thì luật của ĐỜI BOSS THẬT SỰ DÙNG
     không có một cổng nào canh — cổng vẫn xanh y như cũ trong khi mã đã đổi hẳn. Gắn
     `__TAURI_INTERNALS__` vào `globalThis.window` là đúng cái mà `isTauri()` đọc, nên đây là
     cùng một công tắc mà bản thật bật, không phải một bản chép. */
  console.log('─── A1. bản WEB: trần cứng còn nguyên (nguồn thứ 7 bị từ chối)');
  moNguonChinh('/tmp/n0.mp4', 'n0.mp4', 60);
  let choiThu7 = false;
  for (let i = 1; i < 8; i += 1) {
    const id = S().addSourceEntry({ path: `/tmp/n${i}.mp4`, name: `n${i}.mp4`, sizeBytes: 1 });
    if (id === null) {
      choiThu7 = true;
      continue;
    }
    S().loadSourceClip(`n${i}.mp4`, 60, { append: true, sourceId: id });
    S().updateSourceMedia(id, { probe: probeOf(60, i * 0.05) });
  }
  check('bản web: tranNguon() là một số HỮU HẠN', Number.isFinite(tranNguon()), `${tranNguon()}`);
  check(`đúng ${TRAN_NGUON_WEB} nguồn được nhận`, S().sources.length === TRAN_NGUON_WEB, `${S().sources.length}`);
  check('nguồn thứ 7 bị TỪ CHỐI bằng null (không im lặng nuốt)', choiThu7);
  check('mỗi nguồn một thanh trên track', S().segments.filter((s) => s.isSource).length === TRAN_NGUON_WEB);
  check(
    'các thanh nối đuôi nhau, không chồng lên nhau',
    S().segments.filter((s) => s.isSource).every((s, i, a) => i === 0 || s.timelineStart >= timelineEnd(a[i - 1]) - 1e-6),
    S().segments.filter((s) => s.isSource).map((s) => s.timelineStart).join(','),
  );

  // Cắt một clip trên TỪNG nguồn rồi hỏi exporter: clip nào đi với file nào.
  for (const bar of S().segments.filter((s) => s.isSource)) {
    S().splitSegmentAt(bar.id, bar.timelineStart + 30);
  }
  const tasks = toCutTasks(
    buildExportPlan({
      segments: S().segments,
      settings,
      sourceName: 'n0.mp4',
      sourceDurationSec: 60,
      sources: exportSources(),
    }),
  );
  /* Bất biến chết người của multi-source: mỗi task phải trỏ ĐÚNG file của clip nó. Trỏ nhầm là
     «đúng tên, sai footage» — chính sự cố 31 file mà cả app này sinh ra để chống. */
  const duongDanTheoClip = S().segments
    .filter((s) => !s.isSource)
    .map((s) => sourceOf(S().sources, s)!.ref.path);
  const duongDanTheoTask = tasks.map((t) => t.inputPath ?? '/tmp/n0.mp4');
  /* Một nhát cắt giữa thanh master biến nó thành HAI clip thật (không phải một clip + một thanh
     còn lại) — nên sáu nguồn cho mười hai task, hai cho mỗi file. */
  check(
    `${TRAN_NGUON_WEB} nhát cắt trên ${TRAN_NGUON_WEB} nguồn ⇒ ${TRAN_NGUON_WEB * 2} task`,
    tasks.length === TRAN_NGUON_WEB * 2,
    `${tasks.length}`,
  );
  check(
    'mỗi task cắt ĐÚNG file của clip nó (không clip nào bị cắt từ file nguồn khác)',
    duongDanTheoTask.length === duongDanTheoClip.length &&
      duongDanTheoTask.every((p, i) => p === duongDanTheoClip[i]),
    `task=${duongDanTheoTask.join(',')} clip=${duongDanTheoClip.join(',')}`,
  );
  check(
    'sáu đường dẫn khác nhau — không có hai clip dùng chung một file',
    new Set(duongDanTheoTask).size === TRAN_NGUON_WEB,
    duongDanTheoTask.join(','),
  );

  // ── A2 · BẢN CÀI: KHÔNG CÒN TRẦN CỨNG ───────────────────────────────────────────────────
  console.log(`\n─── A2. bản CÀI: không còn trần cứng (nạp ${NGUON_DA_DO_SACH} nguồn, vùng đã đo sạch)`);
  const idNguonChinh = moNguonChinh('/tmp/d0.mp4', 'd0.mp4', 60);
  const cuaSoGoc = (globalThis as { window?: unknown }).window;
  /* Đối chứng ÂM trước khi bật: chưa gắn công tắc thì trần phải còn hữu hạn. Không có phép này
     thì một `tranNguon()` lỡ tay trả `Infinity` ở MỌI đời vẫn làm cả mục A2 xanh. */
  check('trước khi bật công tắc desktop: trần vẫn hữu hạn (đối chứng âm)', Number.isFinite(tranNguon()));
  (globalThis as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
  try {
    check('bản cài: tranNguon() KHÔNG còn hữu hạn', tranNguon() === Number.POSITIVE_INFINITY, `${tranNguon()}`);
    let choiLan = 0;
    for (let i = 1; i < NGUON_DA_DO_SACH; i += 1) {
      const id = S().addSourceEntry({ path: `/tmp/d${i}.mp4`, name: `d${i}.mp4`, sizeBytes: 1 });
      if (id === null) {
        choiLan += 1;
        continue;
      }
      S().loadSourceClip(`d${i}.mp4`, 60, { append: true, sourceId: id });
      S().updateSourceMedia(id, { probe: probeOf(60, i * 0.01) });
    }
    check(`không nguồn nào bị từ chối (từ chối ${choiLan} lần)`, choiLan === 0);
    check(`đủ ${NGUON_DA_DO_SACH} nguồn trong store`, S().sources.length === NGUON_DA_DO_SACH, `${S().sources.length}`);
    check(`đủ ${NGUON_DA_DO_SACH} thanh nguồn trên track`,
      S().segments.filter((s) => s.isSource).length === NGUON_DA_DO_SACH,
      `${S().segments.filter((s) => s.isSource).length}`);
    check('mọi số trên mọi thanh đều hữu hạn (không thanh nào thành NaN ở số nguồn lớn)',
      S().segments.every(soLanh));
    check('nguồn CHÍNH vẫn là nguồn đầu — clip cũ không bị đổi chủ',
      S().sources[0].id === idNguonChinh);
    /* Bất biến «đúng tên, đúng footage» phải sống ở 48 nguồn y như ở 6 — đây là câu hỏi thật sự
       đáng sợ khi bỏ trần, không phải câu «có nạp nổi không». */
    const taskD = toCutTasks(buildExportPlan({
      segments: S().segments,
      settings,
      sourceName: 'd0.mp4',
      sourceDurationSec: 60,
      sources: exportSources(),
    }));
    const clipD = S().segments.filter((s) => !s.isSource).map((s) => sourceOf(S().sources, s)!.ref.path);
    for (const bar of S().segments.filter((s) => s.isSource)) S().splitSegmentAt(bar.id, bar.timelineStart + 30);
    const taskD2 = toCutTasks(buildExportPlan({
      segments: S().segments,
      settings,
      sourceName: 'd0.mp4',
      sourceDurationSec: 60,
      sources: exportSources(),
    }));
    const clipD2 = S().segments.filter((s) => !s.isSource).map((s) => sourceOf(S().sources, s)!.ref.path);
    check(`${NGUON_DA_DO_SACH} nhát cắt trên ${NGUON_DA_DO_SACH} nguồn ⇒ ${NGUON_DA_DO_SACH * 2} task`,
      taskD2.length === NGUON_DA_DO_SACH * 2, `${taskD.length} → ${taskD2.length}`);
    check('mỗi task vẫn cắt ĐÚNG file của clip nó ở 48 nguồn',
      taskD2.map((t) => t.inputPath ?? '/tmp/d0.mp4').every((p, i) => p === clipD2[i]),
      `${taskD2.length} task · ${clipD.length}→${clipD2.length} clip`);
    check(`${NGUON_DA_DO_SACH} đường dẫn khác nhau — không hai clip nào dùng chung một file`,
      new Set(taskD2.map((t) => t.inputPath)).size === NGUON_DA_DO_SACH,
      `${new Set(taskD2.map((t) => t.inputPath)).size}`);
  } finally {
    if (cuaSoGoc === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = cuaSoGoc;
  }
  check('công tắc desktop đã được gỡ lại (mục sau không thừa hưởng đời giả)',
    Number.isFinite(tranNguon()), `${tranNguon()}`);

  // ── B · UNDO SAU KHI XOÁ NGUỒN ──────────────────────────────────────────────────────────
  console.log('\n─── B. undo sau khi xoá nguồn (dây chuyền, không chỉ một bước)');
  const idA = moNguonChinh('/tmp/A.mp4', 'A.mp4', 100);
  const idB = S().addSourceEntry({ path: '/tmp/B.mov', name: 'B.mov', sizeBytes: 2 })!;
  S().loadSourceClip('B.mov', 60, { append: true, sourceId: idB });
  S().updateSourceMedia(idB, { probe: probeOf(60, 0.2) });
  S().splitSegmentAt(S().segments.find((s) => s.isSource && !s.sourceId)!.id, 40);
  S().splitSegmentAt(S().segments.find((s) => s.isSource && s.sourceId === idB)!.id, 130);
  const clipBTruoc = S().segments.filter((s) => s.sourceId === idB).map((s) => s.id).sort();
  check('bàn dựng xong: 2 clip trên nguồn B', clipBTruoc.length === 2, `${clipBTruoc.length}`);

  check(
    'gỡ nguồn còn clip ⇒ TỪ CHỐI, và nói đúng số clip đang vướng',
    (() => {
      const r = S().removeSource(idB);
      return r.removed === false && r.clipCount === 2;
    })(),
  );
  /* ĐỔI CỬA 28/08 (mũi FC-STATE, vấn đề 3+4): «XOÁ CLIP = XOÁ KHỎI DỰ ÁN». `deleteSegment` tự gỡ
     nguồn khi nó mất segment cuối, nên không còn phải bấm GỠ sau khi dọn clip — và vì việc gỡ nằm
     TRONG cùng mục lịch sử «Delete clip», dây chuyền undo ngắn đi ĐÚNG MỘT NẤC. Bất biến mà mục B
     này canh (undo phải trả clip VÀ nguồn, clip không được mồ côi) không đổi một chữ. */
  const clipsB = S().segments.filter((x) => x.sourceId === idB);
  S().deleteSegment(clipsB[0].id);
  check('xoá 1 trong 2 clip B ⇒ nguồn B còn nguyên (chưa ai bảo bỏ video)', S().sources.some((e) => e.id === idB));
  S().deleteSegment(clipsB[1].id);
  check('xoá clip CUỐI ⇒ nguồn B tự rời danh sách', S().sources.some((e) => e.id === idB) === false);

  S().undo();
  check('⌘Z một lần ⇒ nguồn B sống lại trong danh sách', S().sources.some((e) => e.id === idB));
  S().undo();
  const clipBSau = S().segments.filter((s) => s.sourceId === idB).map((s) => s.id).sort();
  check('⌘Z tiếp ⇒ đủ 2 clip của B sống lại, đúng id cũ', clipBSau.join(',') === clipBTruoc.join(','),
    `${clipBSau.join(',')} vs ${clipBTruoc.join(',')}`);
  /* Câu hỏi thật sự nguy hiểm: clip sống lại có TRỎ ĐÚNG nguồn không, hay `sourceOf` đang lặng lẽ
     fallback về nguồn chính? Fallback ở đây = clip B bị cắt từ file A với timecode của B. */
  check(
    'clip sống lại trỏ đúng nguồn B — KHÔNG rơi về nguồn chính',
    clipBSau.length === 2 &&
      S().segments.filter((s) => s.sourceId === idB).every((s) => sourceOf(S().sources, s)?.id === idB),
  );
  check('nguồn chính vẫn nguyên vẹn suốt dây chuyền undo', S().sources[0].id === idA);

  // ── C · NGUỒN MẤT FILE GIỮA CHỪNG ───────────────────────────────────────────────────────
  console.log('\n─── C. nguồn mất file giữa chừng (probe và URL biến mất)');
  S().updateSourceMedia(idB, { probe: null, url: null });
  const tasksMat = toCutTasks(
    buildExportPlan({
      segments: S().segments,
      settings,
      sourceName: 'A.mp4',
      sourceDurationSec: 100,
      sources: exportSources(),
    }),
  );
  const cuaB = tasksMat.filter((t) => t.inputPath === '/tmp/B.mov');
  check('mất probe KHÔNG làm clip của B đổi sang file A', cuaB.length === 2, `${cuaB.length} task trỏ B`);
  check(
    'không task nào mang đường dẫn rỗng / undefined giả làm nguồn chính',
    tasksMat.every((t) => t.inputPath === undefined || (typeof t.inputPath === 'string' && t.inputPath.length > 0)),
    JSON.stringify(tasksMat.map((t) => t.inputPath)),
  );
  check('mọi số trên track vẫn hữu hạn sau khi mất probe', S().segments.every(soLanh));

  // ── D · CLIP 3 GIỜ ──────────────────────────────────────────────────────────────────────
  console.log('\n─── D. master 3 giờ');
  const BA_GIO = 3 * 3600;
  moNguonChinh('/tmp/dai.mp4', 'dai.mp4', BA_GIO);
  S().splitSegmentAt(S().segments[0].id, BA_GIO / 2);
  const haiNua = S().segments;
  check('cắt đôi ⇒ hai clip 1h30 khít nhau', haiNua.length === 2 && haiNua.every((s) => segmentDuration(s) === BA_GIO / 2));
  check('không clip nào mang NaN/Infinity', haiNua.every(soLanh));
  check('đuôi cuối đúng bằng độ dài master', timelineEnd(haiNua[1]) === BA_GIO, `${timelineEnd(haiNua[1])}`);
  check('timecode 3 giờ đi và về không lệch một giây', parseTimecode(formatSecondsToTimecode(BA_GIO)) === BA_GIO,
    `${formatSecondsToTimecode(BA_GIO)} → ${parseTimecode(formatSecondsToTimecode(BA_GIO))}`);
  check('nhãn thời lượng đọc được ở thang giờ', formatDuration(BA_GIO) === '3h 0m', formatDuration(BA_GIO));
  check('giây gửi cho ffmpeg giữ đủ mili-giây ở thang 3 giờ', toFFmpegTime(10799.456) === '10799.456', toFFmpegTime(10799.456));

  /* Master phân mảnh (`-movflags frag_keyframe+empty_moov`) báo `Infinity` — chính hình dạng đã
     làm trắng app một lần. Hợp đồng của `setProbe` KHÔNG phải «về 0» mà là «gương không bao giờ
     mang số bẩn»: một số đo hỏng GIỮ NGUYÊN con số hợp lệ đang có (phần tử `<video>` thường đo
     được đúng khi ffprobe chịu thua), và chỉ khi chưa có số nào thì mới là 0. Hai vế, hai phép. */
  S().setProbe(probeOf(Infinity));
  check('probe Infinity ⇒ gương giữ số ĐO ĐƯỢC trước đó, không nhận Infinity',
    S().videoDuration === BA_GIO, `${S().videoDuration}`);
  S().setProbe(probeOf(NaN));
  check('probe NaN ⇒ gương vẫn là số hữu hạn', Number.isFinite(S().videoDuration), `${S().videoDuration}`);
  check('probe hỏng vẫn được CẤT (màn hình còn đọc được codec/khổ hình)', S().probe !== null);
  moNguonChinh('/tmp/frag.mp4', 'frag.mp4', BA_GIO);
  useStore.setState({ videoDuration: 0, probe: null });
  S().setProbe(probeOf(Infinity));
  check('nguồn CHƯA có số đo nào mà probe hỏng ⇒ gương là 0, không phải Infinity',
    S().videoDuration === 0, `${S().videoDuration}`);
  S().setProbe(probeOf(BA_GIO));

  /* Kẹp zoom là CỬA DUY NHẤT, nên nó phải kín với cả ba loại số bẩn. Xem lỗi đã bắt ở đầu file. */
  S().setTimelineZoom(-16);
  check('zoom âm bị kẹp về sàn 2', S().timelineZoom === 2, `${S().timelineZoom}`);
  S().setTimelineZoom(9999);
  check('zoom vượt trần bị kẹp về 200', S().timelineZoom === 200, `${S().timelineZoom}`);
  S().setTimelineZoom(120);
  S().setTimelineZoom(Number.NaN);
  check('zoom NaN KHÔNG được ghi vào store (Math.min/max không kẹp NaN)', Number.isFinite(S().timelineZoom),
    `timelineZoom = ${S().timelineZoom} ⇒ mọi left/width của clip thành NaNpx, timeline dồn về mép trái`);
  check('zoom NaN ⇒ ĐỨNG YÊN ở mức đang xem, không giật về mặc định', S().timelineZoom === 120, `${S().timelineZoom}`);
  S().setTimelineZoom(Infinity);
  check('zoom Infinity bị kẹp về 200', S().timelineZoom === 200, `${S().timelineZoom}`);
  S().setTimelineZoom(40);
  check('mọi pps suy ra từ zoom hợp lệ đều là số dương hữu hạn',
    [2, 40, 200].every((z) => { const p = zoomToPixelsPerSecond(z); return Number.isFinite(p) && p > 0; }));
  check('zoom-to-fit từ chối bằng null thay vì trả số bẩn cho ba đầu vào hỏng',
    zoomToFitSpan(1400, Infinity) === null && zoomToFitSpan(0, BA_GIO) === null && zoomToFitSpan(1400, 0) === null);

  // ── E · TIMELINE 500 CLIP ───────────────────────────────────────────────────────────────
  console.log('\n─── E. timeline 500 clip');
  const sid = moNguonChinh('/tmp/p.mp4', 'p.mp4', 3000);
  /* Xếp NGƯỢC có chủ ý: `timelineStart` giảm dần trong khi `startTime` tăng dần. Đó là hình mà
     kéo-thả khi MAGNET tắt tạo ra, và là hình duy nhất phân biệt được «thứ tự mảng» với «thứ tự
     timeline» — hai thứ mà `packTimeline` phải hoà giải mà KHÔNG đụng một điểm cắt nào. */
  const lo500: VideoSegment[] = Array.from({ length: 500 }, (_, i) => ({
    id: `p${i}`,
    tag: `P${i}`,
    startTime: i * 4,
    endTime: i * 4 + 4,
    timelineStart: (499 - i) * 7,
    isRetained: true,
    sourceId: sid,
    overlayIds: [],
    musicIds: [],
  }));
  const catGocTheoId = new Map(lo500.map((s) => [s.id, s.startTime] as const));
  useStore.setState({ segments: lo500, mainTrackMagnet: false, undoStack: [], redoStack: [] });
  S().toggleMainTrackMagnet();
  const daDon = S().segments;
  check('dồn 500 clip ⇒ vẫn đủ 500, không trùng id', daDon.length === 500 && new Set(daDon.map((s) => s.id)).size === 500);
  check('sau khi dồn: thứ tự mảng = thứ tự timeline', daDon.every((s, i) => i === 0 || daDon[i - 1].timelineStart <= s.timelineStart));
  check('sau khi dồn: khít, không khe không chồng',
    daDon.every((s, i) => i === 0 || Math.abs(s.timelineStart - timelineEnd(daDon[i - 1])) < 1e-6));
  check('ĐIỂM CẮT của từng clip KHÔNG bị dồn viết lại — bất biến số 1 của store',
    daDon.every((s) => catGocTheoId.get(s.id) === s.startTime));
  S().splitSegmentAt('p250', daDon.find((s) => s.id === 'p250')!.timelineStart + 2);
  check('cắt một nhát giữa 500 clip ⇒ 501', S().segments.length === 501, `${S().segments.length}`);
  S().deleteSegment('p100');
  check('xoá một clip ⇒ 500', S().segments.length === 500, `${S().segments.length}`);
  S().undo();
  S().undo();
  check('⌘Z hai lần ⇒ về đúng 500 clip ban đầu', S().segments.length === 500, `${S().segments.length}`);
  check('⌘Z không làm hỏng điểm cắt của clip nào', S().segments.every((s) => catGocTheoId.get(s.id) === s.startTime));
  S().redo();
  S().redo();
  check('⌘⇧Z hai lần ⇒ trở lại đúng trạng thái đã hoàn tác', S().segments.length === 500 && !S().segments.some((s) => s.id === 'p100'));

  // ── F · OVERLAY CHỒNG NHAU ──────────────────────────────────────────────────────────────
  console.log('\n─── F. mười hai overlay chồng nhau trên một clip');
  moNguonChinh('/tmp/o.mp4', 'o.mp4', 100);
  S().splitSegmentAt(S().segments[0].id, 50);
  const clip1 = S().segments[0].id;
  for (let i = 0; i < 12; i += 1) {
    const ov: OverlayItem = {
      id: `ov${i}`,
      type: 'text',
      startTime: 0,
      duration: 100,
      positionX: 50,
      positionY: 50,
      opacity: 1,
      text: `T${i}`,
      fontSize: 24,
    };
    S().addOverlay(ov);
    S().attachOverlayToSegment(clip1, ov.id);
  }
  const seg1 = () => S().segments.find((s) => s.id === clip1)!;
  check('cả 12 overlay chồng nhau đều được đếm là SẼ NUNG (không cái nào bị nuốt)',
    countOverlaysCoveringSegment(seg1(), S().segments, S().overlays) === 12,
    `${countOverlaysCoveringSegment(seg1(), S().segments, S().overlays)}`);
  const digest = () => addInsDigestOf(seg1(), attachedAddInIds(S().segments), S().overlays, S().musicTracks).overlays;
  const truocSua = digest();
  S().updateOverlay('ov7', { text: 'DA SUA' });
  check('sửa chữ của MỘT overlay trong đống ⇒ con dấu clip đổi (RENDER pass 2 thấy stale)',
    digest() !== truocSua);
  const sauSua = digest();
  S().updateOverlay('ov3', { positionX: 10 });
  check('dời vị trí một overlay khác ⇒ con dấu lại đổi', digest() !== sauSua);
  /* Overlay chữ RỖNG không nung được gì — đếm nó là badge ENC nói dối và ép clip rời stream-copy
     vô cớ. Cửa này nằm chung một chỗ với exporter (`countOverlaysCoveringSegment`). */
  S().updateOverlay('ov5', { text: '   ' });
  check('overlay chữ rỗng bị loại khỏi phép đếm ⇒ còn 11',
    countOverlaysCoveringSegment(seg1(), S().segments, S().overlays) === 11,
    `${countOverlaysCoveringSegment(seg1(), S().segments, S().overlays)}`);
  S().deleteOverlay('ov0');
  check('xoá một overlay ⇒ nó rời khỏi overlayIds của clip, không để lại vết ép re-encode',
    (seg1().overlayIds ?? []).includes('ov0') === false);

  // ── G · CSV 1000 DÒNG ───────────────────────────────────────────────────────────────────
  console.log('\n─── G. nhật ký quay 1000 dòng');
  moNguonChinh('/tmp/csv.mp4', 'csv.mp4', 4000);
  const tc = (s: number) =>
    `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const dong = [',LO_1000,,,,', 'START,END,PART,PRODUCT,DETAIl INFOR,File Name'];
  for (let i = 0; i < 1000; i += 1) {
    dong.push(`${tc(i * 3)},${tc(i * 3 + 2)},Canh ${i + 1},SP${i % 7},ghi chu ${i},LO_1000 Canh ${i + 1}`);
  }
  const rep = parseCSVLog(dong.join('\n'));
  check('đọc đủ 1000 dòng, không dòng nào bị bỏ im lặng', rep.segments.length === 1000 && rep.skipped.length === 0,
    `${rep.segments.length} clip, ${rep.skipped.length} bỏ`);
  check('mọi clip từ log đều mang số hữu hạn', rep.segments.every(soLanh));
  check('không trùng id trong 1000 clip', new Set(rep.segments.map((s) => s.id)).size === 1000);
  const truocNhap = S().segments.length;
  check('nhập log 1000 dòng được nhận', S().applyCsvImport(rep, 'lo-1000.csv') === true);
  check('store nhận đủ 1000 clip', S().segments.length === 1000, `${S().segments.length}`);
  check('tên log được ghi lại để báo cáo nói đúng nó đang nói về gì', S().csvFileName === 'lo-1000.csv');
  S().undo();
  check('⌘Z sau khi nhập log ⇒ về đúng track trước đó', S().segments.length === truocNhap, `${S().segments.length}`);
  check('⌘Z cũng xoá hồ sơ của log đã hoàn tác (không để PipelineBar khoe một log không còn)',
    S().csvFileName === '', JSON.stringify(S().csvFileName));

  /* Log của MỘT file không áp được lên timeline nhiều nguồn — chốt cuối nằm ở store, không chỉ ở
     màn hình (lệnh gốc c). Đặt ở đây vì nó là ca biên «6 nguồn» gặp ca biên «CSV». */
  S().redo();
  S().addSourceEntry({ path: '/tmp/them.mp4', name: 'them.mp4', sizeBytes: 1 });
  check('mở nguồn thứ hai ⇒ store TỪ CHỐI nhập log mới', S().applyCsvImport(rep, 'lo-1000.csv') === false);

  console.log('');
  if (failures.length > 0) {
    console.log(`✗ TRƯỢT — ${checks - failures.length}/${checks} phép thử`);
    for (const f of failures) console.log(`   · ${f}`);
    process.exitCode = 1;
    return;
  }
  console.log(`✓ ĐẠT — ${checks}/${checks} phép thử: bảy ca biên không làm mất, không làm lệch, không làm bẩn số nào.`);
}

main();
