/**
 * DẢI ĐÁY CỦA MINIMAX — «điểm 9» trong 12 điểm sửa của Đại ca (28/08): History và Library thôi
 * làm hai TAB LỚN trong thân, xuống thành một dải ngang ở đáy workspace.
 *
 * VÌ SAO XUỐNG ĐÁY: hai bảng đó là thứ ĐÃ XONG — chúng không tham gia vào việc đang làm (mô tả
 * video → bấm Generate → xem kết quả). Đứng ngang hàng với Models/Settings trong một thẻ tab
 * giữa thân, chúng ăn chiều cao của sân khấu preview mà chẳng ai mở tới trong lúc sáng tác.
 * Ở đáy, chúng thành cái DOCK: liếc thấy vài video gần nhất, cần xem đủ thì mở ra.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐỢT THIẾT KẾ LẠI 28/08 (mũi FOOTER) — Đại ca: «cần design rõ đẹp như của bên retouch»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản trước đúng chức năng nhưng nhìn còn thô. Năm thứ làm dải phim Retouch (`Filmstrip.tsx`,
 * vừa thiết kế lại 27/08 theo tinh thần «less chrome») trông ĐẸP VÀ RÕ, và đây là cách mỗi thứ
 * được dịch sang nhu cầu của MiniMax — KHÔNG chép nguyên Filmstrip, vì mỗi ô bên đó là một tấm
 * ảnh ĐANG CHỜ SỬA còn mỗi thẻ ở đây là một video ĐÃ XONG:
 *
 *   1. CHIỀU CAO ỔN ĐỊNH. Bên đó `h-shell-filmstrip`; ở đây `h-shell-strip` (128px) và con số ấy
 *      là TỔNG CÁC PHẦN, khai ngay trong `index.css`: 16 đệm + 28 hàng đầu + 12 khe + 56 hàng
 *      thẻ + 16 đệm. Bản trước để nút mũi tên ở cỡ `md` (32px) nên hàng đầu cao 32 chứ không 28
 *      — dải tràn 4px so với chính con số nó khai. Đợt này mọi thứ trên hàng đầu về CÙNG MỘT
 *      BẬC 28 (`h-control-sm`): segmented `sm` · IconButton `sm` · chip đếm 20 căn giữa. Đó
 *      đúng là lỗi «Mixed control heights on one row» mà `LUAT-GIAO-DIEN.md` §3 gọi tên.
 *   2. THUMBNAIL ĐỀU TĂM TẮP. Bên đó mọi ô là 40×52. Ở đây mọi ô ảnh là 96×56 dán sát mép trái
 *      thẻ — nhưng video thì có tỉ lệ, nên BÊN TRONG ô là một KHUNG LETTERBOX mang đúng
 *      `aspect-ratio` của video (9:16 ra một dải dọc hẹp, 16:9 lấp gần kín ô). Ô đều, khung thật.
 *   3. CHỮ PHỤ ĐÚNG BẬC TOKEN. Dòng tên ở `text-body-md` (thứ mắt quét tìm), dòng phụ ở
 *      `text-caption text-ink-soft`, thời lượng ở `text-label-xs` trong huy hiệu góc ô ảnh.
 *   4. NHÓM NÚT GỌN. Bên đó gom 23 icon thường trực xuống 13 bằng cách cho chúng sống sau
 *      popover. Ở đây đi xa hơn một bậc: thẻ KHÔNG có một nút nào lúc nghỉ — ba hành động (dùng
 *      lại tham số · mở thư mục · xoá) nằm trong một khay chỉ hiện khi rê chuột hoặc khi tiêu
 *      điểm bàn phím rơi vào thẻ. Mười hai thẻ × ba nút = 36 icon thường trực nếu làm ngược lại.
 *   5. TRẠNG THÁI RỖNG CÓ LỜI CHỈ ĐƯỜNG + BADGE ĐẾM. Rỗng không còn là một câu chữ nhỏ lửng lơ
 *      mà là một THẺ MA đúng hình dạng thẻ thật (ô ảnh + hai dòng), nên dải rỗng và dải đầy là
 *      cùng một bố cục. Số đếm là một `<Chip>` ngay cạnh segmented, không phải một câu văn.
 *
 * KHUNG LETTERBOX DÙNG ĐÚNG BÀI HỌC §I-bis mục 15 CỦA `BAY-FAST-CUT.md`: bộ ba
 * `absolute inset-0 m-auto` + `max-h-full max-w-full` + `aspect-ratio`, KHÔNG PHẢI
 * `w-full` + `max-h-full`. Cặp sau đo được ngày 28/08 trên trình duyệt thật là VỠ TỈ LỆ IM LẶNG
 * (khai 768/1344 mà hộp ra 1060×498 nằm ngang) vì bề ngang bị ghim trước rồi chiều cao bị cắt
 * cụt. Gate `check:minimax:layout` cấm chính cặp class ấy.
 *
 * VÌ SAO HISTORY LÀ MỘT TAB NHỎ TRONG CÙNG DẢI (Đại ca cho tự quyết): Library và History là hai
 * CÁCH NHÌN của đúng một nguồn (`libraryTuNguon` dựng library từ history) — cùng số bản ghi,
 * cùng thứ tự, chỉ khác cột. Hai dải riêng là vẽ cùng một dữ liệu hai lần và bắt người dùng
 * nhớ dải nào có gì; một dải + một SegmentedControl 2 nấc là đúng ngôn ngữ đã dùng ở tab phụ
 * bên trên, không thêm loại chrome mới. Nấc đang chọn cũng CHÍNH LÀ nội dung của ngăn mở rộng —
 * một mô hình trong đầu, không phải hai. Từ đợt này HAI NẤC DÙNG CHUNG MỘT LOẠI THẺ: đổi nấc
 * chỉ đổi CHỮ trên thẻ (tên file ↔ prompt, kích thước ↔ chế độ), không đổi hình dạng hàng — dải
 * nhảy hình mỗi lần bấm nấc là thứ làm nó trông «chưa xong».
 *
 * THE EXPANDED DRAWER USES `absolute`, NOT `position: fixed` (§P-5 of `docs/BAY-CHUNG.md`):
 * the app sets `zoom: var(--ui-zoom)` on `:root`, so a `fixed` element is scaled by the zoom while
 * `getBoundingClientRect()` already returns scaled coordinates — every hand measurement drifts. This
 * drawer belongs to the WORKSPACE, not an app-level modal (Control Center is app-level), so it is
 * anchored to the workspace root (`relative` in `MiniMaxWorkspace`) and avoids the trap entirely.
 * No portal: the DOM puts it BEFORE `{overlays}`, so Control Center/toasts still paint on top.
 *
 * ĐÓNG: Esc (nghe trên `window`, chỉ treo khi đang mở) và bấm ra ngoài (lớp phủ trong suốt bắt
 * click — cùng thủ pháp ControlCenter). Đóng xong trả tiêu điểm về đúng nút đã mở nó.
 *
 * NGĂN LÀ MODAL — QUYẾT 26/09, và hợp đồng bàn phím đi theo quyết định ấy. Lớp phủ bắt MỌI cú bấm
 * ra ngoài (bấm là đóng), ngăn phủ 2/3 workspace, Esc đóng, tiêu điểm vào rồi về — đó là một hộp
 * modal, nên `aria-modal="true"` ở lại và phần còn thiếu được bù: Tab/⇧Tab QUẤN VÒNG trong ngăn
 * (trước đây Tab đi xuyên xuống cột Create sau lớp phủ — thứ chuột không với tới được). Ngoại lệ
 * DUY NHẤT của modal là lượt đang chạy: dải «đang render» (`LuotDangChay`, z-40) nổi TRÊN lớp phủ
 * cho chuột, và ⌘. được `usePhimTatMiniMax` cho qua khi hộp modal duy nhất là ngăn này — cửa mở
 * ĐÚNG MỘT phím ở ĐÚNG MỘT bảng, không gỡ lá chắn `aria-modal` của bảng nào khác.
 *
 * ⚠ MỌI PHÉP VỀ HÌNH DẠNG CỦA FILE NÀY (gate `check:minimax:layout`) GHIM BẤT BIẾN CLASS/TOKEN,
 *   KHÔNG ĐO PIXEL — jsdom không chạy layout (§I-bis mục 16). Gate đọc được «ô ảnh khai `w-24 h-full`»
 *   và «khung khai đúng `aspect-ratio` của video», nhưng KHÔNG chứng minh được hộp thật trên
 *   màn hình ra bao nhiêu pixel. Bản chụp DOM cho mắt người soi chỉ chụp một lượt tay 28/08 (không
 *   còn trong kho) — hộp thật phải soi trên bản cài.
 */
import React from 'react';
import { ChevronUp, Clapperboard, Film, FolderOpen, RotateCcw, Trash2, X } from 'lucide-react';
import { Card, Chip, ConfirmPopover, IconButton, PopoverAnchor, SegmentedControl } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { useShellNgan } from '../../hooks/useShellNgan';
import { cn } from '../../components/ui/cn';
import { actualSecondsForFrames } from '../core/timing';
import type { MiniMaxHistoryItem, MiniMaxLibraryItem } from '../core/types';
import { isTauri, toFileSrc } from '../host';
import { openOutput } from '../services/generateService';
import { deleteOutput, removeStaleEntry } from '../services/historyService';
import { applyRunAgain } from '../services/reuseRun';
import { useStore } from '../store/useStore';
import { HistoryPanel } from './HistoryPanel';
import { LibraryPanel } from './LibraryPanel';
import { DaiHangCho, HangChoPanel, demHangCho } from './HangChoPanel';

/** Hai cách nhìn của cùng một nguồn — state cục bộ, không phải dữ liệu sáng tác. */
/* HM-AI-16: nấc thứ ba «Hàng đợi» — sổ hàng chờ nhiều lượt (ruột ở `HangChoPanel.tsx`). */
type FooterTab = 'library' | 'history' | 'queue';

/** Mọi thứ trình duyệt cho Tab dừng — cùng bộ chọn với `cut/hooks/useDialogKeys.ts` (bẫy Tab của
    hộp thoại); `:not([disabled])` vì quấn vòng lên một nút mờ là tiêu điểm đi mất. */
const DICH_TAB =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Bao nhiêu thẻ được vẽ trong dải trước khi bắt người ta mở ngăn ra. Dải cuộn ngang được, nên
    con số này không phải giới hạn nội dung mà là giới hạn SỐ <video> cùng sống một lúc — mỗi thẻ
    là một decoder của WebView. Muốn xem hết thì mở ngăn, nơi LibraryPanel đã lo phần đó. */
const SO_THE_TRONG_DAI = 12;

/** Nhãn mode dùng ĐÚNG chữ của ModeTabs và HistoryPanel — cùng một thứ, một tên. */
const MODE_LABELS: Record<string, string> = {
  t2v: 'Text to Video',
  i2v: 'Start Frame',
  reference: 'Reference',
};

/* ══ MỘT MỤC ĐÃ XONG — hình dạng dữ liệu mà THẺ vẽ ═════════════════════════════════════════ */

/**
 * Bản ghi ĐÃ ĐƯỢC LÀM PHẲNG cho một thẻ, dựng trong lượt render của dải chứ không phải trong
 * selector zustand (selector dựng object mới là React #185 — luật `check:selectors`).
 *
 * Vì sao có kiểu này thay vì truyền thẳng `MiniMaxLibraryItem`/`MiniMaxHistoryItem`: hai nấc
 * dùng CHUNG một thẻ, nên chỗ duy nhất được phép biết «nấc nào lấy chữ ở đâu» là hàm dựng danh
 * sách ngay dưới. Thẻ chỉ vẽ, không hỏi mình đang ở nấc nào.
 */
interface MucDaXong {
  id: string;
  /** Dòng một — tên file (nấc Thư viện) hoặc prompt (nấc Lịch sử). */
  tieuDe: string;
  /** Dòng hai — ngày · kích thước, hoặc ngày · chế độ. Luôn có chữ, thẻ không bao giờ mất dòng. */
  dongPhu: string;
  width: number;
  height: number;
  /** Thời lượng thật (giây); `0` = không đo được → thẻ GIẤU huy hiệu thay vì in «0.0s». */
  giay: number;
  outputPath: string;
  /** File name — the delete question must NAME the file, even when line one shows the prompt. */
  fileName: string;
  /** File còn trên đĩa không (đo bằng probe của historyService, không đoán). */
  missing: boolean;
  /** Bản ghi lượt chạy, `null` khi không tra được → nút «dùng lại tham số» mờ đi thay vì nói dối. */
  hist: MiniMaxHistoryItem | null;
}

/** Ngày ngắn cho dòng phụ — cùng `toLocaleDateString` mà LibraryPanel đã dùng, một cách hiện ngày. */
function ngayNgan(iso: string): string {
  return new Date(iso).toLocaleDateString();
}

/**
 * Làm phẳng nấc đang chọn thành danh sách thẻ. Nhận `t` chứ không tự gọi `useT()`: đây là một
 * hàm thuần chạy trong lượt render của dải, không phải một component.
 */
function dungDanhSach(
  tab: FooterTab,
  library: readonly MiniMaxLibraryItem[],
  history: readonly MiniMaxHistoryItem[],
  missingIds: readonly string[],
  t: (s: string) => string,
): MucDaXong[] {
  if (tab === 'library') {
    return library.map((item) => {
      /* Library dựng TỪ history (một nguồn) nên id trùng — tra lại để thẻ có prompt/preset/seed
         mà mời «dùng lại tham số». Không tra được thì nút ấy mờ, không biến mất (§I-10). */
      const hist = history.find((h) => h.id === item.id) ?? null;
      return {
        id: item.id,
        tieuDe: item.fileName,
        /* Bản PHÓNG TO đeo mức phóng ngay trên dòng phụ: trong một dải trộn hai loại file,
           «2×» là chữ duy nhất phân biệt bản nội suy của ffmpeg với video H3 sinh ra — và từ
           HM-AI-30 «2× AI» phân biệt bản Real-ESRGAN với bản nội suy (chữ «AI» là tên riêng). */
        dongPhu: `${ngayNgan(item.createdAt)} · ${item.width}×${item.height}${
          item.factor !== undefined ? ` · ${item.factor}×${item.engine === 'ai' ? ' AI' : ''}` : ''
        }`,
        width: item.width,
        height: item.height,
        giay: item.seconds,
        outputPath: item.outputPath,
        fileName: item.fileName,
        missing: missingIds.includes(item.id),
        hist,
      };
    });
  }
  return history.map((item) => {
    const lib = library.find((l) => l.id === item.id) ?? null;
    return {
      id: item.id,
      tieuDe: item.prompt,
      dongPhu: `${ngayNgan(item.createdAt)} · ${t(MODE_LABELS[item.mode] ?? item.mode)}`,
      width: item.width,
      height: item.height,
      giay: actualSecondsForFrames(item.frames),
      outputPath: item.outputPath,
      /* Bản ghi history không mang tên file — cắt từ đường đĩa, cùng phép mà library dùng. */
      fileName: lib?.fileName ?? item.outputPath.split('/').pop() ?? item.outputPath,
      missing: missingIds.includes(item.id),
      hist: item,
    };
  });
}

/* ══ THẺ TRONG DẢI ═════════════════════════════════════════════════════════════════════════ */

function TheDaXong({ muc }: { muc: MucDaXong }) {
  const t = useT();
  const desktop = isTauri();
  const [src, setSrc] = React.useState<string | null>(null);
  const [hoiXoa, setHoiXoa] = React.useState(false);
  const [loiXoa, setLoiXoa] = React.useState<string | null>(null);

  /* Cùng đường của LibraryPanel: đường đĩa → asset:// là async, convert một lần cho thẻ.
     File mất thì khỏi convert — một <video> gãy src là một ô đen nói dối. */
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

  return (
    /* Vỏ `group` là mốc cho `group-hover` của khay hành động — đúng thủ pháp `ThumbButton` của
       dải phim Retouch: một `<div class="group relative">` bọc MỘT nút chính + các thứ nổi lên
       trên nó làm ANH EM của nút, không lồng vào trong (nút lồng nút là HTML không hợp lệ và
       React sẽ cảnh báo). `overflow-hidden` để ô ảnh dán được vào mép trái đã bo góc. */
    <div
      data-minimax-strip-card=""
      className="group relative h-14 w-64 shrink-0 overflow-hidden rounded-control"
    >
      <button
        type="button"
        disabled={!desktop || muc.missing}
        title={
          !desktop
            ? t('Available in the desktop app.')
            : muc.missing
              ? t('This file is no longer on disk.')
              : t('Reveals the finished video in Finder.')
        }
        onClick={() => void openOutput(muc.outputPath)}
        className="flex h-full w-full items-center bg-sunken text-left transition-colors hover:bg-surface disabled:opacity-60"
      >
        {/* ── Ô ẢNH: 96×56, ĐỀU cho mọi thẻ. Dán sát mép trái, không đệm — một tấm ảnh nổi giữa
              một ô đệm trông như bị đặt nhầm chỗ, còn dán mép thì thẻ đọc ra là «một video». ── */}
        <span
          data-minimax-strip-tile=""
          className="relative h-full w-24 shrink-0 overflow-hidden bg-canvas"
        >
          {/* KHUNG LETTERBOX — mang ĐÚNG tỉ lệ của video. `aspect-ratio` inline vì con số đến từ
              DỮ LIỆU (bản ghi), không từ bảng token. Bộ ba absolute+inset-0+m-auto là khuôn đúng
              (§I-bis mục 15, xem đầu file): cả hai trục cùng bị ô chứa ràng buộc nên hộp co theo
              cạnh chật hơn và tự căn giữa. Gate KHÔNG đo pixel — bất biến class, §I-bis mục 16. */}
          <span
            data-minimax-strip-frame={`${muc.width}x${muc.height}`}
            style={{ aspectRatio: `${muc.width} / ${muc.height}` }}
            className="absolute inset-0 m-auto flex max-h-full max-w-full items-center justify-center overflow-hidden bg-sunken"
          >
            {src !== null ? (
              /* `preload="metadata"` là đủ để WebView vẽ khung đầu; không `controls`, không
                 autoplay — mười hai player tự chạy dưới đáy màn hình là mười hai thứ giành sự
                 chú ý. `object-cover` chứ không `contain`: khung ĐÃ mang đúng tỉ lệ rồi, nên
                 cover ở đây không cắt gì cả mà chỉ chặn viền hở do làm tròn nửa pixel. */
              <video src={src} preload="metadata" muted className="h-full w-full object-cover" />
            ) : (
              <Film className="size-4 text-ink-soft" aria-hidden />
            )}
          </span>
          {/* THỜI LƯỢNG — huy hiệu góc ô ảnh, đúng chỗ mắt đã quen tìm nó trên một thumbnail
              video. Nền `canvas/90` để đọc được trên cả khung sáng lẫn khung tối.
              KHÔNG đo được (bản ghi phóng to của file cũ) thì huy hiệu VẮNG MẶT — «0.0s» là
              một con số sai, còn một góc trống thì không nói gì cả. */}
          {giay !== null ? (
            <span className="absolute right-1 bottom-1 rounded-chip bg-canvas/90 px-1 text-label-xs tabular-nums text-ink-soft">
              {`${giay}s`}
            </span>
          ) : null}
        </span>

        {/* ── HAI DÒNG CHỮ. Dòng hai LUÔN có mặt — thẻ mất dòng là thẻ đổi chiều cao. ────────── */}
        <span className="flex min-w-0 flex-1 flex-col px-3">
          <span className="truncate text-body-md" title={muc.tieuDe}>{muc.tieuDe}</span>
          <span className="truncate text-caption text-ink-soft">
            {muc.missing ? (
              <span className="text-danger">{`${muc.dongPhu} · ${t('File missing')}`}</span>
            ) : (
              muc.dongPhu
            )}
          </span>
        </span>
      </button>

      {/* ── KHAY HÀNH ĐỘNG — chỉ hiện khi rê chuột hoặc khi tiêu điểm bàn phím vào trong thẻ.
            `pointer-events-none` đi KÈM `opacity-0`: một nút trong suốt vẫn nhận cú bấm, tức nó
            sẽ nuốt cú bấm nhắm vào chữ bên dưới. `focus-within` là đường của người dùng bàn phím
            — không có nó thì Tab rơi vào ba nút vô hình, đúng cái bẫy mà `SelectBox` của dải
            phim Retouch chừa lại. ─────────────────────────────────────────────────────────── */}
      <div
        className={
          'pointer-events-none absolute inset-y-1 right-1 z-10 flex items-center gap-1 ' +
          'rounded-chip bg-surface px-1 opacity-0 transition-opacity ' +
          'group-hover:pointer-events-auto group-hover:opacity-100 ' +
          'focus-within:pointer-events-auto focus-within:opacity-100'
        }
      >
        <IconButton
          size="sm"
          data-minimax-strip-reuse=""
          disabled={muc.hist === null}
          aria-label={t('Use again')}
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
          data-minimax-strip-folder=""
          disabled={!desktop}
          aria-label={t('Folder')}
          title={desktop ? t('Opens the MiniMax output folder in Finder.') : t('Available in the desktop app.')}
          onClick={() => void openOutput()}
        >
          <FolderOpen />
        </IconButton>
        {muc.missing ? (
          /* File đã mất thì không có gì để hỏi lại: chỉ còn một bản ghi mồ côi, và gỡ nó là một
             nút, KHÔNG phải một lỗi lặp (cùng luật của LibraryPanel/HistoryPanel). */
          <IconButton
            size="sm"
            data-minimax-strip-remove=""
            aria-label={t('Remove')}
            title={t('Remove this entry from history — the file is already gone.')}
            onClick={() => removeStaleEntry(muc.id)}
          >
            <Trash2 />
          </IconButton>
        ) : (
          <PopoverAnchor
            /* BUNG LÊN: thẻ nằm trong dải sát cạnh dưới cửa sổ, một hộp mở xuống là hộp mở ra
               ngoài màn hình — và thứ bị cắt đầu tiên chính là nút Huỷ.

               THỨ GIỮ CHO HỘP NÀY KHÔNG BIẾN MẤT GIỮA CHỪNG LÀ `focus-within`, KHÔNG PHẢI HOVER
               — đừng gỡ nó khỏi khay bên trên. Hộp hỏi-lại nằm TRONG khay, mà khay chỉ hiện khi
               rê chuột; hộp thì bung LÊN, tức nằm NGOÀI thẻ. Rê chuột từ thẻ lên hộp là con trỏ
               rời thẻ ⇒ `group-hover` tắt ⇒ nếu khay chỉ dựa vào hover thì hộp tàng hình và
               không bấm được: người dùng vĩnh viễn không xoá nổi. Nó sống được vì
               `<ConfirmPopover>` đặt tiêu điểm vào nút Huỷ ngay lúc mở (luật 01/08 «tiêu điểm
               mặc định vào nút an toàn»), mà nút Huỷ là con của khay ⇒ `focus-within` bật và
               giữ khay hiện suốt lúc hộp mở, bất kể con trỏ ở đâu. Hai luật cài vào nhau. */
            placement="up"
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
              data-minimax-strip-delete=""
              disabled={!desktop}
              aria-label={t('Delete')}
              /* Lỗi xoá nói bằng TOOLTIP chứ không bằng một dòng chữ mọc thêm trong thẻ: thẻ cao
                 cố định 56px, một dòng lỗi chen vào là cả dải đổi chiều cao. Câu tiếng người,
                 mã thô nằm trong `title` — cùng luật errorLabel của PreviewPanel. */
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

/* ══ THẺ MA — trạng thái rỗng, ĐÚNG hình dạng thẻ thật ═════════════════════════════════════ */

/**
 * Dải rỗng giữ NGUYÊN bố cục của dải đầy: một ô ảnh 96×56 + hai dòng chữ. Bản trước là một câu
 * `text-caption` đứng lửng giữa hàng — mắt đọc ra «có gì đó chưa render xong», chứ không đọc ra
 * «chỗ này sẽ có video». Dòng hai là LỜI CHỈ ĐƯỜNG, không phải một lời than.
 *
 * KHÔNG viền đứt: `LUAT-GIAO-DIEN.md` §4.3 kể đúng bốn chỗ một hairline còn có lý, và một ô giữ
 * chỗ không nằm trong đó — «câu trả lời là một mảng nền hoặc một cái bóng».
 */
function TheMa({ tab, gon }: { tab: FooterTab; gon: boolean }) {
  const t = useT();
  if (gon) {
    /* VỎ NGẮN (10/09, gói C): một dòng 24 px, cùng chữ với bản đầy — không có ô ảnh. */
    return (
      <div data-minimax-strip-empty="" data-gon="" className="flex h-6 w-full items-center rounded-chip bg-sunken px-2">
        <span className="truncate text-caption text-ink-soft">
          {tab === 'library' ? t('No finished videos yet') : t('No runs yet')}
        </span>
      </div>
    );
  }
  return (
    <div
      data-minimax-strip-empty=""
      className="flex h-14 w-full items-center overflow-hidden rounded-control bg-sunken"
    >
      <span className="flex h-full w-24 shrink-0 items-center justify-center bg-canvas">
        <Clapperboard className="size-5 text-ink-soft" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col px-3">
        <span className="truncate text-body-md">
          {tab === 'library' ? t('No finished videos yet') : t('No runs yet')}
        </span>
        <span className="truncate text-caption text-ink-soft">
          {/* MŨI TEXT2 (29/08): hai dòng phụ rút ngắn — lời mời «tả video… bấm TẠO VIDEO» đã đứng
              to giữa khung xem (PreviewPanel) trên CÙNG màn hình; dải này chỉ cần nói file/lượt
              chạy sẽ về đâu, không giảng lại đường đi. */}
          {tab === 'library'
            ? t('Every finished file lands here.')
            : t('Every finished run is logged here, ready to reuse.')}
        </span>
      </span>
    </div>
  );
}

/* ══ DẢI + NGĂN MỞ RỘNG ════════════════════════════════════════════════════════════════════ */

/**
 * THẺ GỌN CHO VỎ NGẮN (10/09, gói C — brief §5.2 «cửa sổ thấp không mất chức năng»). 24 px: tên +
 * giây, bấm mở Finder — đúng con số `--spacing-shell-strip-ngan` 96 = 16 + 28 + 12 + 24 + 16 mà
 * `index.css` đã tính từ 04/09. Khay hành động (dùng lại · thư mục · xoá) KHÔNG mất: nó nằm trong
 * ngăn bung, và nút mũi tên vẫn đứng đó ở cả hai bản.
 */
function TheGon({ muc }: { muc: MucDaXong }) {
  const t = useT();
  const desktop = isTauri();
  const giay = muc.giay > 0 ? ` · ${muc.giay.toFixed(1)}s` : '';
  return (
    <button
      type="button"
      data-minimax-strip-card=""
      data-gon=""
      disabled={!desktop || muc.missing}
      title={
        !desktop
          ? t('Available in the desktop app.')
          : muc.missing
            ? t('This file is no longer on disk.')
            : t('Reveals the finished video in Finder.')
      }
      onClick={() => void openOutput(muc.outputPath)}
      className={cn(
        'h-6 max-w-56 shrink-0 truncate rounded-chip bg-sunken px-2 text-caption text-ink transition-colors hover:bg-surface disabled:opacity-60',
        muc.missing && 'text-danger',
      )}
    >
      {muc.tieuDe}
      {giay}
    </button>
  );
}

export function MiniMaxFooter() {
  const t = useT();
  /* Vỏ ngắn (cửa sổ < 680 px cao) — cờ đo một lần ở gốc workspace, xem `hooks/useShellNgan.ts`. */
  const ngan = useShellNgan();
  /* Selector nguyên thuỷ / tham chiếu sẵn có — không .map, không object mới (React #185). */
  const library = useStore((s) => s.library);
  const history = useStore((s) => s.history);
  const missingOutputIds = useStore((s) => s.missingOutputIds);
  const hangCho = useStore((s) => s.hangCho);

  const [tab, setTab] = React.useState<FooterTab>('library');
  const [moRong, setMoRong] = React.useState(false);
  const nutMoRef = React.useRef<HTMLButtonElement>(null);
  const nutDongRef = React.useRef<HTMLButtonElement>(null);
  const nganRef = React.useRef<HTMLDivElement>(null);

  /* ── NGĂN ĐANG MỞ: Esc ĐÓNG, VÀ TIÊU ĐIỂM ĐI RỒI VỀ — MỘT effect, không hai ────────────────
     Chỉ treo tai nghe KHI ĐANG MỞ: một listener sống suốt phiên để chờ một phím hiếm là một
     listener sẽ nuốt Esc của người khác vào ngày ai đó thêm màn hình mới.

     LỖI SỬA 12/09 — VÀ ĐÂY LÀ MỘT LỖI KIẾN TRÚC, KHÔNG PHẢI MỘT DÒNG THIẾU. Khối tiêu điểm
     trước đây là một effect THỨ HAI với `deps: [moRong]` và một nhánh `else` gọi
     `nutMoRef.current?.focus()`. Effect chạy CẢ LẦN ĐẦU lúc mount, khi `moRong` còn `false`,
     nên chỉ MỞ workspace MiniMax là tiêu điểm bị dời xuống nút mũi tên của dải đáy — phần tử
     gần cuối DOM, nơi người dùng không hề bấm vào. Hậu quả đo được: bấm Space/Enter theo phản
     xạ là bung ngăn Thư viện phủ 2/3 màn, và cú Tab đầu tiên bắt đầu từ cuối màn thay vì từ ô
     mô tả. (Đường chuột thì dời CÂM — `index.css` tắt vòng ở `:focus:not(:focus-visible)` —
     nên nó trốn được lâu; đường bàn phím thì thấy vòng.)

     CÁCH SỬA: KHÔNG thêm một cờ `daTungMo`. Một cờ là vật thứ ba mang sự thật «ngăn đang mở»,
     và nó chỉ đúng chừng nào không ai quên đặt. Gộp tiêu điểm vào chính effect này và TRẢ tiêu
     điểm trong CLEANUP — đúng khuôn `ContextMenu`/`useDialogKeys` của kho. Cleanup KHÔNG BAO
     GIỜ chạy lúc mount, nên lỗi trên thành bất khả thi VỀ CẤU TRÚC chứ không nhờ kỷ luật; và
     hai effect anh em nhập một, bớt một vật cùng mang một sự thật.

     TRẢ VỀ CHỖ NGƯỜI DÙNG ĐANG ĐỨNG, không cứng nhắc về nút mũi tên: mở ngăn bằng PHÍM TẮT thì
     `usePhimTatMiniMax` gọi `nut.click()`, mà `click()` KHÔNG trao tiêu điểm — trả về nút mũi
     tên là ném tiêu điểm ra khỏi chỗ Boss đang gõ. Nhớ phần tử trước, rơi về nút mũi tên khi
     lúc ấy tiêu điểm ở `<body>`. `isConnected` theo LUAT-GIAO-DIEN §⑨: phần tử cũ có thể đã
     rời cây (đổi workspace trong lúc ngăn mở) và `focus()` trên một nút đã chết là im lặng
     ném tiêu điểm về body. */
  React.useEffect(() => {
    if (!moRong) return undefined;
    const truoc = document.activeElement as HTMLElement | null;
    const veLai = truoc !== null && truoc !== document.body ? truoc : nutMoRef.current;
    nutDongRef.current?.focus();
    const nghe = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMoRong(false);
        return;
      }
      /* BẪY TAB của hộp modal (xem đầu file): tới mép thì quấn về mép kia; tiêu điểm đang lạc ra
         ngoài mọi hộp (body, hay cột Create sau lớp phủ) thì kéo về ngăn. Tiêu điểm đang ở một
         hộp KHÁC (menu «…» portal của thẻ) thì để hộp ấy tự lo — không giật. Không lọc
         `offsetParent` như `useDialogKeys`: nút trong khay hover chỉ mờ (opacity), vẫn là đích Tab. */
      if (e.key !== 'Tab') return;
      const ngan = nganRef.current;
      if (ngan === null) return;
      const cac = [...ngan.querySelectorAll<HTMLElement>(DICH_TAB)];
      if (cac.length === 0) return;
      const dang = document.activeElement as HTMLElement | null;
      const lac = dang === null || (!ngan.contains(dang) && dang.closest('[role="dialog"]') === null);
      const mep = e.shiftKey ? cac[0] : cac[cac.length - 1];
      if (lac || dang === mep) {
        e.preventDefault();
        (e.shiftKey ? cac[cac.length - 1] : cac[0]).focus();
      }
    };
    window.addEventListener('keydown', nghe);
    return () => {
      window.removeEventListener('keydown', nghe);
      if (veLai?.isConnected) veLai.focus({ preventScroll: true });
    };
  }, [moRong]);

  const danhSach = tab === 'queue' ? [] : dungDanhSach(tab, library, history, missingOutputIds, t);
  /* Nấc Hàng đợi đếm mục CHƯA XONG (chờ + đang chạy) — thứ Boss cần biết lúc rời máy. */
  const demQ = demHangCho(hangCho);
  const soLuong = tab === 'queue' ? demQ.cho + demQ.chay : danhSach.length;
  const nhanMoRong =
    tab === 'library' ? t('Open the full Library') : tab === 'history' ? t('Open the full History') : t('Open the full queue');
  const tenNac = tab === 'library' ? t('Finished videos') : tab === 'history' ? t('Every finished run and its settings') : t('Queued runs, in order');
  const moTaNac =
    tab === 'library'
      ? t('Finished videos, newest first.')
      : tab === 'history'
        ? t('Every finished run and its settings, newest first.')
        : t('Runs one after another; a failed run is marked and the queue moves on.');

  /* Hai nấc, khai MỘT LẦN và dùng cho cả dải lẫn ngăn — hai bộ nấc chép tay là hai bộ sẽ lệch
     chữ vào ngày ai đó sửa một cái. Nhãn để TRẦN (không nhét số đếm vào trong nấc): số đếm là
     một `<Chip>` đứng cạnh, nên tên nấc vẫn đúng là một từ và trình đọc màn hình không đọc ra
     «Library 12» như thể đó là tên của nó. */
  const nacTab = [
    { value: 'library' as const, label: t('Library'), title: t('Finished videos') },
    { value: 'history' as const, label: t('History'), title: t('Every finished run and its settings') },
    { value: 'queue' as const, label: t('Queue'), title: t('Queued runs, in order') },
  ];

  /* Chip đếm — cùng con số ở dải và ở ngăn, một chỗ dựng. `tabular-nums` để 9 → 10 không làm
     hàng nhích. `title` nói rõ nó đếm cái gì, vì một con số trần thì không tự nói được. */
  const chipDem = (
    <Chip
      shape="square"
      size="micro"
      tone={soLuong === 0 ? 'neutral' : 'blue'}
      className="shrink-0 tabular-nums"
      title={tenNac}
    >
      {soLuong}
    </Chip>
  );

  return (
    <>
      {/* ── DẢI: cao CỐ ĐỊNH `h-shell-strip`, mọi trạng thái (rỗng/có thẻ) cùng một chiều cao ── */}
      <Card
        padding="sm"
        data-minimax-footer=""
        /* 128 đầy · 96 ngắn — hai token, cùng phép cộng (xem `index.css`). */
        className={cn('flex shrink-0 flex-col gap-3', ngan ? 'h-shell-strip-ngan' : 'h-shell-strip')}
      >
        {/* HÀNG ĐẦU cao ĐÚNG một bậc control (28) — xem điểm 1 ở đầu file. Mọi thứ trên hàng
            này là `sm` hoặc nhỏ hơn và căn giữa theo trục dọc. */}
        <div className="flex h-control-sm shrink-0 items-center gap-2">
          <SegmentedControl<FooterTab>
            size="sm"
            aria-label={t('Finished work')}
            value={tab}
            onChange={setTab}
            options={nacTab}
          />
          {chipDem}
          {/* Câu này nói NẤC ĐANG CHỌN LÀ GÌ, không nói số lượng (chip đã nói rồi) — hai nấc
              trông giống nhau thì người dùng phải đoán chúng khác nhau ở đâu. */}
          <span className="min-w-0 flex-1 truncate text-caption text-ink-soft">
            {moTaNac}
          </span>
          {/* NÚT MŨI TÊN — mở ngăn xem trọn. `aria-expanded` để trình đọc màn hình biết nó là
              một cái mở/đóng chứ không phải một lệnh đi chỗ khác. Cỡ `sm` để đứng cùng bậc 28
              với segmented bên trái; bản trước để `md` (32) và đó là 4px làm dải tràn. */}
          <IconButton
            ref={nutMoRef}
            size="sm"
            data-minimax-footer-expand=""
            aria-label={nhanMoRong}
            aria-expanded={moRong}
            title={nhanMoRong}
            onClick={() => setMoRong(true)}
          >
            <ChevronUp />
          </IconButton>
        </div>

        {/* Hàng thẻ: cuộn NGANG trong chính nó — thân workspace không bao giờ có thanh cuộn ngang. */}
        <div className={cn('flex shrink-0 items-center gap-2 overflow-x-auto', ngan ? 'h-6' : 'h-14')}>
          {tab === 'queue' ? (
            <DaiHangCho gon={ngan} />
          ) : soLuong === 0 ? (
            <TheMa tab={tab} gon={ngan} />
          ) : (
            danhSach.slice(0, SO_THE_TRONG_DAI).map((muc) =>
              ngan ? <TheGon key={muc.id} muc={muc} /> : <TheDaXong key={muc.id} muc={muc} />,
            )
          )}
        </div>
      </Card>

      {/* ── NGĂN MỞ RỘNG — neo vào gốc workspace, không `fixed` (xem đầu file) ───────────────── */}
      {moRong && (
        <div className="absolute inset-0 z-30" role="presentation">
          {/* Lớp phủ trong suốt: nó không VẼ gì (ngăn chỉ chiếm nửa dưới, che mờ nửa trên là che
              mất chính cái preview người ta vừa xem), nó chỉ BẮT cú bấm ra ngoài. */}
          <div
            data-minimax-library-scrim=""
            className="absolute inset-0"
            onClick={() => setMoRong(false)}
            aria-hidden="true"
          />
          <div
            ref={nganRef}
            role="dialog"
            aria-modal="true"
            aria-label={tab === 'library' ? t('Library') : tab === 'history' ? t('History') : t('Queue')}
            data-minimax-library-drawer=""
            className="absolute inset-x-4 bottom-4 flex h-2/3 flex-col gap-3 rounded-card bg-canvas p-5 shadow-raised"
          >
            {/* Hàng đầu của ngăn LẶP LẠI đúng hàng đầu của dải (nấc · chip đếm · một nút ở mép
                phải, tất cả ở bậc 28): mở ngăn ra không phải là bước vào một màn hình khác, mà
                là cùng cái dải ấy cao lên. Đổi nấc trong ngăn thì dải bên dưới cũng đổi theo. */}
            <div className="flex h-control-sm shrink-0 items-center gap-2">
              <SegmentedControl<FooterTab>
                size="sm"
                aria-label={t('Finished work')}
                value={tab}
                onChange={setTab}
                options={nacTab}
              />
              {chipDem}
              <span className="min-w-0 flex-1 truncate text-caption text-ink-soft">
                {moTaNac}
              </span>
              <IconButton
                ref={nutDongRef}
                size="sm"
                data-minimax-drawer-close=""
                aria-label={t('Close')}
                title={t('Close — Esc also works')}
                onClick={() => setMoRong(false)}
              >
                <X />
              </IconButton>
            </div>
            {/* Ruột là ĐÚNG hai panel đã có — không dựng bản sao thứ hai của cùng một bảng. */}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {tab === 'library' ? <LibraryPanel /> : tab === 'history' ? <HistoryPanel /> : <HangChoPanel />}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
