/**
 * FILE DỰ ÁN FAST CUT `.fastcut.json` — lưu cut list đang làm dở ra MỘT file, mai mở làm tiếp.
 *
 * Thêm 15/08 cho app gộp. Bản FastCut độc lập giữ cut list CHỈ trong bộ nhớ (HANDOVER: RG-22 /
 * SM-14, «needs a real project format, not a settings blob» — `settingsService.ts`); Retouch thì có
 * `lib/projectFile.ts`. Một app mà một nửa lưu được, nửa kia tắt là mất 34 dòng vừa soát tay, là
 * app «giật» đúng chỗ đau nhất. File này là nửa còn thiếu, và nó theo đúng dáng của bản Retouch:
 * JSON một file, có `version`, kiểm hình dạng lúc mở, từ chối bằng LỜI (toast) chứ không bằng một
 * màn trắng.
 *
 * ==========================================================================================
 * ĐỊNH DẠNG: JSON MỘT FILE
 * ==========================================================================================
 *   { format: 'fastcut-project', version: 1, savedAt, appVersion,
 *     source: {path, name, sizeBytes} | null, csvFileName,
 *     segments, overlays, musicTracks, cutSettings, autoSnapping, mainTrackMagnet }
 *
 * `segments` / `overlays` / `musicTracks` là ĐÚNG mảng của `useStore` — không phát minh schema thứ
 * hai (cùng lý do Retouch ghi ở đầu `lib/projectFile.ts`: hai schema cho một tấm thiết kế là hai
 * chỗ phải sửa, và chỗ bị quên là chỗ mở file cũ ra thiếu layer). Chỉ MỘT phép biến đổi lúc lưu:
 * mọi URL xem trước sống theo phiên (`blob:` của bản web) bị bỏ — chúng chết khi tắt tab, và mở
 * lại thì `sourcePath` (đường dẫn thật, desktop) là thứ dựng lại được URL.
 *
 * `cutSettings` GHI CẢ `mode` (copy/precise) — cố ý, và ngược với `settingsService.ts` là cố ý:
 * bên đó `mode` không được lưu vì frame-exact «là tính chất của MỘT việc, không phải của studio»
 * (33 s so với 56 phút). Chính vì là tính chất của một việc nên nó thuộc về FILE DỰ ÁN của việc
 * ấy — mở lại dự án hôm qua thì clip nào cần cắt chính xác vẫn cần. Nó KHÔNG rò sang mặc định máy:
 * host tự lưu thiết lập qua `saveSettings`, hàm ấy vẫn bỏ `mode`.
 *
 * KHÔNG lưu: undo/redo (mở file là một điểm bắt đầu mới, ngăn xếp được xoá), `cutFingerprints` /
 * `cutCompletedAt` / `renderJobs` (nói về những file ĐÃ ghi trong một phiên khác — mở lại mà còn
 * «31/31 DONE» là hộp render nói dối), `issues` / `skippedRows` (báo cáo của lần nhập log, không
 * phải của cut list), lựa chọn / zoom / kéo (UI của phiên).
 *
 * MỞ LẠI đi đúng các bước `useLoadSource` đi sau khi chọn video (thanh nguồn lên track TRƯỚC probe,
 * `setVideoSource` rồi `setSourceRef` rồi `setProbe`) — chép ở `restoreSource` dưới đây thay vì
 * sửa hook ấy, để hành vi LOAD_VIDEO không đổi một dòng. Nguồn không còn ở chỗ cũ thì cut list VẪN
 * được phục hồi và một toast cảnh báo chỉ đúng đường dẫn — người dùng bấm LOAD_VIDEO chọn lại.
 */

import { useStore } from '../store/useStore';
import {
  engine,
  isDesktop,
  nativeFfmpegStatus,
  pickProjectFile,
  readTextFile,
  sourcePlaybackUrl,
} from '../engine';
import type { SourceRef } from '../engine';
import { isBatchRunning, saveTextFile } from './mediaExportService';
import { ffmpegMissingMessage } from '../hooks/useRenderBlockedReason';
import { notify } from '../host';
import { getLang, translate } from '../../lib/i18n';
import { moiNoiLaiNeuThieu } from './noiLaiService';

/** Đuôi file dự án. Hộp chọn của Rust lọc theo `json` (đuôi cuối) — xem `pick_project_file`. */
export { PROJECT_EXTENSION, PROJECT_DOT_EXT } from './projectSchema';


/* Phần THUẦN của schema (parse/build/kiểm hình dạng) sống ở `projectSchema.ts` — tách để gate
   node gọi được bản thật mà không kéo theo host store (xem docstring bên ấy). Re-export để mọi
   người gọi cũ (sessionAutosave, header) giữ nguyên đường import. */
export {
  buildProjectDocument,
  parseProjectDocument,
  projectClipCount,
  ProjectFormatError,
} from './projectSchema';
export type { FastCutProject, ProjectSource, ProjectSnapshot } from './projectSchema';
import {
  buildProjectDocument,
  clipCount,
  cuuDuAn,
  isWebSentinel,
  parseProjectDocument,
  goiTenFileDuAn,
  PROJECT_DOT_EXT,
  ProjectFormatError,
  tenBanCuu,
} from './projectSchema';
import type { FastCutProject, ProjectSnapshot } from './projectSchema';


function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return translate(getLang(), 'unknown error');
}

/** Tên file gợi ý trong hộp lưu: theo tên video (bỏ đuôi), rồi tên log, rồi một tên chung. */
export function suggestProjectFileName(
  state: Pick<ProjectSnapshot, 'sourceRef' | 'csvFileName'> & { duAnNangCapTu?: number },
): string {
  // Hàm thuần ở `projectSchema.goiTenFileDuAn` — gate gọi được mà không kéo host store.
  return goiTenFileDuAn(state.sourceRef?.name || state.csvFileName || '', state.duAnNangCapTu);
}

/** Đang mở/lưu thì không mở/lưu chồng — hai hộp thoại cùng lúc là một hộp bị kẹt sau hộp kia. */
let busy = false;

/**
 * LƯU DỰ ÁN — nút Save trên header và ⌘S. Tự thông báo qua toast; không ném lỗi ra ngoài.
 *
 * Desktop: `saveTextFile` → Rust `save_text_file` với hộp lưu (đóng hộp = «huỷ», không phải lỗi).
 * Web: cùng hàm ấy tải file xuống Downloads — trình duyệt không cho ghi đè tại chỗ.
 */
export async function saveProject(): Promise<void> {
  if (busy) return;
  const state = useStore.getState();

  // Không có gì để lưu thì nói vậy, đừng ghi một file rỗng mà người dùng tưởng là dự án.
  if (!state.sourceRef && state.segments.length === 0 && state.overlays.length === 0 && state.musicTracks.length === 0) {
    notify('warn', translate(getLang(), 'Nothing to save yet - load a video or import a log first.'));
    return;
  }

  busy = true;
  try {
    const doc = buildProjectDocument(state);
    const fileName = suggestProjectFileName(state);
    const outcome = await saveTextFile(JSON.stringify(doc, null, 2), fileName, {
      mimeType: 'application/json;charset=utf-8',
    });

    switch (outcome.status) {
      case 'saved':
        notify('info', translate(getLang(), 'Project saved to {path}', { path: outcome.path }));
        return;
      case 'downloaded':
        notify('info', translate(getLang(), 'Project {name} was downloaded by the browser.', { name: fileName }));
        return;
      case 'cancelled':
        return; // Đóng hộp lưu là một quyết định, không phải lỗi — im lặng như Retouch.
      case 'failed':
        notify('error', translate(getLang(), 'Could not save the project: {error}', { error: outcome.reason }));
        return;
    }
  } catch (error) {
    notify('error', translate(getLang(), 'Could not save the project: {error}', { error: describeError(error) }));
  } finally {
    busy = false;
  }
}


/* ================================================================================================
 * MỞ
 * ============================================================================================== */

/**
 * Dựng lại URL xem trước của overlay/nhạc từ `sourcePath` (desktop: `asset://` qua
 * `convertFileSrc`). File đã mất thì `<img>`/`<audio>` báo lỗi tại chỗ như mọi asset hỏng khác —
 * còn xuất thì `mediaExportService` đã tự kiểm `sourcePath` trước khi đốt vào clip.
 */
async function reviveUrls(doc: FastCutProject): Promise<Pick<FastCutProject, 'overlays' | 'musicTracks'>> {
  if (!isDesktop) return { overlays: doc.overlays, musicTracks: doc.musicTracks };

  const urlFor = async (path: string | undefined): Promise<string | null> => {
    if (!path || isWebSentinel(path)) return null;
    return sourcePlaybackUrl({ path, name: '', sizeBytes: 0 }).catch(() => null);
  };

  const overlays = await Promise.all(
    doc.overlays.map(async (ov) => {
      // Chữ và lớp hiệu chỉnh không mang file nào — không có gì để dựng URL phát.
      if (ov.type === 'text' || ov.type === 'adjust') return ov;
      const url = await urlFor(ov.sourcePath);
      return url ? { ...ov, contentUrl: url } : ov;
    }),
  );
  const musicTracks = await Promise.all(
    doc.musicTracks.map(async (m) => {
      const url = await urlFor(m.sourcePath);
      return url ? { ...m, audioUrl: url } : m;
    }),
  );
  return { overlays, musicTracks };
}

/**
 * Nạp lại video nguồn — CÙNG các bước `useLoadSource.loadSource` đi sau khi hộp chọn trả về, theo
 * cùng thứ tự (thanh nguồn/cut list đã trên track TRƯỚC probe; `setVideoSource` xoá `probe` nên
 * probe mới phải đặt SAU nó). Trả về việc nguồn có đọc được không, để người gọi chọn câu toast.
 */
async function restoreSource(source: SourceRef): Promise<'ok' | 'missing' | 'no-ffmpeg'> {
  const store = useStore.getState();
  store.setVideoSource('', source.name, 0);
  store.setSourceRef(source);
  store.proposeOutputDir(source.path);

  const [url, probeResult] = await Promise.all([
    sourcePlaybackUrl(source).catch(() => null),
    engine.probe(source).catch(() => null),
  ]);

  const after = useStore.getState();
  after.setVideoSource(url ?? '', source.name, probeResult?.durationSec ?? 0);
  after.setSourceRef(source);
  after.setProbe(probeResult);
  if (probeResult?.durationSec) after.updateSourceClipDuration(probeResult.durationSec);

  if (probeResult) return 'ok';
  // Trên desktop `convertFileSrc` LUÔN trả một URL, kể cả cho file không tồn tại — nên `url` không
  // nói được file còn hay mất. Probe hỏng thì hoặc file mất, hoặc không có FFmpeg; hỏi FFmpeg trước
  // khi viết một câu đổ lỗi cho video (cùng lẽ với `useLoadSource`).
  if (isDesktop) {
    try {
      const status = await nativeFfmpegStatus();
      after.setFfmpegAvailable(status.ok);
      if (!status.ok) return 'no-ffmpeg';
    } catch {
      after.setFfmpegAvailable(false);
      return 'no-ffmpeg';
    }
  }
  return 'missing';
}

/**
 * ÁP một tài liệu đã kiểm lên store — phần thân dùng chung của nút Open và của khôi phục phiên
 * tự lưu (`services/sessionAutosave.ts`, 18/08). Tách ra để hai đường vào là MỘT hành vi: cùng
 * clearAll, cùng cách áp thiết lập, cùng nhịp `restoreSource` — lệch nhau là dự án mở tay và
 * phiên khôi phục cư xử khác nhau mà không ai biết vì sao. KHÔNG toast — mỗi người gọi tự chọn
 * câu chữ («Project opened» ≠ «Last session restored»); trả outcome để họ chọn đúng câu.
 *
 * `treatOutputDirAsProposal`: nút Open để true — thư mục của một file `.fastcut.json` có thể chép
 * từ máy khác, không được RÒ thành mặc định studio (host tự lưu thiết lập sẽ bỏ nó). Khôi phục
 * phiên để false: phiên do CHÍNH máy này ghi ~1 s trước khi tắt, thư mục trong đó là thứ người
 * dùng đã CHỌN — đánh dấu «đề xuất» sẽ làm host ghi '' đè lên mặc định studio đang lưu.
 */
export async function applyProjectDocument(
  doc: FastCutProject,
  { treatOutputDirAsProposal = true }: { treatOutputDirAsProposal?: boolean } = {},
): Promise<'ok' | 'missing' | 'no-ffmpeg' | 'no-source'> {
  const { overlays, musicTracks } = await reviveUrls(doc);
  const store = useStore.getState();

  // Xoá sạch phiên cũ TRƯỚC — `clearAll` giải phóng blob, xoá undo/redo, fingerprint, render
  // job, lựa chọn, kéo dở… đúng một chỗ, để đây không phải chép lại danh sách ấy và quên một mục.
  store.clearAll();

  // Thiết lập cắt của dự án (kể cả `mode` và thư mục xuất — xem đầu file). `setCutSettings` đồng
  // bộ `globalCutMode` + `outputDir` (coi là CHỌN, không phải đề xuất). Thư mục TRỐNG trong file
  // (dự án lưu từ bản web, hay chưa từng chọn) thì KHÔNG áp: host tự lưu thiết lập, và ghi '' đè
  // lên thư mục máy này đang nhớ là xoá mặc định của studio vì một file không có ý kiến; nếu máy
  // cũng chưa có thì `restoreSource` đề xuất `<nguồn>/clips` như LOAD_VIDEO vẫn làm.
  const { outputDir: projectOutputDir, ...restOfSettings } = doc.cutSettings;
  /* THAY chứ không TRỘN: `doc.cutSettings` là bộ ĐỦ (mặc định + những gì file mang); khoá TUỲ CHỌN
     (vắng = tắt: `haStereo`, `giu10bit`, `banDoc`…) mà file không mang phải VẮNG — `setCutSettings`
     trộn, nên mở dự án B (không khoá) sau dự án A (bật) là B thừa công tắc của A. Thư mục máy giữ nguyên. */
  useStore.setState((s) => ({ cutSettings: { ...restOfSettings, outputDir: s.cutSettings.outputDir } }));
  store.setCutSettings(projectOutputDir ? doc.cutSettings : restOfSettings);
  // Thư mục của DỰ ÁN là của dự án ấy, không phải mặc định của máy: đánh dấu «đề xuất» để host
  // KHÔNG tự lưu nó thành mặc định studio (một dự án chép từ máy khác có thể trỏ vào thư mục không
  // tồn tại ở đây). `proposeOutputDir` vẫn nhường nó vì nó không rỗng; người dùng bấm chọn thư mục
  // khác thì cờ hạ và thư mục ấy mới được nhớ.
  if (projectOutputDir && treatOutputDirAsProposal) useStore.setState({ outputDirProposed: true });
  /* Túi trường lạ đi CÙNG lượt với cờ nâng cấp: cả hai là «thông tin về file vừa mở», không về
     nội dung — `clearAll` vừa bỏ túi của dự án trước, dòng này đặt túi của dự án này (HM-KT-04). */
  useStore.setState({ duAnNangCapTu: doc.nangCapTu, truongLaDuAn: doc.truongLa });

  /* Mũi M: dựng sources[] TRƯỚC khi đặt segments — sourceId phải có entry để trỏ vào ngay từ
     render đầu tiên. Id lấy Y NGUYÊN từ file (addSourceEntry nhận id tường minh); nguồn đầu
     thành preview và gương được ghi ngay trong action ấy. */
  for (const src of doc.sources) {
    useStore
      .getState()
      .addSourceEntry(
        { path: src.path, name: src.name, sizeBytes: src.sizeBytes },
        { id: src.id },
      );
  }

  // Đặt thẳng qua `setState`, KHÔNG qua `setSegments`/`addOverlay`: những action ấy ghi lịch sử,
  // mà mở file là điểm bắt đầu mới — ngăn xếp phải rỗng, không được có một bước «undo về trống».
  useStore.setState({
    segments: doc.segments,
    overlays,
    musicTracks,
    /* HÀNG (FC-2 mũi B2) — cùng `setState` với nội dung, không một lượt riêng: đặt hàng sau một
       tick là một khung hình trong đó lớp phủ trỏ vào những hàng chưa tồn tại, và `trackCua` quy
       hết về hàng mặc định. Một khung hình ấy đủ để thước vẽ sai rồi tự sửa — người dùng thấy nó
       như một cú giật. `parseProjectDocument` đã sắp `overlays` theo đúng danh sách này. */
    tracks: doc.tracks,
    csvFileName: doc.csvFileName,
    csvImportedAt: doc.csvFileName ? Date.now() : null,
    csvGroupCount: doc.segments.filter((s) => s.isGroup).length,
    autoSnapping: doc.autoSnapping,
    mainTrackMagnet: doc.mainTrackMagnet,
    // Mở dự án 16:9 phải ra 16:9 — nửa còn lại của lỗi ② (xem `previewFraming` trong store).
    previewFraming: doc.previewFraming,
    selectedSegmentId: null,
    selectedOverlayId: null,
    selectedOverlayIds: [],
    overlaySelectionAnchorId: null,
    selectedMusicTrackId: null,
    cutConfirmed: false,
    cutCompletedAt: null,
    cutFingerprints: {},
    keyframeDrift: {},
    undoStack: [],
    redoStack: [],
    // Dòng duy nhất của bảng lịch sử phải nói đúng cái vừa xảy ra: `clearAll()` ở trên vừa đặt
    // «Clear project», mà người dùng vừa MỞ một dự án chứ không xoá gì (khoá dùng lại của nút Open).
    historyLabel: 'Open project',
  });

  if (doc.sources.length === 0) return 'no-source';

  // Nguồn CHÍNH probe trước — nó là gương, là preview, và là thứ outcome/toast nói về.
  const main = doc.sources[0];
  const outcome = await restoreSource({ path: main.path, name: main.name, sizeBytes: main.sizeBytes });

  /* Nguồn PHỤ: probe + URL tuần tự (không giẫm nhau trên đĩa), và nguồn nào mất file thì BÁO
     TỪNG NGUỒN bằng lời ngay tại đây — ngoại lệ có chủ ý của luật «apply không toast»: outcome
     trả về chỉ là MỘT chữ và nó thuộc về nguồn chính, im lặng ở đây là nguồn phụ biến mất không
     một lời cho tới lúc render fail. */
  for (const src of doc.sources.slice(1)) {
    const ref: SourceRef = { path: src.path, name: src.name, sizeBytes: src.sizeBytes };
    const [url, probeResult] = await Promise.all([
      sourcePlaybackUrl(ref).catch(() => null),
      engine.probe(ref).catch(() => null),
    ]);
    const live = useStore.getState();
    live.updateSourceMedia(src.id, { url, probe: probeResult });
    if (probeResult?.durationSec) live.updateSourceClipDuration(probeResult.durationSec, src.id);
    if (!probeResult) {
      notify('warn', translate(getLang(), 'Source {name} was not found at {path} - pick it again with LOAD_VIDEO.', {
        name: src.name,
        path: src.path,
      }));
    }
  }

  return outcome;
}

/**
 * MỞ DỰ ÁN — nút Open trên header và ⌘O. THAY THẾ dự án đang mở (người gọi đã hỏi lại nếu cần —
 * xem `requestOpenProject`). Tự thông báo qua toast; không ném lỗi ra ngoài.
 */
export async function openProject(): Promise<void> {
  if (busy) return;

  // Một lô đang ghi clip: đổi cut list dưới chân nó là hộp render báo tiến độ của những clip
  // không còn tồn tại. Cùng luật với toggle workspace.
  if (isBatchRunning()) {
    notify('warn', translate(getLang(), 'A render batch is still writing clips - stop it or let it finish before opening a project.'));
    return;
  }

  busy = true;
  try {
    const picked = await pickProjectFile();
    if (!picked) return; // Đóng hộp chọn. Không phải lỗi, không nói gì.

    let doc: FastCutProject;
    let text: string | null = null;
    try {
      text = await readTextFile(picked.path);
      doc = parseProjectDocument(text);
    } catch (error) {
      // Mở thường vẫn nguyên khối (`WS-FAST-CUT-TIMELINE.md` §1.2). Còn phần đọc được ⇒ nút RIÊNG «Tạo bản cứu» trên chính lời từ chối.
      const cuu = text !== null && coTheCuu(text, error) ? text : null;
      notify('error', translate(getLang(), 'Could not open {name}: {error}', { name: picked.name, error: describeError(error) }),
        cuu !== null ? { label: translate(getLang(), 'Make a recovery copy'), onClick: () => void taoBanCuu(picked, cuu) } : undefined);
      return;
    }

    // HM-FC-04: file đã rời chỗ cũ ⇒ hỏi thư mục để nối lại TRƯỚC khi áp (không mất gì = y nguyên
    // `doc`, không hộp thoại). Xem `noiLaiService.ts` vì sao sửa tài liệu chứ không sửa store.
    doc = await moiNoiLaiNeuThieu(doc, picked.name);

    // Toàn bộ phần «áp lên store» sống trong `applyProjectDocument` (dùng chung với khôi phục
    // phiên tự lưu) — ở đây chỉ còn chọn câu toast theo outcome.
    const outcome = await applyProjectDocument(doc);
    const clips = clipCount(doc.segments);
    if (outcome === 'no-source') {
      notify('info', translate(getLang(), 'Project {name} opened - {count} clip(s). No source video is recorded in it - pick one with LOAD_VIDEO.', { name: picked.name, count: clips }));
    } else if (outcome === 'ok') {
      notify('info', translate(getLang(), 'Project {name} opened - {count} clip(s)', { name: picked.name, count: clips }));
    } else if (outcome === 'no-ffmpeg') {
      notify('error', ffmpegMissingMessage());
    } else {
      notify('warn', translate(getLang(), 'Project {name} opened - {count} clip(s). Source not found at {path} - pick it again with LOAD_VIDEO.', { name: picked.name, count: clips, path: doc.sources[0]?.path ?? '' }));
    }
  } catch (error) {
    notify('error', translate(getLang(), 'Could not open the project: {error}', { error: describeError(error) }));
  } finally {
    busy = false;
  }
}

/* ================================================================================================
 * BẢN CỨU (`WS-FAST-CUT-TIMELINE.md` §1.2) — hành động RIÊNG khi mở thường từ chối vì phần tử hỏng
 * ============================================================================================== */

/** Có gì để cứu: lỗi định dạng (không phải «bản mới hơn» — việc ấy là cập nhật app) và bộ đọc cứu bỏ được ≥ 1 phần tử. */
export function coTheCuu(text: string, error: unknown): boolean {
  if (!(error instanceof ProjectFormatError) || error.banMoiHon !== undefined) return false;
  try {
    return cuuDuAn(text).boDi.length > 0;
  } catch {
    return false;
  }
}

/**
 * «Tạo bản cứu»: ghi file BÁO CÁO (từng phần bị bỏ) rồi MỘT file dự án MỚI cạnh bản gốc (`tenBanCuu` — khác tên gốc
 * theo cấu trúc) mang phần đọc được. Bản gốc không bị đụng; không mở gì — người dùng mở bản cứu bằng Open như mọi dự án.
 * Báo cáo ghi TRƯỚC: không ghi được báo cáo thì không có bản cứu nào bỏ phần tử mà không ai kể lại.
 */
export async function taoBanCuu(goc: { path: string; name: string }, text: string): Promise<void> {
  const lang = getLang();
  try {
    const kq = cuuDuAn(text);
    const ten = tenBanCuu(goc.name);
    const tenBaoCao = `${ten.slice(0, -PROJECT_DOT_EXT.length)}.txt`;
    // Cùng thư mục với bản gốc, ghi thẳng không hộp (web: tải xuống). Tên khác gốc ⇒ không thể đè bản gốc.
    // Thư mục = đường bỏ đuôi TÊN (Rust `file_name`), không tách theo '\' — '\' là ký tự hợp lệ trong tên file macOS.
    const thuMuc = isDesktop ? goc.path.slice(0, goc.path.length - goc.name.length) : undefined;
    const baoCao = [
      translate(lang, 'Recovery copy of {name}', { name: goc.name }),
      translate(lang, 'Left out ({count}):', { count: kq.boDi.length }),
      ...kq.boDi.map((d) => `- ${d}`),
      '',
    ].join('\n');
    const raBaoCao = await saveTextFile(baoCao, tenBaoCao, { mimeType: 'text/plain;charset=utf-8', directory: thuMuc });
    if (raBaoCao.status === 'failed' || raBaoCao.status === 'cancelled') {
      if (raBaoCao.status === 'failed') notify('error', translate(lang, 'Could not make a recovery copy of {name}: {error}', { name: goc.name, error: raBaoCao.reason }));
      return;
    }
    const ra = await saveTextFile(kq.json, ten, { mimeType: 'application/json;charset=utf-8', directory: thuMuc });
    if (ra.status === 'failed') {
      notify('error', translate(lang, 'Could not make a recovery copy of {name}: {error}', { name: goc.name, error: ra.reason }));
      return;
    }
    if (ra.status === 'cancelled') return;
    notify('warn', translate(lang, 'Recovery copy written to {path} - {count} broken item(s) left out, listed in {report}. The original file was not changed.', {
      path: ra.status === 'saved' ? ra.path : ten,
      count: kq.boDi.length,
      report: raBaoCao.status === 'saved' ? raBaoCao.path : tenBaoCao,
    }));
  } catch (error) {
    notify('error', translate(lang, 'Could not make a recovery copy of {name}: {error}', { name: goc.name, error: describeError(error) }));
  }
}

/* ================================================================================================
 * ⌘O → nút trên header (để hộp hỏi «thay dự án đang mở?» chỉ có MỘT chỗ)
 * ============================================================================================== */

/**
 * `CutHeaderActions` đăng ký một handler: có cut list thì mở `ConfirmPopover` cạnh nút Open, không
 * thì gọi `openProject()` thẳng. ⌘O từ bảng phím đi qua đây thay vì gọi `openProject()` trực tiếp,
 * để phím và nút cùng một luật hỏi lại — hai đường vào một hành động phá huỷ mà một đường không
 * hỏi là đường tắt quanh cái hộp. Không ai đăng ký (header không mount) thì mở thẳng.
 */
let openRequestHandler: (() => void) | null = null;

export function registerOpenProjectRequest(handler: () => void): () => void {
  openRequestHandler = handler;
  return () => {
    if (openRequestHandler === handler) openRequestHandler = null;
  };
}

export function requestOpenProject(): void {
  if (openRequestHandler) openRequestHandler();
  else void openProject();
}
