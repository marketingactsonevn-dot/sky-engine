/**
 * LƯỚI THUMBNAIL CỦA NGĂN MỞ RỘNG — ruột của cả hai nấc (Thư viện và Lịch sử) dưới dải đáy
 * `MiniMaxFooter`, không phải một tab riêng nào nữa.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VẤN ĐỀ 8 CỦA ĐẠI CA (28/08, mũi MM-UI) — «THẺ VIDEO QUÁ TO, CHIẾM TRỌN BỀ NGANG, PHÍ CHỖ»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐO TRÊN TRÌNH DUYỆT THẬT trước khi sửa (Chrome, cửa sổ 1512×950, `?mmDemo=historyLibrary`,
 * ngăn mở rộng đo bằng `getBoundingClientRect`) — jsdom không chạy layout nên bốn con số này
 * KHÔNG lấy được ở gate (§I-bis mục 16):
 *
 *   · ngăn mở rộng                1480 × 633 px
 *   · nấc THƯ VIỆN, mỗi thẻ        256 × 242 px  → hai bản ghi lấp **13,2%** diện tích ngăn
 *   · hàng nút trong thẻ           clientWidth 232, **scrollWidth 321** → **89 px bị cắt cụt**:
 *     nhãn «Dùng lại» và nút «Xoá» tràn ra ngoài thẻ, bấm không tới. Đây chính là chữ «xấu».
 *   · nấc LỊCH SỬ, mỗi hàng       1440 × 41 px  → **chiếm trọn bề ngang**, và **0 thumbnail**:
 *     một bảng nói về video mà không có lấy một hình.
 *
 * BỐN THỨ ĐỔI, mỗi thứ trả lời một con số trên:
 *   1. THẺ NHỎ LẠI CÒN 160 × ~146 (`w-40`, ô ảnh `h-24`). Diện tích một thẻ: 61 952 px² → 23 360
 *      px², **giảm 62%**; số thẻ lọt một hàng ở khổ đo trên: 5 → 8. Đúng nghĩa «lưới thumbnail
 *      dễ lướt».
 *   2. HÀNG NÚT BIẾN MẤT, HÀNH ĐỘNG XUỐNG KHAY HOVER. Bốn nút chữ trong một thẻ 160px thì lại
 *      tràn tiếp; bốn `IconButton` trong một khay `absolute` thì KHÔNG THỂ nong thẻ ra — cái
 *      tràn 89px không còn cửa nào tái diễn. Đây đúng thủ pháp thẻ nhỏ ngoài dải đã dùng
 *      (`MiniMaxFooter`, điểm 4 của đợt FOOTER) — nay hai tầng cùng một ngôn ngữ.
 *   3. NẤC LỊCH SỬ DÙNG CHUNG ĐÚNG LƯỚI ẤY, hết bảng chiếm trọn bề ngang. Bảng 9 cột KHÔNG bị
 *      vứt — nó CHUYỂN CHỖ vào `title` của thẻ (chế độ · chất lượng · kích thước · thời lượng ·
 *      seed · lúc tạo · trạng thái), đúng luật «đừng vứt thông tin, chuyển chỗ» Đại ca đặt cho
 *      vấn đề 7 và áp luôn cho vấn đề 8. Dòng chữ dưới thumbnail của nấc này là PROMPT — thứ
 *      người ta thật sự quét mắt tìm — chứ không phải tên file.
 *   4. MỘT DÒNG CHỮ, KHÔNG PHẢI HAI. Ngày·kích thước·frames xuống `title` cùng chỗ với trên.
 *      Thẻ ít chữ hơn thì mắt lướt nhanh hơn, và mọi thẻ cao BẰNG NHAU ở mọi nhánh (kể cả nhánh
 *      «file mất»), nên lưới không răng cưa — bất biến của đợt FOOTER được giữ nguyên.
 *
 * ĐÁNH ĐỔI ĐÃ BIẾT VÀ NÓI RA (luật §A-11 «không đánh đổi âm thầm»): thẻ cũ nhúng
 * `<video controls>` nên xem tại chỗ có thanh tua. Một thanh điều khiển native trong ô 160px là
 * một control giả (cùng lý do `MediaThumb` từ chối `controls`), nên nay: rê chuột thì thumbnail
 * TỰ PHÁT câm để lướt, bấm vào thẻ thì hiện file trong Finder để xem bằng trình phát thật. Mất
 * thanh tua trong ô nhỏ, được lại 62% diện tích và bốn hành động bấm được.
 *
 * PREVIEW LÀ <video> THẬT trong vỏ Tauri: đường đĩa → `asset://` qua `toFileSrc` (cùng đường
 * PreviewPanel dùng) — KHÔNG thêm một thư viện player nào. Ngoài vỏ (bản web/gate) thẻ giữ mặt
 * lõm + icon Film, không có <video> gãy src.
 *
 * DELETE: ConfirmPopover NÊU TÊN FILE, tiêu điểm mặc định vào nút an toàn (luật
 * 01/08 — không có đường Enter-phá). Chỉ xoá ĐÚNG video output đó + bản ghi history của nó.
 *
 * FILE MẤT (dời/xoá ngoài Finder): thẻ nói «File not found» + nút gỡ bản ghi — không error
 * loop, không video đen giả vờ. Nguồn sự thật là lượt probe của historyService.
 *
 * HÀNH ĐỘNG THỨ SÁU → MENU «…» (26/09). «Tiếp cảnh» (HM-AI-01) là nút thứ sáu: sáu nút `sm` =
 * 182 px > thẻ 160, nên nó từng bị bỏ khỏi thẻ. Nay khay giữ BỐN nút hay dùng + một nút «…»
 * (vẫn 5 × `sm` = 152 px), và «…» là `HeaderOverflow` — khuôn menu «…» SẴN CÓ của header hẹp.
 * Trong menu: «Tiếp cảnh» + «Thư mục» (mở thư mục xuất — không riêng gì thẻ này, nên hiếm nhất).
 * KHÔNG dùng `ContextMenu` của Cut dù nó portal: `src/minimax` không import `cut/` (bất biến khung
 * app mục 7, gate `check:cut:handoff`).
 *
 * `overflow-hidden` Ở NÚT CHÍNH, KHÔNG Ở VỎ THẺ (26/09): mọi hộp bật ra từ khay (menu «…», hộp
 * hỏi-xoá) là `absolute` trong thẻ — vỏ `overflow-hidden` cắt cụt chúng về đúng khung 160 px. Bo
 * góc + cắt tràn nay ở nút chính (phủ trọn thẻ), nên mặt thẻ y hệt còn hộp thì thoát ra ngoài.
 *
 * ⚠ Mọi phép hình dạng ở gate ghim BẤT BIẾN CLASS, KHÔNG đo pixel — jsdom không chạy layout
 *   (§I-bis mục 15/16). Bốn con số mở đầu khối này đo bằng trình duyệt thật, và cách đo lại
 *   nằm ngay trong `check:minimax:layout` dưới dạng bất biến class tương đương.
 */
import React from 'react';
import { Film, FolderOpen, ImagePlay, Play, RotateCcw, Scissors, Trash2 } from 'lucide-react';
import { ConfirmPopover, IconButton, PopoverAnchor } from '../../components/ui';
import { HeaderOverflow } from '../../components/HeaderOverflow';
import { useT } from '../../lib/i18n';
import type { MiniMaxHistoryItem } from '../core/types';
import { isTauri, toFileSrc } from '../host';
import { moVideoTrongFastCut } from '../hostShell';
import { openOutput } from '../services/generateService';
import { deleteOutput, removeStaleEntry } from '../services/historyService';
import { applyRunAgain } from '../services/reuseRun';
import { tiepCanh } from '../services/tiepCanh';
import { useStore } from '../store/useStore';

/* ══ MỘT MỤC TRÊN LƯỚI — hình dạng dữ liệu mà THẺ vẽ ═══════════════════════════════════════
   Cùng khuôn «làm phẳng trước, thẻ chỉ vẽ» mà dải đáy đã dùng (`MucDaXong` của MiniMaxFooter):
   hai nấc lấy chữ ở hai nguồn khác nhau, và chỗ DUY NHẤT được phép biết điều đó là hàm dựng
   danh sách — thẻ không bao giờ hỏi mình đang ở nấc nào. */
export interface MucLuoi {
  id: string;
  /** Dòng chữ DUY NHẤT dưới thumbnail — tên file (nấc Thư viện) hoặc prompt (nấc Lịch sử). */
  tieuDe: string;
  /** Mọi thứ đã dọn khỏi mặt thẻ, gộp thành một câu cho `title` — thông tin chuyển chỗ, không mất. */
  chiTiet: string;
  width: number;
  height: number;
  /** Thời lượng thật (giây); `0` = không đo được → GIẤU huy hiệu thay vì in «0.0s». */
  giay: number;
  outputPath: string;
  /** File name — the delete question must NAME the file, even when the text line shows the prompt. */
  fileName: string;
  missing: boolean;
  /** Bản ghi lượt chạy; `null` → nút «dùng lại tham số» mờ đi thay vì nói dối. */
  hist: MiniMaxHistoryItem | null;
}

/* ══ MỘT THẺ ═══════════════════════════════════════════════════════════════════════════════ */

function TheLuoi({ muc }: { muc: MucLuoi }) {
  const t = useT();
  const desktop = isTauri();
  const [src, setSrc] = React.useState<string | null>(null);
  const [hoiXoa, setHoiXoa] = React.useState(false);
  const [loiXoa, setLoiXoa] = React.useState<string | null>(null);
  const video = React.useRef<HTMLVideoElement>(null);
  /* Mã thô lần «Tiếp cảnh» hỏng gần nhất — nói bằng tooltip + chữ đỏ trên nút «…», cùng lệ nút
     xoá (không mọc dòng làm thẻ cao hơn hàng xóm). */
  const [loiTiep, setLoiTiep] = React.useState<string | null>(null);
  /* «Tiếp cảnh» thay đầu vào của cột Create — đang sinh thì mờ kèm lý do (tiepCanh cũng tự trả
     BUSY; mờ trước là để người dùng không phải bấm mới biết). */
  const genStatus = useStore((s) => s.genStatus);
  const dangSinh = genStatus === 'generating' || genStatus === 'cancelling';

  /* Đường đĩa → asset:// là async — convert một lần cho thẻ; file mất thì khỏi convert. */
  React.useEffect(() => {
    let song = true;
    if (desktop && !muc.missing) {
      void toFileSrc(muc.outputPath).then((url) => {
        if (song) setSrc(url);
      });
    } else {
      setSrc(null);
    }
    return () => {
      song = false;
    };
  }, [desktop, muc.missing, muc.outputPath]);

  const giay = muc.giay > 0 ? muc.giay.toFixed(1) : null;

  /* XEM NHANH KHI RÊ CHUỘT — thứ thay cho thanh tua đã bỏ (xem «ĐÁNH ĐỔI» ở đầu file). Câm và
     lặp; rời chuột là tua về 0 để lần rê sau bắt đầu lại từ đầu, không phải từ giữa.
     `catch` bắt buộc: `play()` trả Promise bị từ chối khi WebView chưa cho tự phát, và trong
     jsdom nó còn CHƯA ĐƯỢC CÀI (`not implemented`) — một gate mount lưới này không được nổ vì
     một tiện nghi. */
  const xemNhanh = (bat: boolean) => {
    const el = video.current;
    if (el === null) return;
    try {
      if (bat) void el.play?.()?.catch?.(() => {});
      else {
        el.pause?.();
        el.currentTime = 0;
      }
    } catch {
      /* Trình duyệt/khuôn thử không cho phát — thumbnail đứng yên, thẻ vẫn dùng được. */
    }
  };

  return (
    /* Vỏ `group` là mốc cho `group-hover` của khay hành động — cùng thủ pháp thẻ nhỏ ngoài dải:
       MỘT nút chính + khay nổi lên làm ANH EM của nút, không lồng vào trong (nút lồng nút là
       HTML không hợp lệ). Chiều rộng CỐ ĐỊNH `w-40` để lưới thẳng cột ở mọi bề ngang ngăn. */
    <div
      data-minimax-library-card=""
      className="group relative w-40 rounded-control bg-sunken"
      onMouseEnter={() => xemNhanh(true)}
      onMouseLeave={() => xemNhanh(false)}
    >
      <button
        type="button"
        disabled={!desktop || muc.missing}
        /* `title` gánh TRỌN phần dữ liệu đã dọn khỏi mặt thẻ (xem điểm 3+4 đầu file) — đây là
           chỗ «chuyển tới» của tám cột bảng Lịch sử cũ và của dòng phụ Thư viện cũ. */
        title={
          !desktop
            ? `${muc.chiTiet}\n${t('Available in the desktop app.')}`
            : muc.missing
              ? `${muc.chiTiet}\n${t('This file is no longer on disk.')}`
              : `${muc.chiTiet}\n${t('Reveals the finished video in Finder.')}`
        }
        onClick={() => void openOutput(muc.outputPath)}
        className="flex w-full flex-col overflow-hidden rounded-control text-left transition-colors hover:bg-surface disabled:opacity-60"
      >
        {/* ── Ô ẢNH: cao CỐ ĐỊNH `h-24` cho MỌI thẻ, dù video dọc hay ngang. Bản trước đổi chiều
              cao ô theo hướng video và lưới thành răng cưa; giữ nguyên bài học ấy. ─────────── */}
        <span data-minimax-library-tile="" className="relative block h-24 w-full overflow-hidden bg-canvas">
          {/* KHUNG LETTERBOX mang đúng tỉ lệ video — khuôn §I-bis mục 15: bộ ba
              `absolute inset-0 m-auto` + `max-h-full max-w-full` + `aspect-ratio`, KHÔNG PHẢI
              `w-full` + `max-h-full` (cặp ấy đo được trên trình duyệt thật là vỡ tỉ lệ im lặng). */}
          <span
            data-minimax-library-frame={`${muc.width}x${muc.height}`}
            style={{ aspectRatio: `${muc.width} / ${muc.height}` }}
            className="absolute inset-0 m-auto flex max-h-full max-w-full items-center justify-center overflow-hidden bg-sunken"
          >
            {src !== null && !muc.missing ? (
              <video
                ref={video}
                src={src}
                muted
                loop
                playsInline
                preload="metadata"
                aria-label={muc.tieuDe}
                className="h-full w-full object-cover"
              />
            ) : (
              <Film className="size-5 text-ink-soft" aria-hidden />
            )}
          </span>
          {/* THỜI LƯỢNG — huy hiệu góc ô ảnh, đúng chỗ mắt đã quen tìm nó trên một thumbnail.
              Không đo được thì huy hiệu VẮNG MẶT: «0.0s» là con số sai, góc trống không nói gì. */}
          {giay !== null ? (
            <span className="absolute right-1 bottom-1 rounded-chip bg-canvas/90 px-1 text-label-xs tabular-nums text-ink-soft">
              {`${giay}s`}
            </span>
          ) : null}
        </span>

        {/* ── MỘT dòng chữ, LUÔN có mặt. Thẻ mất dòng là thẻ đổi chiều cao (§I-10). ────────── */}
        <span
          className={`block w-full truncate px-2 py-1.5 text-caption ${muc.missing ? 'text-danger' : ''}`}
        >
          {muc.missing ? `${muc.tieuDe} — ${t('File missing')}` : muc.tieuDe}
        </span>
      </button>

      {/* ── KHAY HÀNH ĐỘNG — chỉ hiện khi rê chuột hoặc khi tiêu điểm bàn phím vào trong thẻ.
            `pointer-events-none` đi KÈM `opacity-0`: một nút trong suốt vẫn nhận cú bấm, tức nó
            nuốt cú bấm nhắm vào thumbnail bên dưới. `focus-within` là đường của người dùng bàn
            phím — và nó còn là thứ GIỮ hộp hỏi-xoá không biến mất giữa chừng (xem chú thích
            cùng cớ ở `MiniMaxFooter`). Khay `absolute` nên nó KHÔNG THỂ nong thẻ ra: đó là cách
            cái tràn 89px đo được ở bản cũ hết đường tái diễn. ─────────────────────────────── */}
      <div
        data-minimax-library-tray=""
        className={
          'pointer-events-none absolute top-1 right-1 z-10 flex items-center gap-0.5 ' +
          'rounded-chip bg-surface px-0.5 opacity-0 transition-opacity ' +
          'group-hover:pointer-events-auto group-hover:opacity-100 ' +
          'focus-within:pointer-events-auto focus-within:opacity-100'
        }
      >
        <IconButton
          size="sm"
          data-minimax-library-reuse=""
          disabled={muc.hist === null}
          aria-label={t('Use again')}
          /* Bản PHÓNG TO không có lượt chạy nào để dựng lại (không prompt, không seed, không
             preset) — nó rơi vào đúng nhánh `hist === null` và câu giải thích nói ra điều đó. */
          title={
            muc.hist === null
              ? t('This video has no saved run to restore.')
              : t('Copy this run’s prompt, mode, quality, size, length, memory mode and seed back into the controls')
          }
          onClick={() => {
            if (muc.hist !== null) applyRunAgain(muc.hist);
          }}
        >
          <RotateCcw />
        </IconButton>
        <IconButton
          size="sm"
          data-minimax-library-open=""
          disabled={!desktop || muc.missing}
          aria-label={t('Open')}
          title={
            !desktop
              ? t('Available in the desktop app.')
              : muc.missing
                ? t('This file is no longer on disk.')
                : t('Reveals the finished video in Finder.')
          }
          onClick={() => void openOutput(muc.outputPath)}
        >
          <Play />
        </IconButton>
        {/* HM-AI-01 — video của Thư viện thành nguồn Fast Cut qua CÙNG cơ chế với Download
            (`lib/moTrongFastCut.ts`). Năm nút `sm` = 152 px (kể cả «…»), vẫn lọt thẻ `w-40` (160). */}
        <IconButton
          size="sm"
          data-minimax-library-fastcut=""
          disabled={!desktop || muc.missing}
          aria-label={t('Open in Fast Cut')}
          title={
            !desktop
              ? t('Available in the desktop app.')
              : muc.missing
                ? t('This file is no longer on disk.')
                : t('Open in Fast Cut — the file becomes the cut source')
          }
          onClick={() => moVideoTrongFastCut(muc.outputPath)}
        >
          <Scissors />
        </IconButton>
        {/* «…» — hai hành động hiếm hơn (xem đầu file), qua ĐÚNG khuôn `HeaderOverflow` của header
            hẹp: nút «…» + `PopoverAnchor` (Esc · bấm ra ngoài · tiêu điểm về nút) + mỗi mục một dòng
            icon + chữ. Hộp nằm TRONG khay nên `focus-within`/`group-hover` giữ khay hiện suốt lúc
            menu mở, và Tab đi từ «…» vào hai mục như mọi nút khác. */}
        <HeaderOverflow
          size="sm"
          variant="ghost"
          nhan={t('More actions')}
          title={
            loiTiep !== null
              ? `${t('Could not read the last frame of this video — try again, or pick a start frame by hand.')} (${loiTiep})`
              : undefined
          }
          className={loiTiep !== null ? 'text-danger' : undefined}
          muc={[
            {
              key: 'tiep-canh',
              icon: <ImagePlay />,
              label: t('Continue scene'),
              disabled: !desktop || muc.hist === null || muc.missing || dangSinh,
              title: !desktop
                ? t('Available in the desktop app.')
                : muc.hist === null
                  ? t('This video has no saved run to continue from.')
                  : muc.missing
                    ? t('This file is no longer on disk.')
                    : dangSinh
                      ? t('A video is being generated — continue the scene after it finishes.')
                      : t('Set up the next scene: this video’s real last frame becomes the start frame (F2V), with the same prompt, seed, quality, size and length. Nothing runs until you press Generate.'),
              onClick: () => {
                if (muc.hist === null) return;
                setLoiTiep(null);
                void tiepCanh(muc.hist).then((kq) => {
                  if (!kq.ok) setLoiTiep(kq.code);
                });
              },
            },
            {
              key: 'thu-muc',
              icon: <FolderOpen />,
              label: t('Folder'),
              disabled: !desktop,
              title: desktop ? t('Opens the MiniMax output folder in Finder.') : t('Available in the desktop app.'),
              onClick: () => void openOutput(),
            },
          ]}
        />
        {muc.missing ? (
          /* File đã mất thì không có gì để hỏi lại: chỉ còn một bản ghi mồ côi, và gỡ nó là một
             nút, KHÔNG phải một lỗi lặp (cùng luật của dải đáy). */
          <IconButton
            size="sm"
            data-minimax-library-remove=""
            aria-label={t('Remove')}
            title={t('Remove this entry from history — the file is already gone.')}
            onClick={() => removeStaleEntry(muc.id)}
          >
            <Trash2 />
          </IconButton>
        ) : (
          <PopoverAnchor
            popover={
              hoiXoa ? (
                <ConfirmPopover
                  title={t('Delete this video from disk?')}
                  detail={`${muc.fileName} — ${t('Only this generated video is deleted. Source files and models are never touched.')}`}
                  confirmLabel={t('Delete video')}
                  cancelLabel={t('Cancel')}
                  onCancel={() => setHoiXoa(false)}
                  onConfirm={() => {
                    setHoiXoa(false);
                    setLoiXoa(null);
                    void deleteOutput(muc.id, muc.outputPath).then((code) => {
                      if (code !== null) setLoiXoa(code);
                    });
                  }}
                />
              ) : null
            }
            onDismiss={() => setHoiXoa(false)}
          >
            <IconButton
              size="sm"
              data-minimax-library-delete=""
              disabled={!desktop}
              aria-label={t('Delete')}
              /* Lỗi xoá nói bằng TOOLTIP + nút đỏ, KHÔNG bằng một dòng mọc thêm dưới thẻ: một
                 dòng mọc thêm là thẻ đó cao hơn hàng xóm — đúng cái răng cưa đã dọn. */
              title={
                loiXoa !== null
                  ? loiXoa === 'BUSY'
                    ? t('This video is still being rendered — cancel the run instead.')
                    : t('Could not delete the file — check Finder permissions.')
                  : desktop
                    ? t('Deletes this video file — asks first, names the file.')
                    : t('Available in the desktop app.')
              }
              className={loiXoa !== null ? 'text-danger' : undefined}
              onClick={() => setHoiXoa((v) => !v)}
            >
              <Trash2 />
            </IconButton>
          </PopoverAnchor>
        )}
      </div>
    </div>
  );
}

/* ══ LƯỚI — dùng chung cho cả hai nấc ══════════════════════════════════════════════════════ */

/**
 * Khung lưới, tách riêng để nấc Lịch sử (`HistoryPanel`) dùng lại NGUYÊN cái này thay vì chép
 * một bản thứ hai. Một lưới, hai nấc — cùng lẽ mà dải đáy chỉ có một loại thẻ.
 */
export function LuoiThumbnail({ muc, rong }: { muc: readonly MucLuoi[]; rong: string }) {
  if (muc.length === 0) {
    return <div className="p-4 text-caption text-ink-soft">{rong}</div>;
  }
  return (
    /* LƯỚI XUỐNG DÒNG (`flex-wrap`), không hàng ngang cuộn: ngăn mở rộng cao 2/3 màn hình và
       cuộn DỌC ở tầng cha (`MiniMaxFooter`), nên chiều đúng để xếp thêm thẻ là xuống dưới.
       `items-start` để thẻ nào cũng bám mép trên hàng của nó. */
    <div data-minimax-library-grid="" className="flex flex-wrap items-start gap-3 p-1">
      {muc.map((m) => (
        <TheLuoi key={m.id} muc={m} />
      ))}
    </div>
  );
}

export function LibraryPanel() {
  const t = useT();
  /* Selector nguyên thuỷ / tham chiếu sẵn có — không .map trong selector (React #185). */
  const library = useStore((s) => s.library);
  const history = useStore((s) => s.history);
  const missingOutputIds = useStore((s) => s.missingOutputIds);

  const muc: MucLuoi[] = library.map((item) => {
    /* Library dựng TỪ history (một nguồn) nên id trùng — tra lại để thẻ có prompt/preset/seed
       mà mời «dùng lại tham số». Không tra được thì nút ấy mờ, không biến mất (§I-10). */
    const hist = history.find((h) => h.id === item.id) ?? null;
    return {
      id: item.id,
      tieuDe: item.fileName,
      /* Ngày · kích thước · số frame · mức phóng — trọn dòng phụ CŨ, nay ở tooltip. Bản PHÓNG TO
         đeo mức phóng: trong một lưới trộn hai loại file, «2×» là chữ duy nhất phân biệt bản nội
         suy của ffmpeg với video H3 sinh ra. */
      chiTiet: [
        new Date(item.createdAt).toLocaleString(),
        `${item.width}×${item.height}`,
        item.frames !== undefined ? `${item.frames}f` : null,
        item.seconds > 0 ? `${item.seconds.toFixed(1)}s` : null,
        item.factor === undefined
          ? null
          : item.engine === 'ai'
            ? t('Enlarged with AI (Real-ESRGAN compact).')
            : t('Enlarged with an image algorithm — not AI.'),
      ]
        .filter((x): x is string => x !== null)
        .join(' · '),
      width: item.width,
      height: item.height,
      giay: item.seconds,
      outputPath: item.outputPath,
      fileName: item.fileName,
      missing: missingOutputIds.includes(item.id),
      hist,
    };
  });

  return (
    <LuoiThumbnail
      muc={muc}
      rong={t('The library is empty — every finished video is kept here for replay and reuse.')}
    />
  );
}
