/**
 * KHAY TOAST — nơi DUY NHẤT vẽ `store.toasts` ra màn hình.
 *
 * Trước file này, `pushToast` là một hàm nói vào khoảng không: store có `s.toasts`, có đồng hồ
 * tự tan 6 giây, và KHÔNG một component nào đọc (lời tự thú ở Header.tsx:239 — «grep `store.toasts`
 * không ra dòng nào»). Mọi «Preset đã lưu», «Đã áp preset cho N ảnh», mọi message lỗi của engine
 * đi qua pushToast đều chưa từng tới mắt người dùng. Mount MỘT bản ở slot `overlays` của Shell —
 * mount chỗ thứ hai là mỗi thông báo hiện hai lần chồng lên nhau.
 *
 * VỊ TRÍ: ghim đáy-giữa, `bottom-24` = 96px = 12 (padding thân) + 72 (filmstrip) + 12 (khe) —
 * tức là NGỒI NGAY TRÊN dải phim, không đè lên nó một pixel nào; đổi số nào trong ba token shell
 * đó thì phải đổi lại 24 ở đây. Chồng toast mọc NGƯỢC LÊN trên nên cái mới nhất luôn nằm sát
 * filmstrip. Khay `pointer-events-none` để vùng trống hai bên không nuốt cú bấm vào viewer;
 * từng toast bật lại `pointer-events-auto` vì chính nó phải bấm được.
 *
 * DỊCH Ở ĐÂY, KHÔNG DỊCH TRONG STORE — đúng phân công ghi ở App.tsx:300 («Toast do STORE đẩy ra
 * thì dịch ở chỗ RENDER toast»). `t()` trượt khoá thì trả nguyên văn, nên chuỗi store đã ghép sẵn
 * tiếng Việt (hay message lỗi thô của engine) đi qua không sứt chữ nào.
 *
 * VÀO/RA: store gỡ toast bằng cách LỌC KHỎI MẢNG (cả tự tan 6s lẫn bấm tay đều qua `dismissToast`)
 * — render thẳng `s.toasts` thì toast biến mất giữa hai khung hình, không có chỗ cho animation ra.
 * Nên component giữ một danh sách `rows` chạy CHẬM hơn store một nhịp: toast rời store được đánh
 * dấu `leaving` (giữ nguyên vị trí trong chồng, không nhảy hàng), chạy `toast-out`, và rời `rows`
 * sau MỘT TIMER 240ms — cố ý KHÔNG chờ `animationend`. Bản đầu chờ đúng sự kiện đó và ĐO ĐƯỢC
 * nó không tới khi tab bị che (trình duyệt ngừng vẽ thì có thể nuốt luôn sự kiện animation):
 * hàng ma kẹt lại ở opacity 0 nhưng vẫn `pointer-events-auto` — một nút TÀNG HÌNH chặn click
 * vào viewer ngay phía trên filmstrip. Timer thì chạy bất kể tab có được vẽ hay không; 240 =
 * 160ms của `toast-out` + biên, và `forwards` giữ khung cuối trong suốt cho tới lúc gỡ node.
 *
 * CẢ TOAST LÀ MỘT <button> tắt-sớm: mục tiêu bấm 40px thay vì một nút ✕ 16px phải ngắm — thông
 * báo tự tan sau 6 giây thì hành động duy nhất có nghĩa trên nó là «biến đi ngay».
 *
 * NÚT HÀNH ĐỘNG (RT-11, 22/08): toast có `action` vẽ thêm một nút ĐỨNG NGOÀI nút tắt (HTML cấm
 * <button> lồng <button> — WebKit tách nút trong ra khỏi nút ngoài và cú bấm rơi nhầm chỗ). Bấm
 * nút hành động thì chạy `onClick` rồi tự đóng toast — việc đã làm xong thì lời nhắc không còn
 * lý do đứng đó.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * GỌN LẠI 05/09 (mục 1.5) — «thông báo sau khi xuất quá to, nặng nề, quá nhiều chữ»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ảnh Đại ca gửi: ba dòng «Đã xuất 1 ảnh vào «Desktop» — 1 file mang tên « (2)» vì thư mục đã
 * có file trùng tên — không file nào bị đè» cùng MỘT cỡ chữ, cạnh một nút chữ «Mở thư mục» —
 * cái toast cao hơn cả dải phim nó đứng trên. Ba việc, mỗi việc trả lời một triệu chứng:
 *
 *   · «quá nhiều chữ»  → câu chính chỉ còn KẾT QUẢ (`text`, `text-body-md`), chi tiết xuống
 *                        `detail` — một dòng `text-caption` xám, cắt bằng `truncate` và giữ
 *                        nguyên văn trong `title` để rê chuột đọc đủ. Cao tối đa HAI dòng.
 *   · «nặng nề»        → nút hành động là `IconButton` (thư mục), không phải một nút chữ có
 *                        viền: nhãn «Mở thư mục» đi vào `aria-label` + `title`, trình đọc màn
 *                        hình và tooltip đều còn nguyên tên. Chỉ nhãn «Open folder» có glyph;
 *                        nhãn khác (chưa có ai dùng) vẫn rơi về nút chữ `sm` — không im lặng.
 *   · «quá to»         → `py-1.5 pl-3 pr-1.5`, chữ chính 13px medium; bề ngang vẫn `max-w-96`.
 *
 * Icon theo tone lấy đúng bảng màu trạng thái của hệ (`ok` / `warn-ink` / `danger`); chữ luôn là
 * `ink` trên `surface` — không nhuộm cả câu theo tone, vì #12b76a/#f04438 làm CHỮ là dưới 4.5:1
 * (đúng luật đã ghi ở Chip.tsx: màu trạng thái làm glyph, không bao giờ làm label).
 */
import React from 'react';
import { AlertTriangle, Check, CircleAlert, FolderOpen } from 'lucide-react';
import { useT } from '../lib/i18n';
import { useStore } from '../store/useStore';
import type { Toast, ToastTone } from '../lib/types';
import { cn } from './ui/cn';
import { Button, IconButton } from './ui';

/** Nhãn hành động nào có glyph riêng — còn lại rơi về nút chữ. Khoá là chuỗi NGUỒN (chưa dịch). */
const GLYPH_HANH_DONG: Record<string, React.ReactNode> = {
  'Open folder': <FolderOpen />,
};

/* Glyph đi kèm chữ chứ không thay chữ — nghĩa không bao giờ chỉ nằm ở màu (luật Chip.tsx §1).
   `warn` và `error` cố ý KHÁC HÌNH (tam giác / tròn) để phân biệt được cả khi mù màu đỏ-vàng. */
const TONES: Record<ToastTone, { glyph: React.ReactNode; color: string }> = {
  ok: { glyph: <Check />, color: 'text-ok' },
  warn: { glyph: <AlertTriangle />, color: 'text-warn-ink' },
  error: { glyph: <CircleAlert />, color: 'text-danger' },
};

type Row = Toast & { leaving?: boolean };

export interface ToastViewportProps {
  /**
   * `bottom` (mặc định, Retouch): ngồi ngay trên dải phim — xem VỊ TRÍ ở đầu file.
   * `top` (workspace Cut, 15/08): ngay dưới header (`top-20` = 64 header + 16), vì đáy của Cut là
   * timeline — khay đứng đó là che lane Video/Audio và HÚT CLICK của người đang kéo clip suốt 6 s.
   * Trên cao cũng là chỗ pill thông báo của FastCut từng ở (giữa header) — gần thói quen cũ nhất.
   */
  placement?: 'bottom' | 'top';
}

export function ToastViewport({ placement = 'bottom' }: ToastViewportProps = {}): React.ReactElement {
  const t = useT();
  const toasts = useStore((s) => s.toasts);
  const dismissToast = useStore((s) => s.dismissToast);

  /* `rows` = `toasts` + những toast vừa rời store còn đang chạy animation ra. */
  const [rows, setRows] = React.useState<Row[]>([]);
  const [expanded, setExpanded] = React.useState(false);
  /* So với LẦN TRƯỚC của chính effect này chứ không so trong updater: updater của setState có thể
     bị React gọi hai lần (StrictMode), và một side-effect đặt timer trong đó là hai timer. */
  const prevToasts = React.useRef<Toast[]>([]);
  React.useEffect(() => {
    const gone = prevToasts.current.filter((old) => !toasts.some((live) => live.id === old.id));
    prevToasts.current = toasts;
    setRows((cur) => {
      const next: Row[] = cur.map((row) =>
        row.leaving || toasts.some((live) => live.id === row.id) ? row : { ...row, leaving: true },
      );
      for (const live of toasts) {
        if (!next.some((row) => row.id === live.id)) next.push(live);
      }
      return next;
    });
    if (gone.length > 0) {
      const ids = gone.map((row) => row.id);
      /* Không giữ để clear: khay sống suốt phiên, và một timer gỡ một id đã gỡ rồi là no-op. */
      window.setTimeout(() => {
        setRows((cur) => cur.filter((row) => !ids.includes(row.id)));
      }, 240);
    }
  }, [toasts]);

  const hiddenCount = Math.max(0, rows.length - 2);
  return (
    /* `aria-live` nằm trên khay LUÔN MOUNTED — kể cả khi rỗng — chứ không trên từng toast: một
       vùng live sinh ra CÙNG nội dung của nó thì nhiều screen reader không đọc gì cả, và «return
       null lúc rỗng» là tái phạm đúng lỗi đó với toast ĐẦU TIÊN của mỗi đợt. Khay rỗng vô hình
       và `pointer-events-none` nên không tốn gì. */
    <div
      aria-live="polite"
      className={cn(
        'pointer-events-none fixed inset-x-0 z-50 flex max-h-64 flex-col items-center gap-2 overflow-y-auto px-3',
        placement === 'top' ? 'top-20' : 'bottom-24',
      )}
    >
      {hiddenCount > 0 && <Button size="sm" variant="secondary" className="pointer-events-auto shrink-0" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>
        {expanded ? t('Show fewer messages') : `${t('Show all messages')} (+${hiddenCount})`}
      </Button>}
      {(expanded ? rows : rows.slice(-2)).map((row) => {
        const tone = TONES[row.tone];
        return (
          <div
            key={row.id}
            className={cn(
              'pointer-events-auto flex shrink-0 max-w-96 items-center gap-1 rounded-control bg-surface py-1.5 pl-3 pr-1.5 shadow-raised',
              row.leaving ? 'animate-toast-out' : 'animate-toast-in',
            )}
          >
            <button
              type="button"
              title={t('Click to dismiss')}
              /* Bấm chỉ GỌI store — không đụng `rows`. Store lọc mảng, effect trên đánh dấu
                 `leaving` và đặt timer gỡ node. Gỡ thẳng ở đây là toast biến mất không animation
                 và đường ra tách làm hai lối khác nhau. */
              onClick={() => dismissToast(row.id)}
              className="flex min-w-0 flex-1 items-center gap-2 py-0.5 text-left"
            >
              <span aria-hidden="true" className={cn('shrink-0 [&>svg]:size-4', tone.color)}>
                {tone.glyph}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-body-md text-ink" title={t(row.text)}>
                  {t(row.text)}
                </span>
                {row.detail ? (
                  <span className="truncate text-caption text-ink-soft" title={t(row.detail)}>
                    {t(row.detail)}
                  </span>
                ) : null}
              </span>
            </button>
            {row.action ? (
              GLYPH_HANH_DONG[row.action.label] !== undefined ? (
                <IconButton
                  size="sm"
                  variant="ghost"
                  aria-label={t(row.action.label)}
                  title={t(row.action.label)}
                  onClick={() => {
                    row.action?.onClick();
                    dismissToast(row.id);
                  }}
                >
                  {GLYPH_HANH_DONG[row.action.label]}
                </IconButton>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    row.action?.onClick();
                    dismissToast(row.id);
                  }}
                >
                  {t(row.action.label)}
                </Button>
              )
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
