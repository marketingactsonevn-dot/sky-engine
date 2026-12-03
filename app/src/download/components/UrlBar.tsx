/**
 * VÙNG 1 — THANH NHẬP LINK. Một hàng, mọi control 32px (`h-control-md`), không trộn chiều cao.
 *
 * DÁN VÀO LÀ ITEM XUẤT HIỆN NGAY: `onPaste` chặn mặc định, tách link, thêm thẳng vào
 * hàng đợi và xoá ô — không có nghi thức «soạn rồi bấm gửi». Nút ADD_LINK vẫn có cho người GÕ TAY
 * link (Enter cũng chạy), nhưng không ai bắt buộc phải dùng nó.
 *
 * Ô nhập là MỘT DÒNG chứ không phải textarea, có chủ đích: textarea giãn theo nội dung là khung
 * nhảy (§I-10), còn dán nhiều dòng vào một ô một-dòng vẫn chạy — `parseUrls()` tách trước khi
 * chuỗi kịp hiện. Ô mang hairline theo đúng ví dụ `<Field>` trong LUAT-GIAO-DIEN (docs/) — input là
 * control, cùng khoản với viền của nút secondary.
 *
 * `dragOver` đổi NỀN thẻ sang `brand-tint` làm đích thị giác cho kéo-thả (vùng thả thật là cả
 * thân, xem `DownloadWorkspace`): một cái nền, không phải một viền mới (luật hairline §4), không
 * phải một overlay đè lên danh sách (§I-10).
 */
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, Card, Toolbar } from '../../components/ui';
import { cn } from '../../components/ui/cn';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import { notify } from '../host';
import { O_LINK } from '../hooks/usePhimTatDownload';

export function UrlBar({ dragOver, onAdded }: { dragOver: boolean; onAdded?: () => void }) {
  const t = useT();
  const addUrls = useStore((s) => s.addUrls);
  const [text, setText] = useState('');

  const add = (raw: string) => {
    if (!raw.trim()) return;
    const { added, duplicates } = addUrls(raw);
    if (added) onAdded?.();
    setText('');
    if (added === 0 && duplicates > 0) {
      notify('info', t('Already in the list — every link pasted is a duplicate.'));
    } else if (added === 0) {
      // Gõ một chuỗi không phải link rồi Enter: nói ra vì sao không có gì xảy ra, đừng im lặng
      // nuốt — một cú Enter không để lại dấu vết đọc ra là app hỏng.
      notify('warn', t('No link found — a link starts with http:// or https://.'));
    } else if (duplicates > 0) {
      notify('info', t('{count} duplicate link(s) skipped.', { count: duplicates }));
    }
  };

  return (
    <Card padding="sm" className={cn('transfer-prompt shrink-0 transition-colors', dragOver && 'bg-brand-tint')}>
      <Toolbar grow>
        <span aria-hidden="true" className="studio-input-prompt">&gt;_</span>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') add(text);
          }}
          onPaste={(e) => {
            // Dán là THÊM, không phải điền — chặn mặc định để chuỗi không kịp nằm lại trong ô.
            e.preventDefault();
            add(e.clipboardData.getData('text'));
          }}
          placeholder={t('Paste video links here — one per line. Drop a link from the browser anywhere in this window.')}
          aria-label={t('Video links to download')}
          /* HỢP ĐỒNG DOM của phím «nhảy tới ô link» (⌘L) — `usePhimTatDownload` tìm ô này bằng
             thuộc tính, không bằng một ref xuyên ba tầng component. Cùng thủ pháp mà màn Album
             dùng cho `data-album-cell`. */
          {...{ [O_LINK]: '' }}
          className="h-control-md w-full min-w-0 flex-1 rounded-control border border-hairline bg-surface px-3 text-body text-ink placeholder:text-ink-mute"
        />
        <Button
          variant="secondary"
          icon={<Plus />}
          onClick={() => add(text)}
          disabled={!text.trim()}
          title={t('Add the typed link to the queue (Enter does the same)')}
          className="shrink-0"
        >
          {t('Add link')}
        </Button>
      </Toolbar>
    </Card>
  );
}
