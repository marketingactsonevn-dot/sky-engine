/**
 * BẢN TÓM TẮT DỰ ÁN — thứ cột phải hiện khi KHÔNG có việc gì đang làm (mũi FC-SIDEBAR, 29/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NÓ THAY CHO CÁI GÌ, VÀ VÌ SAO
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca dùng bản cài 3.5 THẬT rồi báo: cột phải «đâu cần lúc nào cũng hiện ra, mất chỗ; tôi có
 * thể trực tiếp chọn hay edit trên timeline được mà». Cột ấy đang trải bốn khối thường trực:
 *
 *   · Callout «Chưa ghi gì»            → nay là MỘT hàng `ĐÃ GHI:` + một chấm «?» giữ nguyên
 *                                        văn câu giải thích cũ (không xoá chữ, chỉ cất đi).
 *   · Card «Chi tiết dự án» (4 hàng)   → giữ, đây chính là phần tóm tắt.
 *   · Khối «SOURCES (6)» có nút GỠ     → XOÁ. Timeline đã có thanh nguồn để chọn/đổi/gỡ, và Đại
 *                                        ca nói thẳng là chọn trực tiếp trên timeline được rồi.
 *                                        Ở đây còn đúng MỘT con số: có mấy nguồn.
 *   · Card «Đoạn đang dùng (GIỮ) 6/6»  → XOÁ. Nó là bản sao thứ hai của chính track video, cao
 *                                        tối thiểu 320 px, và là khối chiếm nhiều chỗ nhất cột.
 *                                        Việc DUY NHẤT nó làm mà timeline không làm — đổi tên
 *                                        clip — chuyển sang `BangThuocTinhClip` (panel ngữ cảnh
 *                                        `clip`), tức vẫn còn nguyên, chỉ đổi chỗ ở.
 *   · Card «Runtime Output»            → con số lớn rút thành MỘT hàng `THỜI LƯỢNG RA:`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CÁI GÌ Ở LẠI DẠNG CALLOUT, VÀ VÌ SAO KHÔNG PHẢI TẤT CẢ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Luật của `InfoDot` (đọc đầu file ấy): chấm «?» nhận thứ TRẢ LỜI CÂU HỎI, không nhận CẢNH BÁO.
 * Nên bốn khối dưới đây ở lại nguyên vẹn, nguyên chữ, nguyên tông — và chúng chỉ hiện KHI CÓ
 * chuyện, nên chúng không phải là thứ «lúc nào cũng hiện ra»:
 *
 *   · nguồn không đọc được độ dài  · nhật ký có dòng bị từ chối
 *   · clip chạy quá đuôi nguồn     · section header bị xếp hàng (footage xuất hai lần)
 *
 * Một cảnh báo phải rê chuột mới thấy là một cảnh báo đã hỏng.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PANEL TỰ ĐỌC STORE THAY VÌ NHẬN PROP
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Mọi con số ở đây trước kia được tính trong `CutShell` bằng bảy `useMemo` rồi rót xuống JSX của
 * chính nó. Chúng KHÔNG có khách hàng nào khác (đã grep: `runtime`, `staleCount`, `filesWritten`,
 * `jobsDone`, `errorCount`, `warningCount`, `retainedGroupCount` chỉ dùng trong cột phải). Để
 * chúng ở CutShell nghĩa là mỗi lượt `segments` đổi — tức mỗi khung hình của một cú kéo clip —
 * cả cái vỏ workspace phải tính lại bảy thứ mà đa số thời gian cột phải đang GẬP và không ai
 * nhìn. Panel tự đọc thì khi cột gập, component này không mount, và bảy phép tính ấy không chạy.
 *
 * Mọi selector trả nguyên thuỷ hoặc THAM CHIẾU sẵn có trong store (luật `check:selectors` —
 * React #185 đã làm sập Fast Cut ngày 20/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐỢT 29/08 — SIDEBAR-ĐẸP: CÙNG BẤY NHIÊU SỰ THẬT, KHÁC HẲN CÁCH BÀY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca xem lại bản trên: «tôi ko nói bỏ hết thông tin, nhưng là thông tin trùng nhau thì gom
 * lại sao cho gọn nhưng vẫn ĐẸP». Tức đợt trước gọn đúng chỗ nhưng bày chưa đẹp: NĂM hàng
 * `<StatRow>` xếp chồng là một cái bảng thưa — nhãn HOA li ti bên trái, giá trị dính lề phải,
 * giữa hai đầu là ~180 px khoảng trắng chết, và không con số nào nổi hơn con số nào.
 *
 * KHÔNG MỘT SỰ THẬT NÀO BỊ BỎ. Chúng chỉ được xếp lại thành BA TẦNG, và mỗi sự thật về đúng
 * MỘT chỗ ở:
 *
 *   TẦNG 1 · DANH TÍNH  — tiêu đề thẻ = TÊN FILE MASTER (trước kia là hàng `NGUỒN:` thứ ba từ
 *     trên xuống, và tiêu đề thẻ chỉ in chữ «Dự án» — đúng bằng chữ cái nhãn trên đầu cột đã
 *     nói, tức một chữ trùng nằm ngay trên một chữ trùng). Dòng phụ gộp hai sự thật ngữ cảnh
 *     cũ: có mấy nguồn đang mở (`+5` cũ) và master dài bao nhiêu (hàng `ĐỘ DÀI:` cũ).
 *   TẦNG 2 · CON SỐ ĐỌC LƯỚT — `DaiChiSo`: số clip trong hàng đợi và thời lượng sẽ ra. Đây là
 *     hai thứ Đại ca liếc một cái là muốn thấy, nên chúng được cỡ chữ tiêu đề và một mảng nền,
 *     thay vì nằm lẫn giữa ba hàng nhãn khác.
 *   TẦNG 3 · SỰ THẬT VỀ ĐĨA — một dòng CÓ CHỦ NGỮ («Chưa ghi file nào lên đĩa») thay cho cặp
 *     `ĐÃ GHI: CHƯA CÓ`, dính liền câu ranh giới an toàn ngay dưới nó. Trước kia hai thứ ấy
 *     đứng cách nhau một hàng `ĐỘ DÀI:` không liên quan.
 *
 * Và một khối GẬP LẠI cho hai chuỗi DÀI mà không cột nào chứa nổi: đường dẫn file master đầy
 * đủ và thư mục xuất. Thư mục xuất trước kia trốn trong chấm «?» — nay nó là chữ đọc được, chỉ
 * cách một cú bấm. Đó là THÊM chữ thấy được chứ không bớt.
 *
 * File export ĐÚNG MỘT giá trị runtime (§I-bis-2: export thêm hằng/hàm là Vite Fast Refresh tải
 * lại cả trang và mất cut list đang nằm trong RAM).
 */
import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { Callout, Card, Chip, Disclosure, InfoDot } from './ui';
import { cn } from './ui/cn';
import { DaiChiSo } from './DaiChiSo';
import { useT } from '../../lib/i18n';
import { lopPhuHienThi, nhacNgheDuoc } from '../core/track';
import { useStore } from '../store/useStore';
import { chayQuaDuoiNguon, segmentDuration } from '../core/segmentQueries';
import { pendingSegments } from '../core/fingerprint';
import { dinhDanhBamMat } from '../core/banDoc';
import { useDinhDanhBamMat } from '../store/dinhDanhBamMat';
import { formatSecondsToTimecode } from '../services/csvService';
import { formatDuration } from '../core/timecode';
import { countExportUnits } from '../services/mediaExportService';

export function BangTomTatDuAn() {
  const t = useT();

  /* Một selector một trường — xem ghi chú luật ở đầu file. */
  const segments = useStore((s) => s.segments);
  const issues = useStore((s) => s.issues);
  const skippedRows = useStore((s) => s.skippedRows);
  const videoName = useStore((s) => s.videoName);
  const videoDuration = useStore((s) => s.videoDuration);
  const sourceRef = useStore((s) => s.sourceRef);
  const sourceCount = useStore((s) => s.sources.length);
  const csvGroupCount = useStore((s) => s.csvGroupCount);
  const cutCompletedAt = useStore((s) => s.cutCompletedAt);
  const cutFingerprints = useStore((s) => s.cutFingerprints);
  const outputDir = useStore((s) => s.cutSettings.outputDir);
  // Ô 14 (30/08): pendingSegments cần cả thiết lập toàn lô. Object CÓ SẴN trong store (không dựng
  // mới trong selector) nên hợp luật check-selectors.
  const cutSettings = useStore((s) => s.cutSettings);
  // R06: bộ dò quỹ đạo phiên đang biết — chuỗi có sẵn, không gọi engine.
  const boDoBamMat = useDinhDanhBamMat((s) => s.boDo);
  const dinhDanhHienTai = dinhDanhBamMat(boDoBamMat);
  const renderPhase = useStore((s) => s.renderPhase);
  const renderJobs = useStore((s) => s.renderJobs);
  /* Fingerprint nhúng NỘI DUNG add-in nung vào clip, nên phép đếm «đã cũ» cần cả hai mảng này —
     sửa caption là số ấy phải nhảy, không đợi ai đụng vào `segments`. */
  const overlays = useStore((s) => s.overlays);
  const musicTracks = useStore((s) => s.musicTracks);
  const tracks = useStore((s) => s.tracks);

  const retainedSegments = useMemo(
    () => segments.filter((s) => s.isRetained && !s.isSource && !s.isGroup),
    [segments],
  );
  const outputCount = useMemo(() => countExportUnits(segments), [segments]);

  /**
   * THỜI LƯỢNG THẬT SỰ SẼ RA, không phải tổng trên giấy.
   *
   * Bản nguyên thuỷ cộng `endTime - startTime` vô điều kiện. Nạp một master 62 phút trong khi
   * nhật ký được canh trên bản 65 phút thì nó vẫn hứa trọn 8 phút clip cuối; lượt xuất sau đó
   * ghi năm phút hình đóng băng rồi báo thành công. Footage nằm ngoài đuôi nguồn không phải
   * footage, nên nó không được cộng ở đây — và phần thiếu được nói thẳng bên dưới.
   */
  const runtime = useMemo(() => {
    const limit = videoDuration > 0 ? videoDuration : Number.POSITIVE_INFINITY;
    let available = 0;
    let requested = 0;
    let overrunCount = 0;

    for (const seg of retainedSegments) {
      requested += segmentDuration(seg);
      available += Math.max(0, Math.min(seg.endTime, limit) - Math.min(seg.startTime, limit));
      if (chayQuaDuoiNguon(seg, videoDuration)) overrunCount += 1;
    }

    return { available, requested, overrunCount };
  }, [retainedSegments, videoDuration]);

  /** Section header chứa chính các dòng con của nó, nên xuất nó là nhân đôi footage của chúng. */
  const retainedGroupCount = useMemo(
    () => segments.filter((s) => s.isRetained && s.isGroup).length,
    [segments],
  );

  const errorCount = useMemo(() => issues.filter((i) => i.level === 'error').length, [issues]);
  const warningCount = useMemo(() => issues.filter((i) => i.level === 'warning').length, [issues]);

  /**
   * SỰ THẬT VỀ ĐĨA. Đại ca từng báo nguyên văn: «tôi không biết đã cắt được gì chưa, vì nhập CSV
   * là nó đã chia sẵn ra từng đoạn rồi». Nhập nhật ký cắt timeline thành 31 mảnh, nhìn y hệt một
   * lượt xuất đã xong, và thứ duy nhất từng nói ngược lại là một toast đã bay mất.
   */
  const filesWritten = useMemo(
    () =>
      countExportUnits(segments.filter((segment) => cutFingerprints[segment.id] !== undefined)),
    [cutFingerprints, segments],
  );
  const anythingWritten = cutCompletedAt !== null && filesWritten > 0;
  /** Clip đã sửa kể từ lần ghi gần nhất — lượt hai chỉ ghi đúng những cái này. */
  const staleCount = useMemo(
    () =>
      countExportUnits(
        pendingSegments(segments, cutFingerprints, lopPhuHienThi(overlays, tracks), nhacNgheDuoc(musicTracks, tracks), cutSettings, dinhDanhHienTai),
      ),
    [segments, cutFingerprints, overlays, musicTracks, tracks, cutSettings, dinhDanhHienTai],
  );
  const rendering = renderPhase === 'preparing' || renderPhase === 'running';
  const jobsDone = useMemo(() => renderJobs.filter((j) => j.status === 'done').length, [renderJobs]);

  const hasDuration = videoDuration > 0;
  /**
   * READY nghĩa là «dự án này cắt được», nên nó phải hỏi cái file mà engine THẬT SỰ đang cầm.
   *
   * Trước kia điều kiện là `videoName.length > 0 && videoDuration > 0` — một cái tên cộng một con
   * số, không hề hỏi `sourceRef`. Dự án nào có tên + độ dài mà không có tay cầm engine (nhập
   * nhật ký trước khi chọn master là ca thường ngày) liền đọc thấy STATUS: READY trong khi cổng
   * render ở header nói «Load the master video first». NO_SOURCE là trạng thái thứ ba ca ấy cần.
   */
  const hasSource = Boolean(sourceRef);
  const status = !hasSource
    ? videoName.length > 0
      ? 'NO_SOURCE'
      : 'WAITING'
    : hasDuration
      ? 'READY'
      : 'NO_DURATION';

  /**
   * HAI LOẠI CHỮ, VÀ CHÚNG ĐI HAI ĐƯỜNG KHÁC NHAU — ĐỌC TRƯỚC KHI DỜI CHÚNG.
   *
   * Luật của `InfoDot` (đọc đầu file ấy, mục «CÁI NÀY KHÔNG PHẢI CHỖ CHO CẢNH BÁO»): chấm «?»
   * nhận thứ TRẢ LỜI CÂU HỎI, KHÔNG nhận ranh giới mất-dữ-liệu. Nên:
   *
   *   · `ranhGioiDia` — «timeline mới là kế hoạch, chưa gì chạm đĩa». Đây là RANH GIỚI AN TOÀN
   *     của cả workspace (gate `check:chu` TXT-03 gọi đúng tên nó như thế): nó trả lời «app đã
   *     ghi đè cái gì của tôi chưa?». Nó Ở LẠI dạng chữ nhìn thấy được, không chui vào chấm.
   *     Một dòng `text-caption`, không phải một hộp Callout — đủ để đọc, không còn là cái khối
   *     Đại ca chỉ mặt («Nothing written yet» trải suốt đầu cột).
   *   · `chiTietDia` — thư mục đích, số file, số clip đã cũ. Đây là SỰ VIỆC, hỏi một lần rồi
   *     thôi ⇒ vào chấm «?». Không câu nào bị rút gọn hay bỏ đi, chỉ đổi chỗ ở.
   */
  const ranhGioiDia =
    rendering || anythingWritten
      ? null
      : retainedSegments.length > 0
        ? t(
            'The {count} clip(s) on the timeline are a plan. Trim them, reorder them, add music — nothing touches the disk until RENDER.',
            { count: retainedSegments.length },
          )
        : t('The timeline is a plan. Nothing touches the disk until RENDER.');

  const chiTietDia = rendering
    ? t('{done} of {total} clip(s) written so far. The render dialog has the STOP button.', {
        done: jobsDone,
        total: renderJobs.length,
      })
    : anythingWritten
      ? staleCount > 0
        ? t('{count} clip(s) have changed since. Render again and only those are written again.', {
            count: staleCount,
          })
        : t('Every clip on the timeline matches a file in that folder.')
      : t('RENDER writes them into the output folder — nowhere else.');

  /**
   * DÒNG PHỤ — hai sự thật NGỮ CẢNH gộp làm một câu, không phải hai hàng bảng.
   *
   * Trước kia «có mấy nguồn» sống dưới dạng ký hiệu `+5` dính đuôi tên file (khó đọc, không ai
   * đoán ra nghĩa nếu chưa được kể) và «master dài bao nhiêu» là hàng `ĐỘ DÀI:` riêng. Cả hai
   * đều là thứ TẢ CÁI TIÊU ĐỀ ĐANG NÓI TỚI, nên chỗ ở đúng của chúng là dòng phụ của tiêu đề
   * ấy — đó chính là việc `subtitle` của `<Card>` sinh ra để làm.
   */
  const doDai = hasDuration ? formatSecondsToTimecode(videoDuration) : null;
  /* ĐIỀU KIỆN LÀ `videoName`, KHÔNG PHẢI `hasSource` — và đây là một cái bẫy đã sập một lần rồi.
     `hasSource` hỏi tay cầm engine (`sourceRef`); nhập nhật ký TRƯỚC khi chọn master là ca
     thường ngày, và ở ca ấy dự án có tên + có độ dài mà chưa có tay cầm. Bắc dòng phụ lên
     `hasSource` thì đúng ca ấy độ dài master biến mất khỏi màn — chính là sự thật mà hàng
     `ĐỘ DÀI:` cũ vẫn nói. Trạng thái «chưa có tay cầm» đã có Chip NO_SOURCE nói rồi. */
  const dongPhu = !videoName
    ? t('No master video loaded yet')
    : sourceCount > 0
      ? doDai
        ? t('{count} source(s) open · original runs {length}', { count: sourceCount, length: doDai })
        : t('{count} source(s) open · length could not be read', { count: sourceCount })
      : doDai
        ? t('Original runs {length}', { length: doDai })
        : t('Length could not be read');

  return (
    <Card
      padding="sm"
      className="bg-transparent shadow-none"
      /* TIÊU ĐỀ LÀ DANH TÍNH, KHÔNG PHẢI TÊN LOẠI. Nhãn trên đầu cột đã in «DỰ ÁN» rồi; in thêm
         chữ «Dự án» ngay dưới nó là hai lần cùng một chữ trong 40 px chiều cao. Cái thẻ này nói
         về MỘT dự án cụ thể, và tên của dự án ấy là tên file master. */
      title={videoName || t('No source loaded')}
      tooltip={videoName || undefined}
      subtitle={dongPhu}
      /* Trạng thái là một CHIP chứ không phải chữ có màu: bản cũ in READY màu cam và NO SOURCE
         màu đỏ, tức nghĩa nằm ở màu — và #F04438 làm chữ thì dưới 4,5:1. Chip giữ nguyên chữ,
         thêm chấm cho trạng thái xấu, và in nhãn bằng mực thường. */
      actions={
        <Chip
          tone={
            status === 'READY'
              ? 'blue'
              : status === 'NO_DURATION' || status === 'NO_SOURCE'
                ? 'red'
                : 'neutral'
          }
          title={
            status === 'NO_SOURCE'
              ? t('There is a cut list but no master video behind it - nothing can be cut until LOAD_VIDEO opens one.')
              : status === 'NO_DURATION'
                ? t('The master is loaded but its length could not be read, so no timecode can be checked against it.')
                : undefined
          }
        >
          {status === 'NO_DURATION'
            ? t('NO DURATION')
            : status === 'NO_SOURCE'
              ? t('NO SOURCE')
              : status === 'READY'
                ? t('Ready')
                : t('Waiting')}
        </Chip>
      }
    >
      <div className="flex flex-col gap-4">
      {/* TẦNG 2 · BA CON SỐ ĐỌC LƯỚT trên MỘT dải `DaiChiSo` — cùng dải mà bảng clip và hai khe
          công cụ dùng: file trong hàng · thời lượng ra · số nguồn đang mở. */}
      <DaiChiSo
        o={[
          { nhan: t('files queued'), giaTri: outputCount, tone: outputCount > 0 ? 'blue' : 'muted' },
          {
            nhan: t('runtime out'),
            giaTri: formatDuration(runtime.available),
            tone: runtime.available > 0 ? 'blue' : 'muted',
          },
          { nhan: t('sources'), giaTri: sourceCount, tone: sourceCount > 0 ? 'default' : 'muted' },
        ]}
      />

      {/* ── TẦNG 3 · SỰ THẬT VỀ ĐĨA ──────────────────────────────────────────────────────────
          MỘT DÒNG CÓ CHỦ NGỮ thay cho cặp `ĐÃ GHI:` / `CHƯA CÓ`. Cặp nhãn–giá trị ấy bắt người
          đọc tự ghép hai mảnh ở hai đầu cột thành một câu; câu này đọc thẳng. Ba trạng thái vẫn
          phân biệt bằng GLYPH chứ không bằng màu: quay là đang ghi, dấu tích là file đã có
          thật, tam giác là timeline mới chỉ là kế hoạch.

          Câu ranh giới an toàn là CHỮ NHÌN THẤY ĐƯỢC ngay dưới nó (gate `check:cut:sidebar`
          + `check:uxui` UX-06 đòi đúng thế) — chấm «?» chỉ còn giữ phần SỰ VIỆC (thư mục đích,
          số file, số clip đã cũ). Một ranh giới mất-dữ-liệu phải rê chuột mới thấy là đã hỏng. */}
      <div className="flex flex-col gap-2">
        <div
          className={cn(
            'flex items-center gap-2 text-body-md',
            anythingWritten ? 'text-brand-ink' : 'text-ink',
          )}
        >
          {rendering ? (
            <Loader2 className="size-4 shrink-0 animate-spin" />
          ) : anythingWritten ? (
            <CheckCircle2 className="size-4 shrink-0" />
          ) : (
            <AlertTriangle className="size-4 shrink-0 text-ink-soft" />
          )}
          <span className="min-w-0 flex-1 truncate">
            {anythingWritten
              ? t('{count} file(s) written to disk', { count: filesWritten })
              : rendering
                ? t('Writing {done} of {total} clip(s)', { done: jobsDone, total: renderJobs.length })
                : t('Nothing written to disk yet')}
          </span>
          <InfoDot label={t('About what is on disk')} placement="down">
            {chiTietDia}
          </InfoDot>
        </div>
        {ranhGioiDia ? <p className="text-caption text-ink-soft">{ranhGioiDia}</p> : null}
      </div>

      {/* ── KHỐI GẬP · HAI ĐƯỜNG DẪN ─────────────────────────────────────────────────────────
          Hai chuỗi DÀI NHẤT của dự án, và không cột 380 px nào chứa nổi chúng nguyên vẹn. Trước
          kia tên master bị `truncate` (chỉ tooltip mới thấy đủ) còn thư mục xuất trốn hẳn trong
          chấm «?». Gập lại chúng thành MỘT dòng nhỏ là cách duy nhất giữ được cả hai điều: đầu
          cột im lặng khi không ai hỏi, và khi hỏi thì thấy ĐẦY ĐỦ chứ không phải một cái đuôi
          bị cắt. Đây là THÊM chữ đọc được, không phải bớt.

          `Disclosure` là `<details>` thật: bộ nhớ của chính DOM, không kéo theo lượt render nào. */}
      <Disclosure summary={t('Paths')}>
        <div className="flex flex-col gap-2 pt-1">
          <div>
            <div className="text-caption text-ink-soft">{t('Master file')}</div>
            <div className="break-all text-mono text-ink" title={videoName || undefined}>
              {videoName || t('NULL')}
            </div>
          </div>
          <div>
            <div className="text-caption text-ink-soft">{t('Output folder')}</div>
            <div className="break-all text-mono text-ink" title={outputDir || undefined}>
              {outputDir || t('Not chosen yet')}
            </div>
          </div>
        </div>
      </Disclosure>

      {/* ─── Từ đây xuống là CẢNH BÁO, và chúng chỉ hiện khi có chuyện. Nguyên chữ, nguyên tông,
              không cái nào chui vào chấm «?» — xem lý do ở đầu file. ─────────────────────────── */}

      {/* Ca hình-đóng-băng: nhật ký đòi footage mà master không chứa. */}
      {runtime.overrunCount > 0 && (
        <Callout tone="error">
          {runtime.overrunCount === 1
            ? t(
                '1 clip runs past the end of the source: {requested}s requested, {available}s available. Trim it or load the right master.',
                {
                  requested: runtime.requested.toFixed(1),
                  available: runtime.available.toFixed(1),
                },
              )
            : t(
                '{count} clips run past the end of the source: {requested}s requested, {available}s available. Trim them or load the right master.',
                {
                  count: runtime.overrunCount,
                  requested: runtime.requested.toFixed(1),
                  available: runtime.available.toFixed(1),
                },
              )}
        </Callout>
      )}

      {retainedGroupCount > 0 && (
        <Callout tone="warn">
          {retainedGroupCount === 1
            ? t('1 section header is queued. Each contains its own child rows, so that footage is exported twice.')
            : t(
                '{count} section headers are queued. Each contains its own child rows, so that footage is exported twice.',
                { count: retainedGroupCount },
              )}
        </Callout>
      )}

      {/* Sức khoẻ của lượt nhập, giữ trên màn thay vì trong một hộp thoại không ai mở lại. Nhật ký
          là mô tả DUY NHẤT về một clip là cái gì, nên một dòng bị parser từ chối là một clip sẽ
          lặng lẽ không bao giờ được cắt. */}
      {(errorCount > 0 || warningCount > 0 || skippedRows.length > 0 || csvGroupCount > 0) && (
        /* HAI KHỐI DÙNG CHUNG MỘT PHẦN TỬ, VÀ CHỈ MỘT TRONG HAI LÀ CẢNH BÁO. «Log needs
           attention» nghĩa là có dòng parser từ chối — clip sẽ không bao giờ được cắt — và nó
           giữ tông đỏ, cỡ đầy đủ. «About this log» là nhánh không có gì sai, nên nó lấy cặp
           trầm. Danh sách bên trong và từng chữ trong đó giống hệt nhau ở cả hai nhánh. */
        <Callout
          tone={errorCount > 0 || skippedRows.length > 0 ? 'error' : 'neutral'}
          size={errorCount > 0 || skippedRows.length > 0 ? 'md' : 'sm'}
          title={
            errorCount > 0 || skippedRows.length > 0 ? t('Log needs attention') : t('About this log')
          }
        >
          <ul className="space-y-1">
            {skippedRows.length > 0 && (
              <li>{t('{count} row(s) skipped', { count: skippedRows.length })}</li>
            )}
            {errorCount > 0 && <li>{t('{count} error(s)', { count: errorCount })}</li>}
            {warningCount > 0 && <li>{t('{count} warning(s)', { count: warningCount })}</li>}
            {csvGroupCount > 0 && (
              <li title={t('A section header spans the rows inside it, so exporting one would write that footage a second time.')}>
                {t('{count} section header(s) left unticked', { count: csvGroupCount })}
              </li>
            )}
          </ul>
        </Callout>
      )}
      </div>
    </Card>
  );
}
