/**
 * BẢNG LỊCH SỬ NHẢY TỚI ĐƯỢC CỦA WORKSPACE CUT (thêm 15/08, sau khi gộp).
 *
 * Bản sao về HÌNH của `src/components/HistoryPanel.tsx` bên Retouch — cùng Card, cùng hàng, cùng
 * chấm xanh «đang đứng», cùng nhánh redo mờ đi chứ không ẩn — để bấm nút History ở hai workspace
 * thấy đúng một bảng. Cái KHÁC là kho dữ liệu phía sau: Retouch giữ MỘT dãy `history` + con trỏ
 * `historyIndex`; Cut (FastCut) giữ HAI ngăn xếp `undoStack` / `redoStack` và trạng thái hiện tại
 * nằm sống trong store. Bảng này ghép ba thứ ấy thành một danh sách bằng `historySteps()` của
 * store: các mục undo (cũ → mới), rồi bước hiện tại (nhãn `historyLabel`), rồi các mục redo.
 * Bấm một dòng → `jumpHistory(index)` — lặp undo/redo cho tới dòng ấy.
 *
 * KHÔNG mang `role="dialog"`: `isDialogOpen()` của bảng phím Cut (`useKeyboardShortcuts`) coi mọi
 * `[role="dialog"]` là hộp thoại và nhả HẾT phím — bảng này mà là dialog thì mở nó ra là ⌘Z chết và
 * chính phím H không đóng lại được nó. Nó là popover: `role="region"` + `aria-label`, đóng bằng X,
 * Escape, bấm ra ngoài (nghe ở `CutHeaderActions`) hoặc bấm H lần nữa.
 *
 * Nhãn dịch lúc VẼ, không dịch lúc ghi — cùng lẽ với Retouch: nhãn nằm trong ngăn xếp và sống lâu
 * hơn một lần bấm công tắc ngôn ngữ.
 */
import React from 'react';
import { History, X } from 'lucide-react';

import { Card, IconButton } from './ui';
import { cn } from './ui/cn';
import { useT } from '../../lib/i18n';
import { historySteps, useStore } from '../store/useStore';

export interface CutHistoryPanelProps {
  /** Đóng bảng — nút X, phím Escape, và một cú bấm ra ngoài (người gọi lo phần bấm ra ngoài). */
  onClose: () => void;
  className?: string;
}

export function CutHistoryPanel({ onClose, className }: CutHistoryPanelProps): React.ReactElement {
  const t = useT();
  /* Ba trường ổn định + `useMemo`, KHÔNG phải một selector trả mảng mới: zustand v5 chạy trên
     `useSyncExternalStore`, một selector trả mảng mới mỗi lượt là vòng render vô tận (bài học đã ghi
     ở HistoryPanel.tsx của Retouch). Người gọi mount có điều kiện nên lúc bảng đóng không selector
     nào ở đây chạy theo mỗi cú kéo clip. */
  const undoStack = useStore((s) => s.undoStack);
  const redoStack = useStore((s) => s.redoStack);
  const historyLabel = useStore((s) => s.historyLabel);
  const jumpHistory = useStore((s) => s.jumpHistory);
  const steps = React.useMemo(
    () => historySteps(undoStack, historyLabel, redoStack),
    [undoStack, historyLabel, redoStack],
  );
  const currentIndex = undoStack.length;
  // Một dòng duy nhất (chưa có gì để lùi/tới) thì nói thẳng, thay vì một danh sách một hàng.
  const hasSteps = steps.length > 1;

  const listRef = React.useRef<HTMLDivElement>(null);

  /* Escape đóng — cùng khuôn với bảng bên Retouch và các hộp thoại của Cut. Bảng phím Cut cố ý
     không xử lý Escape nên không giành nhau. */
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  /* Cuộn tới bước ĐANG đứng khi mở; chỉ lúc mount, không chạy theo mỗi lượt undo — lúc đó mắt
     đang ở timeline chứ không ở bảng. */
  React.useEffect(() => {
    const node = listRef.current?.querySelector('[data-current="true"]');
    node?.scrollIntoView({ block: 'nearest' });
    // Thân effect chỉ đọc `listRef` — luật hooks không đòi kê ref, nên không cần bịt miệng.
  }, []);

  return (
    <Card
      padding="none"
      role="region"
      aria-label={t('History')}
      className={cn('flex max-h-popover w-80 flex-col overflow-hidden shadow-raised', className)}
    >
      <div className="flex items-center gap-2 bg-canvas px-3 py-2">
        <History className="size-4 shrink-0 text-ink-soft" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-body-md text-ink">
          {t('History')}
        </span>
        <span className="shrink-0 text-mono-sm text-ink-soft">
          {t('{n} steps', { n: steps.length })}
        </span>
        <IconButton size="sm" variant="ghost" aria-label={t('Close')} onClick={onClose}>
          <X />
        </IconButton>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto py-1">
        {!hasSteps ? (
          <p className="px-3 py-6 text-center text-body text-ink-soft">
            {t('No steps yet — every change you commit lands here.')}
          </p>
        ) : (
          steps.map((label, index) => {
            const current = index === currentIndex;
            // Bước nằm SAU con trỏ = nhánh redo, sẽ mất khi có thao tác mới. Hiện mờ, không ẩn.
            const ahead = index > currentIndex;
            return (
              <button
                key={index}
                type="button"
                data-current={current || undefined}
                onClick={() => {
                  // Bấm vào bước ĐANG đứng: không lặp undo/redo cho không gì cả.
                  if (!current) jumpHistory(index);
                }}
                title={t(label)}
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors',
                  current ? 'bg-brand-tint text-ink' : 'text-ink hover:bg-sunken',
                  ahead && !current ? 'text-ink-soft opacity-55' : null,
                )}
              >
                <span className="w-6 shrink-0 text-right text-mono-sm text-ink-soft">
                  {index}
                </span>
                <span className="min-w-0 flex-1 truncate text-body-md">{t(label)}</span>
                {current ? (
                  <span
                    className="size-1.5 shrink-0 rounded-full bg-brand"
                    aria-label={t('Current step')}
                  />
                ) : null}
              </button>
            );
          })
        )}
      </div>

      {/* Một dòng phím tắt ở chân bảng, cùng lý do với bảng bên Retouch: phím TRẦN không có nút
          nào để rê chuột lên đọc tooltip, và ai mở được bảng này bằng H thì đang ở đúng ngữ cảnh
          bàn phím. Bảng đầy đủ vẫn ở `?`. */}
      <p className="bg-canvas px-3 py-2 text-caption text-ink-soft">
        {t('Keys: ⌘Z undo · ⌘⇧Z redo · H this panel · ? all shortcuts')}
      </p>
    </Card>
  );
}
