/**
 * HÀNG «THƯ MỤC MODEL» — `PathField` với ba nút đặt tên sẵn (Đổi… · Dời… · Mở thư mục) + dòng lỗi.
 *
 * Ba họ model có ba lệnh Rust khác nhau nhưng người dùng đọc CÙNG MỘT hàng; đây là chỗ duy nhất
 * dịch ba cái tên nút, để SdcppKhoBlock / SettingsPanel (MiniMax) / CutSettingsSection không
 * mỗi nơi gõ lại «Đổi…». Nút «Dời…» chỉ vẽ khi có `onMove` (họ nào chưa có lệnh dời thì không có
 * nút giả). `busyReason` khoá cả ba (đang tải thì không được dời kho đi).
 */
import { PathField } from '../ui';
import { useT } from '../../lib/i18n';

export interface ModelRootRowProps {
  label?: string;
  path: string;
  info?: string;
  onChange?: () => void;
  onMove?: () => void;
  onOpen?: () => void;
  /** Đường dẫn XUỐNG DÒNG thay vì cắt đuôi — dùng khi hàng nằm trong khối chi tiết đã mở ra. */
  wrap?: boolean;
  busyReason?: string;
  /** Câu lỗi tiếng người của lượt đổi/dời gần nhất; mã thô vào `title`. */
  error?: string | null;
  errorCode?: string | null;
  className?: string;
}

export function ModelRootRow({
  label, path, info, onChange, onMove, onOpen, wrap, busyReason, error, errorCode, className,
}: ModelRootRowProps) {
  const t = useT();
  return (
    <div className={className}>
      <PathField
        label={label ?? t('Model folder')}
        path={path}
        placeholder={t('Not chosen')}
        info={info}
        onChange={onChange}
        onMove={onMove}
        onOpen={onOpen}
        wrap={wrap}
        busyReason={busyReason}
        changeLabel={t('Change…')}
        moveLabel={t('Move…')}
        openLabel={t('Open folder')}
      />
      {error ? (
        <div className="mt-1 text-caption text-danger-ink" title={errorCode ?? undefined}>{error}</div>
      ) : null}
    </div>
  );
}
