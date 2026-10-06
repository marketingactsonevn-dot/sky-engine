/**
 * NẠP MASTER — the SOURCE step. Chép nguyên `handleLoadVideo` + `checkFfmpeg` từ
 * `App Cut Video Engine/src/components/Header.tsx` khi gộp (15/08); Header ấy đã tách đôi (cụm nút
 * → `CutHeaderActions`, thanh pipeline → thân `CutWorkspace`) nên logic nạp nguồn — thứ mà cả
 * PipelineBar lẫn thanh header cần — về đây, thành một hook không vẽ gì. Thông báo đi qua
 * `notify()` của cầu nối host thay vì `setNotice` cục bộ; ngoài ra từng dòng giữ nguyên, kể cả
 * sáu nhánh câu chữ và thứ tự «bar lên track TRƯỚC probe».
 *
 * Loads the master through the engine. The desktop shell returns a real absolute path — the thing
 * FFmpeg needs — while the browser returns an opaque handle backed by an object URL. Going through
 * the engine for both means the rest of the app never has to know which shell it is in.
 *
 * The two silent-failure paths the audit found are both reported: a file the shell cannot probe
 * (duration unknown, so the timeline would quietly fall back to a fake ruler) and a file the
 * `<video>` element cannot decode — ProRes, DNxHR and 10-bit 4:2:2 are the studio's normal master
 * formats and none of them play in a webview. Neither stops FFmpeg from cutting, so neither is
 * fatal; both have to be said out loud.
 */
import { useCallback, useState } from 'react';
import { useStore } from '../store/useStore';
import { NGUON_BAT_DAU_NANG, NGUON_DA_DO_SACH, tranNguon } from '../store/sources';
import { droppedSourceRef, droppedSourceRefFromPath, engine, isDesktop, nativeFfmpegStatus, releaseWebSource, sourcePlaybackUrl } from '../engine';
import type { SourceRef } from '../engine/types';
import { isBatchRunning } from '../services/mediaExportService';
import { ffmpegMissingMessage } from './useRenderBlockedReason';
import { notify } from '../host';
import { getLang, translate } from '../../lib/i18n';
import { tamDungThumbnailKhiNhap } from '../services/thumbnailService';
import { tamDungSongKhiNhap } from '../services/songService';
import { laDuongAnh } from '../core/clipAnh';
import { deliverToZone } from '../../lib/dropRouter';

/* Trần đọc thành CHỮ. `tranNguon()` là `Infinity` trên bản cài, và một toast nói «Up to Infinity
   sources» là app nói bậy với Boss — nhánh ấy không tới được trong mã hiện tại, nhưng một chuỗi
   chỉ cần lọt ra MỘT LẦN là đủ để mất mặt, và cái giá của lời bảo hiểm này là một dòng. */
function chuTran(tran: number): string {
  return Number.isFinite(tran) ? String(tran) : '∞';
}

function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return translate(getLang(), 'unknown error');
}

/** Only used for the "too large for this build" message, so binary units and one decimal are fine. */
function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return translate(getLang(), 'unknown size');
  const gb = bytes / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${(bytes / 1024 ** 2).toFixed(0)} MB`;
}

export interface LoadSource {
  /** True from the moment the picker opens until the probe has answered. */
  loading: boolean;
  /** The SOURCE step. Safe to call again while loading — the picker is modal. */
  loadSource: () => Promise<void>;
  /**
   * Asks the desktop shell whether it can find FFmpeg, and remembers the answer in the store.
   *
   * A GUI app inherits a minimal PATH, so a Homebrew FFmpeg that works perfectly in the terminal can
   * be invisible here. Better to say so in the header than to let someone queue 31 clips and hit the
   * failure at render time. Answers `true` on the web build: there is no local FFmpeg to look for
   * there, and `engine.capabilities.canCut` already covers that case.
   */
  checkFfmpeg: () => Promise<boolean>;
  /** Nạp nguồn từ một File vừa THẢ — bản WEB/dev, nơi trình duyệt giấu đường dẫn.
   *  `quiet` (mũi TEXT2/FC-LUỒNG, 29/08): cú thả NHIỀU file im tiếng câu thành công của từng
   *  file — vùng thả phát MỘT câu tổng, cùng khuôn với `loadSource` chọn nhiều. */
  loadDropped(file: File, opts?: { quiet?: boolean }): Promise<void>;
  /** Nạp nguồn từ một ĐƯỜNG DẪN vừa thả — bản CÀI. Hai hàm chứ không phải một vì hai bản có
   *  hai thứ khác hẳn nhau trong tay; xem `engine/index.ts`. */
  loadDroppedPath(path: string, opts?: { quiet?: boolean }): Promise<void>;
}

export function useLoadSource(): LoadSource {
  const setVideoSource = useStore((s) => s.setVideoSource);
  const setSourceRef = useStore((s) => s.setSourceRef);
  const setProbe = useStore((s) => s.setProbe);
  const loadSourceClip = useStore((s) => s.loadSourceClip);
  const updateSourceClipDuration = useStore((s) => s.updateSourceClipDuration);
  const proposeOutputDir = useStore((s) => s.proposeOutputDir);
  const setFfmpegOk = useStore((s) => s.setFfmpegAvailable);

  const [loading, setLoading] = useState(false);

  const checkFfmpeg = useCallback(async (): Promise<boolean> => {
    if (!isDesktop) return true;
    try {
      const status = await nativeFfmpegStatus();
      setFfmpegOk(status.ok);
      return status.ok;
    } catch {
      setFfmpegOk(false);
      return false;
    }
  }, [setFfmpegOk]);

  /* THÊM NGUỒN (Mũi M, 20/08) — nhánh append của loadFrom, tách hàm cho dễ đọc.
     Khác replace ở đúng bốn chỗ, cả bốn đều là bẫy đã ghi trong bản vẽ:
       · KHÔNG setVideoSource đè — action ấy releaseUrl + clearThumbs + xoá probe của nguồn A.
       · KHÔNG releaseWebSource(previous) — blob nguồn 1 phải sống khi thêm nguồn 2 trên web.
       · KHÔNG proposeOutputDir lại — thư mục là của nguồn chính.
       · Thanh nguồn mới NỐI SAU đuôi nội dung, không thay thanh cũ. */
  /* MŨI TEXT2 (29/08, vấn đề 10 đợt 2): thêm 4 video một lượt là 8 toast chồng nhau trên ảnh
     chụp của Đại ca — «đã lên timeline, đang đo…» + «đã vào, là nguồn #N» cho TỪNG file. Cả hai
     câu đều thuật lại thứ thanh nguồn và ô SOURCE ĐÃ hiện («{name} · length not known yet» rồi
     «{n} sources · {name}»), nên: (1) toast «đang đo» BỎ hẳn — thanh đã lên track trước probe
     (xem loadFrom) nên màn hình không còn câm; (2) toast «đã vào» rút ngắn và im khi `quiet` —
     đường chọn NHIỀU file phát MỘT câu tổng ở `loadSource` thay vì N câu giống nhau. Toast lỗi
     và cảnh báo thì giữ nguyên từng file: chúng là tin, không phải lời thuật. */
  const appendFrom = useCallback(async (source: SourceRef, opts?: { quiet?: boolean }) => {
    // Cùng luật với loadFrom: lô đang ghi clip thì không đổi đất dưới chân nó.
    if (isBatchRunning()) {
      notify('warn', translate(getLang(),
        'A render batch is still writing clips - stop it or let it finish before opening another video.'));
      return;
    }
    const store = useStore.getState();
    /* CON SỐ 6 TỪNG ĐƯỢC GÕ CỨNG NGAY Ở ĐÂY, không đọc hằng nào — nên nó là một quả bom hẹn giờ
       riêng: sửa trần ở `store/sources.ts` thì cửa NÀY vẫn chặn ở 6, và triệu chứng («đã bỏ trần
       rồi mà thả file thứ 7 vẫn bị từ chối») nằm cách chỗ sửa ba file. Nay nó đọc CHÍNH cái hàm
       mà `addSourceEntry` đọc — một nguồn sự thật, không hai. */
    const tran = tranNguon();
    if (store.sources.length >= tran) {
      notify('warn', translate(getLang(), 'Up to {max} sources - remove one before adding another.',
        { max: chuTran(tran) }));
      return;
    }
    if (source.sizeBytes > engine.capabilities.maxSourceBytes) {
      notify('error', translate(getLang(), '{name} is too large for this build ({size}). Open the desktop app.', {
        name: source.name, size: formatBytes(source.sizeBytes),
      }));
      return;
    }
    // Lệnh gốc (c): thêm nguồn thứ hai TẮT chế độ log. Không lặng lẽ — nói ngay lúc nó xảy ra.
    if (store.sources.length === 1 && store.csvImportedAt !== null) {
      notify('warn', translate(getLang(),
        'Adding a source turns off log mode - the CSV clips stay, but no more logs can be imported while several sources are open.'));
    }

    setLoading(true);
    try {
      const id = useStore.getState().addSourceEntry(source);
      if (!id) {
        notify('warn', translate(getLang(), 'Up to {max} sources - remove one before adding another.',
          { max: chuTran(tranNguon()) }));
        return;
      }
      useStore.getState().loadSourceClip(source.name, 0, { append: true, sourceId: id });

      const [url, probeResult] = await Promise.all([
        sourcePlaybackUrl(source).catch(() => null),
        engine.probe(source).catch(() => null),
      ]);
      const live = useStore.getState();
      live.updateSourceMedia(id, { url, probe: probeResult });
      if (probeResult?.durationSec) {
        live.updateSourceClipDuration(probeResult.durationSec, id);
        // FC-STATE (2), 28/08 — CLIP NHẬP VÀO PHẢI DÙNG ĐƯỢC NGAY. Xem `promoteLoadedMaster` trong
        // store để biết vì sao luật này thuộc CỬA NẠP chứ không thuộc `updateSourceClipDuration`.
        // Phải đứng SAU nó: thanh còn provisional (endTime 0) thì chưa biết «trọn video» dài bao nhiêu.
        live.promoteLoadedMaster(id);
      }

      const ffmpegMissing = !probeResult && !(await checkFfmpeg());
      if (ffmpegMissing) {
        notify('error', ffmpegMissingMessage());
      } else if (!probeResult && !url) {
        notify('error', translate(getLang(), 'Could not read {name}. The file may be unreadable or still copying.', { name: source.name }));
      } else if (!probeResult) {
        notify('warn', translate(getLang(),
          '{name} is on the timeline, but its length is not known yet - timecodes cannot be checked against it.',
          { name: source.name }));
      } else if (!opts?.quiet) {
        notify('info', translate(getLang(), '{name} - source #{n}', {
          name: source.name,
          n: useStore.getState().sources.length,
        }));
      }

      /* CẢNH BÁO MỀM THAY CHO TRẦN CỨNG (08/09). Bản cài không còn chặn ở nguồn thứ 7; thay vào
         đó nó nói ra ĐÚNG hai con số đã đo được và để Boss quyết. Điều kiện là «vừa VƯỢT QUA
         vạch», không phải «đang ở trên vạch», nên câu này phát ĐÚNG MỘT LẦN cho cả một lô nhập
         — kể cả lô `quiet` — chứ không phát lại ở mỗi nguồn tiếp theo. Đây là TIN, không phải
         lời thuật, nên nó không im theo `quiet` (cùng luật với hai câu cảnh báo bên trên). */
      if (useStore.getState().sources.length === NGUON_DA_DO_SACH + 1) {
        notify('warn', translate(getLang(),
          'Now over {do} sources. The desktop app measured clean up to {do}; the first slowdown showed at about {nang}. Nothing is blocked - keep going if it still feels smooth.',
          { do: NGUON_DA_DO_SACH, nang: NGUON_BAT_DAU_NANG }));
      }
    } catch (error) {
      notify('error', translate(getLang(), 'Could not open the video: {error}', { error: describeError(error) }));
    } finally {
      setLoading(false);
    }
  }, [checkFfmpeg]);

  /* Thân nạp nguồn, TÁCH khỏi hộp thoại chọn file (19/08): cú THẢ video vào workspace đi thẳng
     vào đây với một SourceRef đã có — cùng một đường probe/preview/notify với nút Source, không
     một nhánh nào chép đôi. */
  const loadFrom = useCallback(async (source: SourceRef, opts?: { quiet?: boolean }) => {
    // Lô đang ghi clip mà đổi nguồn dưới chân nó là batch chạy xong sẽ «hồi sinh» trạng thái đã
    // reset: markSegmentsCut + setCutCompletedAt ghi đè lên project mới, và PipelineBar khoe
    // «mọi thứ khớp đĩa» cho một master CHƯA TỪNG được cắt — file trong thư mục là của master cũ.
    // Cùng luật với openProject (projectFile.ts) và toggle workspace.
    if (isBatchRunning()) {
      notify('warn', translate(getLang(),
        'A render batch is still writing clips - stop it or let it finish before opening another video.'));
      return;
    }
    setLoading(true);
    // Read at call time, not subscribed: this hook must not re-render its host on every store write.
    const previous = useStore.getState().sourceRef;

    try {
      if (source.sizeBytes > engine.capabilities.maxSourceBytes) {
        notify(
          'error',
          translate(getLang(), '{name} is too large for this build ({size}). Open the desktop app.', {
            name: source.name,
            size: formatBytes(source.sizeBytes),
          }),
        );
        return;
      }

      /**
       * THE BAR GOES ON THE TRACK BEFORE THE PROBE, NOT AFTER IT.
       *
       * This was the reported bug — "khi tôi add video vào, nó ko hiện ở timeline". Every one of
       * these calls used to sit below the `await` on the next line, so for as long as ffprobe took
       * the app changed in no visible way at all. The store's provisional bar (`endTime: 0`) exists
       * exactly so this can happen before anything has been measured, and `updateSourceClipDuration`
       * resolves it the moment a length turns up.
       */
      setVideoSource('', source.name, 0);
      setSourceRef(source);
      const barAdded = loadSourceClip(source.name, 0);

      // Nobody was ever asked where the clips should go, so CUT sat disabled with no way to tell
      // that a folder was the only thing missing. `<source folder>/clips` is what would have been
      // picked anyway; the store leaves a deliberately chosen folder alone.
      proposeOutputDir(source.path);

      /* Toast «đang đo» ĐÃ BỎ (mũi TEXT2 29/08): thanh nguồn vừa lên track ngay dòng trên và ô
         SOURCE đang nói «length not known yet» — toast chỉ đọc lại màn hình. Xem appendFrom. */

      const [url, probeResult] = await Promise.all([
        sourcePlaybackUrl(source).catch(() => null),
        engine.probe(source).catch(() => null),
      ]);

      // ORDER MATTERS. `setVideoSource` clears `probe` on purpose — a measurement of the previous
      // file is a lie about this one — so the fresh probe must be installed after it.
      setVideoSource(url ?? '', source.name, probeResult?.durationSec ?? 0);
      setSourceRef(source);
      setProbe(probeResult);
      if (probeResult?.durationSec) {
        updateSourceClipDuration(probeResult.durationSec);
        // FC-STATE (2), 28/08 — cùng luật với nhánh `appendFrom` ở trên: nạp xong là dùng được
        // ngay, không bắt ai chuột phải chọn «Dùng cả video làm một clip» trước.
        useStore.getState().promoteLoadedMaster();
      }

      const { cutSettings, segments } = useStore.getState();
      const outputDir = cutSettings.outputDir;

      // The web engine keeps the picked File and its object URL in a module map. Dropping the old
      // entry keeps a 6.5 GB blob from surviving the rest of the session.
      if (previous && previous.path !== source.path) releaseWebSource(previous.path);

      // A probe that comes back with nothing on the desktop build is almost never a broken file: it
      // is FFmpeg not being there at all. Ask before writing a message that blames the video.
      const ffmpegMissing = !probeResult && !(await checkFfmpeg());

      if (ffmpegMissing) {
        notify('error', ffmpegMissingMessage());
      } else if (!probeResult && !url) {
        notify(
          'error',
          translate(getLang(), 'Could not read {name}. The file may be unreadable or still copying.', {
            name: source.name,
          }),
        );
      } else if (!probeResult) {
        notify(
          'warn',
          translate(
            getLang(),
            '{name} is on the timeline, but its length is not known yet - timecodes cannot be checked against it.',
            { name: source.name },
          ),
        );
      } else if (!url) {
        notify(
          'warn',
          translate(getLang(), 'No preview for this format - FFmpeg can still cut {name}.', {
            name: source.name,
          }),
        );
      } else if (!barAdded) {
        // A log was imported before the video was picked — CSV-before-video is reachable, the LOG
        // step has no video precondition — so the store kept the clips rather than burying them
        // under a full-length bar.
        notify(
          'info',
          translate(
            getLang(),
            '{name} is now the source for the {count} clip(s) already on the timeline. No source bar is drawn over an imported cut list.',
            { name: source.name, count: segments.length },
          ),
        );
      } else if (outputDir && !opts?.quiet) {
        // `quiet` (mũi TEXT2): lô nhiều file phát MỘT câu tổng ở loadSource, không N câu này.
        notify(
          'info',
          translate(getLang(), '{name} loaded. Clips will be saved to {folder}.', {
            name: source.name,
            folder: outputDir,
          }),
        );
      }
    } catch (error) {
      notify(
        'error',
        translate(getLang(), 'Could not open the video: {error}', { error: describeError(error) }),
      );
    } finally {
      setLoading(false);
    }
  }, [
    checkFfmpeg,
    loadSourceClip,
    proposeOutputDir,
    setProbe,
    setSourceRef,
    setVideoSource,
    updateSourceClipDuration,
  ]);

  /* MỘT LUẬT ĐỊNH TUYẾN cho cả ba đường vào (nút SOURCE, thả File, thả path): đã có nguồn thì
     THÊM, chưa có thì nạp như xưa. «Replace» không còn đường vào từ đây — muốn thay thì gỡ nguồn
     ở danh sách nguồn (X) rồi nạp lại; đó là một quyết định phá huỷ và phải bấm tường minh. */
  const routeLoad = useCallback(
    async (source: SourceRef, opts?: { quiet?: boolean }) => {
      const { sources } = useStore.getState();
      /* NGOẠI LỆ CÓ CHỦ Ý: đúng một nguồn và nguồn ấy CHƯA ĐỌC ĐƯỢC (probe null — dự án mở lại
         mà file đã dời chỗ, toast vừa bảo «bấm LOAD_VIDEO chọn lại») thì cú chọn này là THAY
         nguồn hỏng, không phải thêm nguồn thứ hai bên cạnh một cái xác. */
      const replacingBroken = sources.length === 1 && sources[0].probe === null;
      if (sources.length > 0 && !replacingBroken) await appendFrom(source, opts);
      else await loadFrom(source, opts);
    },
    [appendFrom, loadFrom],
  );

  /* CHỌN ĐƯỢC NHIỀU (Mũi D, 27/08): hộp thoại trả cả lô, nạp TUẦN TỰ qua cùng `routeLoad` với
     cú thả — thứ tự nạp đúng thứ tự chọn, chọn 1 file thì y hệt đường cũ. Trần `tranNguon()` xử
     Ở ĐÂY một lần cho cả lô: nhận phần còn chỗ + MỘT câu về phần bỏ lại, thay vì để appendFrom
     lặp lại cùng một toast cho từng file dư. (Nguồn duy nhất đang HỎNG — probe null — thì file
     đầu tiên là cú THAY, không chiếm thêm chỗ; cùng ngoại lệ với routeLoad.) */
  const loadSource = useCallback(async () => {
    const tatCa = await engine.pickSources();
    if (!tatCa.length) return; // Dismissed picker. Not an error, so say nothing.
    /* ẢNH (HM-AI-05): hộp chọn của bản cài nhận cả ảnh, nhưng ảnh không phải nguồn — chúng đi
       vào ĐÚNG cửa của cú kéo-thả ảnh (vùng `cut-source` ⇒ hộp «Biến ảnh thành clip»), không mở
       đường thứ hai. Chọn toàn ảnh thì phần video dưới đây không có gì để làm. */
    const anh = tatCa.filter((s) => laDuongAnh(s.path));
    if (anh.length) deliverToZone('cut-source', { paths: anh.map((s) => s.path), files: [], text: null });
    const picked = tatCa.filter((s) => !laDuongAnh(s.path));
    if (!picked.length) return;
    const { sources } = useStore.getState();
    const replacingBroken = sources.length === 1 && sources[0].probe === null;
    /* `tranNguon()` là `Infinity` trên bản cài ⇒ `room` vô hạn ⇒ `slice` nhận trọn lô và nhánh
       «bỏ lại» không bao giờ chạy. Vẫn giữ nguyên phép trừ chứ không rẽ nhánh theo nền tảng:
       bản web còn trần thật, và một `Infinity` đi qua đúng đường của một số hữu hạn thì chỉ có
       một đường để đọc, không hai. */
    const tran = tranNguon();
    const room = Math.max(0, tran - sources.length + (replacingBroken ? 1 : 0));
    const accepted = picked.slice(0, room);
    if (accepted.length < picked.length) {
      notify('warn', translate(getLang(),
        'Up to {max} sources - {n} video(s) were left out.',
        { max: chuTran(tran), n: picked.length - accepted.length }));
    }
    /* MŨI TEXT2 (29/08): chọn N file là MỘT câu tổng sau khi nạp xong, không phải N câu «đã vào»
       giống nhau chồng toast (ảnh chụp 26/08: 4 video → 8 toast). Toast lỗi/cảnh báo của từng
       file vẫn phát bình thường bên trong routeLoad — `quiet` chỉ im tiếng câu báo thành công. */
    const nhieuFile = accepted.length > 1;
    if (nhieuFile) {
      tamDungThumbnailKhiNhap(true);
      tamDungSongKhiNhap(true);
    }
    try {
      for (const source of accepted) await routeLoad(source, { quiet: nhieuFile });
      if (nhieuFile) {
        notify('info', translate(getLang(), '{n} sources open - cut them by hand in CUSTOM.', {
          n: useStore.getState().sources.length,
        }));
      }
    } finally {
      if (nhieuFile) {
        tamDungThumbnailKhiNhap(false);
        tamDungSongKhiNhap(false);
      }
    }
  }, [routeLoad]);

  /* Cú THẢ trên bản WEB/dev — chỉ có `File`, đăng ký objectURL như `pickSources` của WebEngine. */
  const loadDropped = useCallback(
    async (file: File, opts?: { quiet?: boolean }) => {
      const source = await droppedSourceRef(file);
      if (!source) {
        notify('warn', translate(getLang(),
          'Could not open the dropped file - use the SOURCE button instead.'));
        return;
      }
      await routeLoad(source, opts);
    },
    [routeLoad],
  );

  /* Cú THẢ trên bản CÀI — đường dẫn thật, tới thẳng từ sự kiện native (`lib/dropRouter.ts`).
     `null` ở đây KHÔNG còn nghĩa «không lấy được đường dẫn» như bản 19/08 (đường pasteboard đã
     bỏ, xem `droppedSourceRefFromPath`); nó chỉ còn nghĩa «thứ vừa thả không phải một file đọc
     được» — kéo nguyên một THƯ MỤC video vào là ca hay gặp nhất. Câu cảnh báo đổi theo, vì câu
     cũ khuyên đi đường nút SOURCE trong khi nút SOURCE cũng sẽ không mở nổi một thư mục. */
  const loadDroppedPath = useCallback(
    async (path: string, opts?: { quiet?: boolean }) => {
      const source = await droppedSourceRefFromPath(path);
      if (!source) {
        notify('warn', translate(getLang(),
          'That file cannot be read - drop a single video file, not a folder.'));
        return;
      }
      await routeLoad(source, opts);
    },
    [routeLoad],
  );

  return { loading, loadSource, loadDropped, loadDroppedPath, checkFfmpeg };
}
