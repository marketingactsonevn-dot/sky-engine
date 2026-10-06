/**
 * VÙNG 2 — HÀNG ĐỢI. Một `<Card>` duy nhất, cuộn TRONG chính nó — chỗ cuộn duy nhất của cột trái.
 *
 * Công thức thẻ-tự-cuộn lấy nguyên từ LUAT-GIAO-DIEN (docs/) («A card that must fill its column and
 * scroll inside itself takes `flex flex-col` and puts `min-h-0 flex-1 overflow-y-auto` on the
 * scrolling child») — cùng công thức thẻ Active Segments của Cut đang dùng.
 *
 * «DỌN DANH SÁCH» nằm ở ổ `actions` của thẻ này chứ không ở dải tổng dưới cùng, vì một lý do
 * hình học: nó phá huỷ nên phải đi qua `<ConfirmPopover>` (không dựng dialog mới),
 * mà ConfirmPopover LUÔN MỞ XUỐNG (`absolute top-full` — xem đầu file ConfirmPopover.tsx); đặt nó
 * ở dải sát đáy cửa sổ là cái hộp xác nhận rơi ra ngoài màn hình.
 */
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  Card,
  ConfirmPopover,
  IconButton,
  PopoverAnchor,
  Toolbar,
} from '../../components/ui';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import { QueueItemRow } from './QueueItemRow';
import { ClipboardSuggestion } from './ClipboardSuggestion';
import { EmptyQueueNotice } from './EmptyQueueNotice';

export function QueueCard() {
  const t = useT();
  const items = useStore((s) => s.items);
  const clearDone = useStore((s) => s.clearDone);
  const [clearAsk, setClearAsk] = useState(false);

  const doneCount = items.filter((i) => i.state === 'done').length;

  return (
    <Card
      title={t('Download queue')}
      actions={
        <Toolbar className="shrink-0">
          {/* 10/09 (gói B): chip «done / total» đã bỏ — dải tóm tắt (`DaiTomTat`) trên đầu vùng giữa
              nói bốn con số ấy, và brief §4.2 cấm số «0 / 0» ở màn rỗng. Ô `actions` chỉ còn nút dọn. */}
          <PopoverAnchor
            onDismiss={() => setClearAsk(false)}
            popover={
              clearAsk ? (
                <ConfirmPopover
                  title={t('Remove every finished item from the list?')}
                  detail={t('Only the list changes — the downloaded files stay on disk.')}
                  confirmLabel={t('Clear finished')}
                  cancelLabel={t('Keep them')}
                  onConfirm={() => {
                    clearDone();
                    setClearAsk(false);
                  }}
                  onCancel={() => setClearAsk(false)}
                />
              ) : null
            }
          >
            <IconButton
              variant="ghost"
              size="sm"
              disabled={doneCount === 0}
              aria-label={t('Clear finished items')}
              title={
                doneCount > 0
                  ? t('Remove the finished items from the list — files on disk are not touched')
                  : t('Nothing has finished yet')
              }
              onClick={() => setClearAsk(true)}
            >
              <Trash2 />
            </IconButton>
          </PopoverAnchor>
        </Toolbar>
      }
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      {/* `pr-1` chừa 4px cho thanh cuộn tự vẽ — cùng con số với danh sách KEEP của Cut. */}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {/* Gợi ý clipboard nằm TRONG vùng cuộn, ngay chỗ item sẽ mọc ra — nó không xê dịch khung
            (§I-10), và tự trả lời câu «nếu bấm Thêm thì nó vào đâu». */}
        <ClipboardSuggestion />
        {items.length === 0 ? (
          <EmptyQueueNotice />
        ) : (
          items.map((item) => <QueueItemRow key={item.id} item={item} />)
        )}
      </div>
    </Card>
  );
}
