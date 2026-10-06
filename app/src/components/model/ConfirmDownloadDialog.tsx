/**
 * CONFIRMATION BEFORE A MODEL DOWNLOAD — used by ALL THREE families.
 *
 * Trả lời bốn câu trước khi một cú bấm kéo hàng GB về: tải cái gì · nặng bao nhiêu (cần thêm X,
 * còn Y sau khi tải) · vào thư mục nào · giấy phép gì (ô tick «Tôi chấp nhận» khi họ đòi). Thay
 * cho lời hỏi giấy phép inline của MiniMax và lượt tải ngầm của whisper — không nút nào trong app
 * bắt đầu tải mà không đi qua đây.
 *
 * Số đến từ chỗ gọi (MiniMax: `minimax_download_estimate`; whisper: `trong_byte` của status;
 * sd.cpp: chưa có ước tính ⇒ chỉ dung lượng). Thiếu số nào thì dòng ấy KHÔNG vẽ — không bịa.
 */
import * as React from 'react';
import { Download } from 'lucide-react';
import { Button, DialogShell, StatRow, Toolbar } from '../ui';
import { useT } from '../../lib/i18n';

export interface ConfirmDownloadDialogProps {
  open: boolean;
  name: string;
  code?: string;
  sizeLabel: string;
  /** «cần thêm X» — đã trừ phần có sẵn. */
  needMoreLabel?: string | null;
  /** «còn Y sau khi tải». */
  freeAfterLabel?: string | null;
  folder?: string;
  /** Tên giấy phép (Apache-2.0, MIT, MiniMax H3 model license). */
  license?: string;
  /** Có thì bắt tick «Tôi chấp nhận» trước khi nút Tải mở. */
  licenseRequired?: boolean;
  licenseUrls?: string[];
  /** Cảnh báo RAM/đĩa — khuyên, không chặn. */
  warning?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDownloadDialog({
  open, name, code, sizeLabel, needMoreLabel, freeAfterLabel, folder, license, licenseRequired,
  licenseUrls, warning, onConfirm, onClose,
}: ConfirmDownloadDialogProps) {
  const t = useT();
  const [chapNhan, setChapNhan] = React.useState(false);
  React.useEffect(() => { if (!open) setChapNhan(false); }, [open]);
  if (!open) return null;
  const duocTai = !licenseRequired || chapNhan;

  return (
    <DialogShell
      title={t('Download {name}?', { name })}
      subtitle={code}
      width="md"
      onClose={onClose}
      closeLabel={t('Close')}
      /* Khuôn chân hộp của app: khe `group` 8px, nút cỡ mặc định (32px) — trước 05/09 hộp này
         là hộp DUY NHẤT dùng nút 28px và khe 12px, nên nó nhỏ hơn mọi hộp khác một bậc. */
      footer={(
        <Toolbar className="justify-end">
          <Button variant="ghost" onClick={onClose}>{t('Not now')}</Button>
          <Button variant="primary" icon={<Download />} disabled={!duocTai} onClick={onConfirm}>
            {t('Download')}
          </Button>
        </Toolbar>
      )}
    >
      <div className="flex flex-col gap-2">
        {/* `File size` chứ không `Size`: đây là một số BYTE. Khoá `Size` → «Cỡ» thuộc về kênh
            CỠ của lớp phủ (phần trăm chiều cao khung hình) — dùng chung là hộp này ghi
            «Cỡ 292 MB». */}
        <StatRow label={t('File size')} value={sizeLabel} mono />
        {needMoreLabel ? <StatRow label={t('Needs')} value={needMoreLabel} mono /> : null}
        {freeAfterLabel ? <StatRow label={t('Free after download')} value={freeAfterLabel} mono /> : null}
        {folder ? (
          <StatRow label={t('Folder')} value={<span className="break-all" title={folder}>{folder}</span>} mono />
        ) : null}
        {license ? <StatRow label={t('License')} value={license} /> : null}
        {licenseUrls && licenseUrls.length > 0 ? (
          <div className="flex flex-col gap-0.5">
            {licenseUrls.map((u) => (
              <div key={u} className="truncate text-caption text-mono text-ink-soft" title={u}>{u}</div>
            ))}
          </div>
        ) : null}
        {licenseRequired ? (
          <label className="flex cursor-pointer items-center gap-2 text-body text-ink">
            <input type="checkbox" checked={chapNhan} onChange={(e) => setChapNhan(e.currentTarget.checked)} />
            {t('I accept the license')}
          </label>
        ) : null}
        {warning ? <div className="text-caption text-warn-ink">{warning}</div> : null}
      </div>
    </DialogShell>
  );
}
