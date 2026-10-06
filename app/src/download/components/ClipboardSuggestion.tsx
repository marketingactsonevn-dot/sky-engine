/**
 * GỢI Ý TỪ CLIPBOARD — «cửa sổ được focus mà clipboard là link chưa có trong danh sách → HỎI rồi
 * mới thêm. Không bao giờ tự thêm.»
 *
 * Là một `<Callout tone="info">` nằm ĐẦU vùng cuộn của hàng đợi — đúng chỗ item sẽ mọc ra nếu bấm
 * Thêm, và vì nó nằm TRONG hộp cuộn nên xuất hiện/biến mất không xê dịch một khung nào bên ngoài
 * (§I-10). `info` chứ không phải `neutral`: đây là thứ đáng liếc và trả lời, không phải một sự
 * thật nằm yên — đúng ranh giới README vạch cho hai tone.
 */
import { ClipboardPaste } from 'lucide-react';
import { Button, Callout, Toolbar } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import { shortenUrl } from '../core/format';

export function ClipboardSuggestion() {
  const t = useT();
  const url = useStore((s) => s.suggestion);
  const accept = useStore((s) => s.acceptSuggestion);
  const dismiss = useStore((s) => s.dismissSuggestion);
  if (!url) return null;

  return (
    <Callout
      tone="info"
      size="sm"
      icon={<ClipboardPaste />}
      title={t('There is a link on the clipboard')}
      actions={
        <Toolbar className="shrink-0">
          <Button size="sm" onClick={accept}>
            {t('Add it')}
          </Button>
          <Button size="sm" variant="ghost" onClick={dismiss}
                  title={t('Hide this suggestion — the same link is not asked about again')}>
            {t('Ignore')}
          </Button>
        </Toolbar>
      }
    >
      <span className="break-all text-mono">{shortenUrl(url, 96)}</span>
    </Callout>
  );
}
