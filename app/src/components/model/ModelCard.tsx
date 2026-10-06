/**
 * ONE AI MODEL CARD — shared by three families (whisper · sd.cpp FLUX · MiniMax).
 *
 * =================================================================================================
 * MỘT HÌNH DẠNG DUY NHẤT — VÀ VÌ SAO (05/09 feedback vòng 3 mục 3; gộp về một 08/09)
 * =================================================================================================
 * Đại ca về tab «Engine & model» của Retouch: *«một bức tường thẻ model… tên khả năng, tên model,
 * chip trạng thái, số file, dung lượng, đường dẫn, nút xoá, chi tiết kỹ thuật CÙNG MỘT CẤP THỊ
 * GIÁC… tên model và đường dẫn bị cắt cụt… nhiều lớp nền chồng làm panel nặng»*.
 *
 * Nguồn của bức tường ấy: mỗi kho là BA khối rời — một `SectionLabel` mang tên khả năng + chip
 * READY, rồi một thẻ này mang tên model + chip INSTALLED, rồi một `Disclosure` thư mục nằm trần
 * bên dưới. Bảy kho × ba khối = hai mươi mốt khối cho bảy thứ, và hai chip nói gần cùng một điều.
 *
 * Nên thẻ này lấy **`capability`** làm vai chính, và phân cấp thành:
 *
 *     [icon] Phóng to bằng AI                                    [ĐÃ CÀI]   ← vai chính + MỘT chip
 *     Real-ESRGAN · 134 MB                                                  ← danh tính
 *     Phóng to ×2/×4 khi Xuất                                               ← mở khoá gì
 *     [Tải về]                                                    [Xoá…]    ← chính | phá huỷ
 *     ▸ Thư mục & chi tiết kỹ thuật                                         ← `footer`, ưu tiên thấp
 *
 * ONE RENDER PATH. `capability` is a REQUIRED prop: every caller passes a non-empty one, and
 * §Q10 of `LUAT-GIAO-DIEN-WS.md` makes `capability` the lead role in ALL FOUR workspaces. The old
 * fallback (no `capability` ⇒ the old layout with the model name in `text-body-md` + mono id as
 * the lead) is gone, so `tsc` guards the callers instead of a comment. The trap this closes: a new
 * card silently falling back to the old layout with no gate complaining — the MiniMax gates only
 * ask `text.includes(...)`, and the text is present in BOTH layouts. An EMPTY lead cell
 * (`capability=""`, which tsc cannot catch) is guarded by `check:cchub` item 5f.
 *
 * =================================================================================================
 * 05/09 VÒNG 4 (CH-01) — ĐƯỜNG DẪN RỜI KHỎI MẶT CHÍNH
 * =================================================================================================
 * Đại ca test bản cài 2.5: *«Config Hub vẫn rối, không cần phơi đường dẫn như hiện tại; thẻ model
 * còn nhiều tầng chữ và thông tin kỹ thuật lặp»*. Bản vòng 3 in cùng MỘT đường dẫn ba lần cho một
 * kho: dòng phụ của thẻ, dòng summary của khối gập, rồi `PathField` bên trong. Nay:
 *   · dòng phụ **KHÔNG in đường dẫn** — nó chỉ còn «mở khoá gì» + `meta`; `folder` xuống `title`;
 *   · `footer` là MỘT `ChiTietKho` («Thư mục & chi tiết kỹ thuật»), summary **không** in đường;
 *   · sự thật kỹ thuật (kiến trúc, số file, runtime, bản dựng) xuống `soLieu` của khối ấy, không
 *     đứng trên `code` hay `meta` nữa.
 * Dòng phụ **biến mất hẳn** khi không còn vế nào — không để lại một khe `gap` trống.
 *
 * Tiến độ: ProgressBar + «{%} · {đã}/{tổng} · {tốc độ} · còn {eta} · file n/m». Nút theo trạng thái:
 * Thiếu → «Tải về» · Đang tải → «Tạm dừng» «Huỷ» · Tạm dừng → «Tiếp tục» «Huỷ» · Lỗi → «Thử lại» ·
 * Đã cài → «Xoá…» (ConfirmPopover, khoá khi bận) + «Dùng model khác…» khi catalog ≥ 2.
 *
 * KHÔNG ĐỌC STORE, KHÔNG GỌI IPC — mỗi họ có một chỗ cắm tự biết trạng thái của mình lấy ở đâu
 * (whisper: `whisper_status` + `lib/modelRegistry`; MiniMax: store của nó). Thẻ chỉ vẽ và gọi
 * handler; nút nào không có handler thì KHÔNG VẼ — không có nút giả.
 *
 * «Tải về» KHÔNG tải ngay: chỗ gọi mở `ConfirmDownloadDialog` (dung lượng · còn trống · thư mục ·
 * giấy phép) rồi mới tải — luật «ảnh/IPC không tải ngầm».
 */
import * as React from 'react';
import { AlertTriangle, Download, Pause, Play, RotateCcw, Trash2, X } from 'lucide-react';
import { Button, Chip, ConfirmPopover, ListRow, PopoverAnchor, ProgressBar } from '../ui';
import { HanhDongKhoContext } from './ChiTietKho';
import type { ChipTone } from '../ui';
import { formatBytes } from '../../lib/formatBytes';
import { formatEta } from '../../lib/formatEta';
import { useT } from '../../lib/i18n';

export type ModelCardState =
  | 'installed' | 'missing' | 'checking' | 'downloading' | 'paused' | 'verifying' | 'moving' | 'error';

export interface ModelCardProgress {
  /** `null` = chưa có nhịp nào ⇒ thanh vô định. */
  percent: number | null;
  downloaded?: number;
  total?: number;
  speedBps?: number | null;
  etaSec?: number | null;
  filesDone?: number;
  filesTotal?: number;
}

export interface ModelCardAlternative {
  id: string;
  label: string;
  sizeLabel: string;
  installed?: boolean;
}

export interface ModelCardProps {
  name: string;
  /**
   * KHẢ NĂNG model này phục vụ — «Phóng to bằng AI», «Dò vật thể». Nó là vai CHÍNH của thẻ; tên
   * model xuống dòng danh tính ngay dưới.
   *
   * BẮT BUỘC, và đó là luật chứ không phải một hạn chế lỡ tay (§Q10 ②): người dùng tìm kho
   * theo VIỆC họ cần làm, không theo tên trọng số. Một kho model mới phải đặt được tên khả năng
   * bằng tiếng người, nếu không thì nó chưa sẵn sàng để bày ra hub. Cũng ĐỪNG truyền chuỗi rỗng
   * để lách — `check:cchub` mục 5f đo trên DOM đã vẽ và sẽ đỏ với một ô vai chính trống.
   */
  capability: string;
  /** Icon 14px cạnh `capability` — vẫn TUỲ CHỌN (khác `capability`), vắng thì bỏ ô icon. */
  capabilityIcon?: React.ReactNode;
  /**
   * Sự thật RIÊNG của kho, nối vào dòng siêu dữ liệu: «×2 · ×4», «4 files», «80 nhóm vật thể»,
   * «sd.cpp Metal». Trước 05/09 chúng nằm trong chip của `SectionLabel` phía trên — mà một chip
   * là chỗ của TRẠNG THÁI, không phải chỗ của một con số đếm file.
   */
  meta?: React.ReactNode[];
  /**
   * Khối ưu tiên THẤP NHẤT, dán dưới đáy thẻ: thư mục model (gập), chi tiết kỹ thuật (gập).
   * Ở trong thẻ chứ không nằm trần bên dưới — một kho là MỘT khối, không phải ba.
   */
  footer?: React.ReactNode;
  /** Mã ngắn, mono: `FL2VA`, `ggml-large-v3-turbo-q5_0`. */
  code?: string;
  state: ModelCardState;
  sizeLabel: string;
  /** «Mở khoá gì»: «Phụ đề tự động», «Text to Video · Start Frame». */
  unlocks?: string;
  /**
   * Thư mục đang chứa/sẽ chứa — **KHÔNG CÒN IN RA MẶT CHÍNH** từ 05/09 vòng 4 (CH-01).
   *
   * Nó chỉ còn là `title` của thẻ, cho ai rê chuột. Lệnh nguyên văn: *«không cần phơi đường dẫn
   * như hiện tại… ẩn đường dẫn khỏi phần nội dung mặc định, KHÔNG chỉ rút thành “…/SKY_Engine/…”;
   * đưa đường dẫn đầy đủ và thao tác liên quan vào phần thư mục/chi tiết mở khi cần»*. Chỗ ấy là
   * `footer` → `ChiTietKho` → `PathField wrap` (đường đầy đủ, bôi đen chép được, kèm ba nút).
   *
   * VÌ SAO GIỮ PROP: nó vẫn là câu trả lời cho «kho này đang trỏ đâu» mà `title` và các gate
   * (`check:minimax:model-ui`) đọc, và bỏ prop là bắt bảy chỗ gọi sửa một dòng cho không việc gì.
   */
  folder?: string;
  progress?: ModelCardProgress | null;
  /** Câu lỗi tiếng người; mã thô đi vào `title`. */
  errorText?: string | null;
  errorCode?: string | null;
  /** Cảnh báo RAM/đĩa — chỉ khuyên, không chặn. */
  warning?: string | null;
  /** Có thì nút Xoá/Dùng model khác khoá và mang câu này làm `title` (đang tải/dời). */
  busyReason?: string;
  /** Câu thay cho «Dùng model khác…» khi họ này chưa có ứng viên thứ hai (sd.cpp). */
  noAlternativeNote?: string;
  onDownload?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onCancel?: () => void;
  onRetry?: () => void;
  onDelete?: () => void;
  deleteDetail?: string;
  alternatives?: ModelCardAlternative[];
  onPickAlternative?: (id: string) => void;
  className?: string;
}

const CHIP: Record<ModelCardState, { key: string; tone: ChipTone }> = {
  installed: { key: 'Installed', tone: 'green' },
  missing: { key: 'Missing', tone: 'neutral' },
  checking: { key: 'Checking…', tone: 'neutral' },
  downloading: { key: 'Downloading', tone: 'blue' },
  paused: { key: 'Paused', tone: 'amber' },
  verifying: { key: 'Verifying…', tone: 'amber' },
  moving: { key: 'Moving…', tone: 'blue' },
  error: { key: 'Error', tone: 'red' },
};

/**
 * Xâu các sự thật CÓ THẬT lại bằng dấu «·», bỏ hết chỗ rỗng.
 *
 * Tách thành hàm vì từ 05/09 có HAI dòng dùng cùng phép nối; chép tay lần thứ hai là chỗ để hai
 * dòng in dấu phân cách khác nhau vào ngày ai đó sửa một dòng.
 */
function noiCham(items: (React.JSX.Element | null | false)[]): React.JSX.Element[] {
  return items
    .filter((x): x is React.JSX.Element => !!x)
    .flatMap((x, i) => (i === 0 ? [x] : [<span key={`dot-${i}`} aria-hidden>·</span>, x]));
}

export function ModelCard({
  name, capability, capabilityIcon, meta, footer, code, state, sizeLabel, unlocks, folder,
  progress, errorText, errorCode, warning,
  busyReason, noAlternativeNote, onDownload, onPause, onResume, onCancel, onRetry, onDelete,
  deleteDetail, alternatives, onPickAlternative, className,
}: ModelCardProps) {
  const t = useT();
  const [hoiXoa, setHoiXoa] = React.useState(false);
  const [chonKhac, setChonKhac] = React.useState(false);
  const chip = CHIP[state];
  const dangChay = state === 'downloading' || state === 'paused' || state === 'moving';
  const khoa = busyReason !== undefined;

  const dongSo = progress && dangChay
    ? [
        progress.percent !== null ? `${progress.percent}%` : null,
        progress.total ? `${formatBytes(progress.downloaded ?? 0)} / ${formatBytes(progress.total)}` : null,
        state === 'downloading' && progress.speedBps ? `${formatBytes(progress.speedBps)}/s` : null,
        state === 'downloading' ? t('about {eta} left', { eta: formatEta(progress.etaSec) }) : null,
        progress.filesTotal ? t('file {done}/{total}', { done: progress.filesDone ?? 0, total: progress.filesTotal }) : null,
      ].filter((x): x is string => x !== null).join(' · ')
    : null;

  const ungVien = (alternatives ?? []).filter((a) => a.id !== code);

  /* CỤM HÀNH ĐỘNG PHỤ — dựng ở đây, VẼ ở trong khối chi tiết (xem chỗ dùng bên dưới).
     Trước 07/09 nó nằm cuối hàng nút chính, đẩy sang mép phải bằng `ml-auto`. Cách ấy đúng ở vòng
     3 («hành động phá huỷ là hành động phụ»), nhưng nó vẫn để «Xoá…» nằm CÙNG HÀNG với «Tải về» —
     hai việc khác hạng, và ở drawer hẹp chúng còn rớt xuống cùng một dòng. Nay chúng ở trong khối
     phải MỞ RA mới thấy, đúng hạng của một việc bảo trì. */
  const hanhDongPhu = state === 'installed' && (onDelete || (ungVien.length > 0 && onPickAlternative)) ? (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">

      {state === 'installed' && onDelete ? (
        <PopoverAnchor
          popover={hoiXoa ? (
            <ConfirmPopover
              title={t('Delete {name} from disk?', { name })}
              detail={deleteDetail ?? t('Frees {size}. Download it again from here when you need it.', { size: sizeLabel })}
              confirmLabel={t('Delete')}
              cancelLabel={t('Keep')}
              onConfirm={() => { setHoiXoa(false); onDelete(); }}
              onCancel={() => setHoiXoa(false)}
            />
          ) : null}
          onDismiss={() => setHoiXoa(false)}
        >
          <Button variant="ghost" size="sm" icon={<Trash2 />} disabled={khoa} title={busyReason} onClick={() => setHoiXoa(true)}>
            {t('Delete…')}
          </Button>
        </PopoverAnchor>
      ) : null}
      {state === 'installed' && ungVien.length > 0 && onPickAlternative ? (
        <Button variant="ghost" size="sm" disabled={khoa} title={busyReason} aria-expanded={chonKhac} onClick={() => setChonKhac((v) => !v)}>
          {t('Use another model…')}
        </Button>
      ) : null}
      </div>
      {/* Danh sách ứng viên mở ra NGAY DƯỚI nút bật nó, trong cùng khối chi tiết. Trước 07/09 nút
          nằm ở hàng nút của thẻ còn danh sách rơi xuống thân thẻ — hai thứ của một thao tác đứng
          hai chỗ, và ở thẻ có tiến độ thì còn có một thanh chen vào giữa. */}
      {chonKhac && onPickAlternative ? (
        <div className="flex flex-col gap-1">
          {ungVien.map((a) => (
            <button
              key={a.id}
              type="button"
              className="w-full text-left"
              onClick={() => { setChonKhac(false); onPickAlternative(a.id); }}
            >
              <ListRow
                interactive
                title={a.label}
                subtitle={a.sizeLabel}
                trailing={a.installed ? <Chip size="micro" tone="green">{t('Installed')}</Chip> : <Download className="size-3.5 text-ink-soft" aria-hidden />}
              />
            </button>
          ))}
        </div>
      ) : null}
      </div>
  ) : null;

  return (
    /* `data-model-card` (05/09 vòng 4): NEO cho gate — «cái hộp này là một hàng model». Gate
       `check:cchub` mục 5 đi hết bốn workspace × mọi tab rồi soi TỪNG thẻ: đúng một chip trạng
       thái, và KHÔNG một đường dẫn tuyệt đối nào ở mặt chính. Đọc bằng thuộc tính chứ không đoán
       theo class — class là trang trí, nó đổi mỗi lần ai đó chỉnh khoảng cách. */
    <div
      data-model-card={capability}
      className={['flex flex-col gap-2 rounded-control bg-sunken p-3', className].filter(Boolean).join(' ')}
    >
      {/* HÀNG ĐẦU — MỘT vai chính (`capability`) và MỘT chip trạng thái, không hơn. Từ 08/09
          Đây là khuôn DUY NHẤT: nhánh «vắng `capability` ⇒ tên model làm vai chính» đã
          bị xoá, vì cả CHÍN chỗ gọi đều truyền `capability`. Cái bẫy nó chặn không phải lỗi hôm
          nay mà lỗi ngày mai — một thẻ mới lặng lẽ rơi về khuôn cũ. `check:cchub` mục 5f canh
          trên DOM đã vẽ của cả 14 ô: đúng MỘT ô `text-title` CÓ CHỮ, không ô `text-body-md`. */}
      <div className="flex min-w-0 items-center gap-2">
        {/* Ô ICON CÓ NỀN, 32px (06/09 v7 — theo mẫu Boss gửi). Trước hôm nay glyph là 14px đứng
            trần cùng mực với chữ, nên nó đọc ra như một dấu câu chứ không như một biểu tượng, và
            bảy thẻ xếp dọc không có mốc nào cho mắt bám. Nền `bg-surface` chứ không tint brand:
            thẻ nằm trên `bg-sunken`, nên một ô SÁNG hơn nền là đủ để nổi mà không thêm màu — luật
            §4 «bậc tone thay cho đường kẻ». */}
        {capabilityIcon ? (
          <span
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-control bg-surface text-ink-soft [&>svg]:size-4"
            aria-hidden
          >
            {capabilityIcon}
          </span>
        ) : null}
        <span className="min-w-0 flex-1 truncate text-title text-ink">{capability}</span>
        <Chip shape="square" tone={chip.tone} icon={state === 'error' ? <AlertTriangle /> : undefined}>
          {t(chip.key)}
        </Chip>
      </div>
      {/* HAI DÒNG, HAI VAI KHÁC NHAU — không phải một dải chấm dài.
            DANH TÍNH: model nào, bản nào, nặng bao nhiêu — thứ trả lời «tôi đang chạy bằng gì».
            PHỤ:      mở khoá gì · số liệu riêng của kho · thư mục — ưu tiên thấp hơn một bậc.

          Dấu «·» CHỈ đứng giữa hai sự thật có chữ (C-18, 05/09 đêm): model chưa có thì `sizeLabel`
          là «—» và thư mục rỗng ⇒ bản cũ in «— ·» — hai dấu phân cách đứng một mình.
          Tên model và mã KHÔNG `truncate` mà XUỐNG DÒNG (`break-words`): lệnh 05/09 nói thẳng
          «hiện đủ danh tính model, không dựa vào cắt cụt không đọc được». Đường dẫn vẫn rút hai
          đoạn cuối — nó là thứ DÀI VÔ HẠN — và bản đầy đủ đọc/CHÉP được ở `PathField` trong
          `footer` ngay dưới, cộng `title` của chính dòng này. */}
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-1 gap-y-0.5 text-caption text-ink">
        {noiCham([
          <span key="name" className="break-words">{name}</span>,
          code ? <span key="code" className="break-words text-mono text-ink-soft">{code}</span> : null,
          sizeLabel && sizeLabel !== '—' ? <span key="size" className="text-mono text-ink-soft">{sizeLabel}</span> : null,
        ])}
      </div>
      {/* DÒNG PHỤ — «mở khoá gì» + số liệu riêng của kho. KHÔNG CÒN ĐƯỜNG DẪN (05/09 vòng 4,
          CH-01): xem chú thích của prop `folder`. Đường đi qua `title` để ai rê chuột vẫn thấy
          kho đang trỏ đâu mà không phải mở khối chi tiết. Dòng biến mất hẳn khi không còn vế nào
          — một hàng rỗng vẫn ăn một khe `gap-2`, và bảy khe rỗng là bảy khoảng hở lạ. */}
      {unlocks || (meta ?? []).some((m) => m != null && m !== false) ? (
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-1 gap-y-0.5 text-caption text-ink-soft" title={folder}>
          {noiCham([
            unlocks ? <span key="unlocks" className="min-w-0 truncate">{unlocks}</span> : null,
            ...(meta ?? []).map((m, i) => (m == null || m === false ? null : <span key={`meta-${i}`}>{m}</span>)),
          ])}
        </div>
      ) : null}

      {dangChay ? (
        progress && progress.percent !== null
          ? <ProgressBar value={progress.percent} size="sm" aria-label={t('Download progress')} />
          : <ProgressBar indeterminate size="sm" aria-label={t('Download progress')} />
      ) : null}
      {dongSo ? <div className="text-caption text-mono text-ink-soft">{dongSo}</div> : null}
      {state === 'verifying' ? <ProgressBar indeterminate size="sm" aria-label={t('Verifying the downloaded files')} /> : null}

      {state === 'error' && errorText ? (
        <div className="text-caption text-danger-ink" title={errorCode ?? undefined}>{errorText}</div>
      ) : null}
      {warning ? (
        <div className="flex items-start gap-1.5 text-caption text-warn-ink">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>{warning}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {state === 'missing' && onDownload ? (
          <Button variant="primary" size="sm" icon={<Download />} disabled={khoa} title={busyReason} onClick={onDownload}>
            {t('Download')}
          </Button>
        ) : null}
        {state === 'downloading' && onPause ? (
          <Button variant="secondary" size="sm" icon={<Pause />} onClick={onPause}>{t('Pause')}</Button>
        ) : null}
        {state === 'paused' && onResume ? (
          <Button variant="secondary" size="sm" icon={<Play />} onClick={onResume}>{t('Resume')}</Button>
        ) : null}
        {(state === 'downloading' || state === 'paused') && onCancel ? (
          <Button variant="ghost" size="sm" icon={<X />} title={t('Stops the download and removes the partial files')} onClick={onCancel}>
            {t('Cancel')}
          </Button>
        ) : null}
        {state === 'error' && onRetry ? (
          <Button variant="secondary" size="sm" icon={<RotateCcw />} onClick={onRetry}>{t('Retry')}</Button>
        ) : null}
      </div>

      {state === 'installed' && ungVien.length === 0 && noAlternativeNote ? (
        <div className="text-caption text-ink-mute">{noAlternativeNote}</div>
      ) : null}
      {/* SIÊU DỮ LIỆU KỸ THUẬT — ưu tiên THẤP NHẤT, đáy thẻ: thư mục model, chi tiết build.
          Trước 05/09 chúng nằm TRẦN dưới thẻ, nên một kho đọc ra thành ba khối rời. */}
      {/* HAI HÀNH ĐỘNG BẢO TRÌ ĐI XUỐNG KHỐI CHI TIẾT (07/09 v8, lệnh Boss). Xem
          `HanhDongKhoContext` ở đầu `ChiTietKho.tsx` cho lý do dùng context thay vì prop. */}
      <HanhDongKhoContext.Provider value={hanhDongPhu}>{footer}</HanhDongKhoContext.Provider>
    </div>
  );
}
