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

import { queueGroup, type QueueFilter } from '../core/queueFilter';

export function QueueCard({filter, setFilter}: {filter: QueueFilter; setFilter: (value: QueueFilter) => void}) {
  const t = useT();
  const items = useStore((s) => s.items);
  const clearDone = useStore((s) => s.clearDone);
  const [clearAsk, setClearAsk] = useState(false);

  const visible = filter === 'all' ? items : items.filter(i => queueGroup(i.state) === filter);
  const counts = { all: items.length, active: 0, pending: 0, done: 0, issues: 0 };
  for (const item of items) counts[queueGroup(item.state)]++;
  const doneCount = counts.done;

  return (
    <Card
      title={t('Transfers')}
      actions={
        <Toolbar className="shrink-0">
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
      {items.length > 0 && <div className="queue-filters" aria-label={t('Filter transfers')}>
        {([{id:'all', name:t('All')}, {id:'pending', name:t('Waiting')}, {id:'active', name:t('Running')},
           {id:'done', name:t('Finished')}, {id:'issues', name:t('Needs attention')}] as const).map(({id,name}) =>
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {name}<code>{counts[id]}</code>
          </button>)}
      </div>}
      <div className="transfer-rows min-h-0 flex-1 overflow-y-auto">
        <ClipboardSuggestion />
        {items.length === 0 ? (
          <EmptyQueueNotice />
        ) : (
          visible.length === 0 ? <p className="transfer-no-match">{t('No transfers in this view')}</p> : visible.map((item) => <QueueItemRow key={item.id} item={item} />)
        )}
      </div>
    </Card>
  );
}
