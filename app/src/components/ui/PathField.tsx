/**
 * MỘT ĐƯỜNG DẪN THƯ MỤC — nhãn nhỏ, ô đọc-chỉ (mono, cắt đuôi, rê chuột thấy đủ) và hàng nút nhỏ.
 *
 *   <PathField label={t('Output folder')} path={thuMucRa} placeholder={t('Not chosen')}
 *              info={t('Clips are written here.')}
 *              onChange={chonThuMuc} changeLabel={t('Change…')}
 *              onOpen={moThuMuc} openLabel={t('Open folder')} />
 *   <PathField … onMove={doiChoModel} moveLabel={t('Move…')} busyReason={t('Downloading…')} />
 *
 * VÌ SAO CÓ (chuẩn hoá 04/09): `PathBox` (MiniMax), `OPath` (sd.cpp) và cụm nút đường dẫn của
 * Cut là ba cách vẽ cùng một thứ. Ba nút có tên cố định — «Đổi…» · «Dời…» (chỉ khi
 * `onMove`) · «Mở thư mục» — nhưng CHỮ đến qua prop vì primitive không gọi `t()`; nút chỉ vẽ khi
 * có handler tương ứng.
 *
 * `onChange` là «người dùng bấm Đổi…» — người gọi mở hộp chọn thư mục gốc rồi tự ghi đường mới;
 * primitive không giữ trạng thái. `busyReason` khoá cả ba nút và làm `title` của chúng: đang tải
 * model thì không được dời thư mục model đi.
 */
import React from 'react';
import { Button } from './Button';
import { SectionLabel } from './SectionLabel';
import { cn } from './cn';
import { useT } from '../../lib/i18n';

export interface PathFieldProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  label: React.ReactNode;
  path: string;
  /** Chữ trong ô khi `path` rỗng. */
  placeholder?: string;
  /** Câu giải thích sau chấm «?» cạnh nhãn. */
  info?: string;
  /** Bấm «Đổi…». */
  onChange?: () => void;
  /** Bấm «Mở thư mục». */
  onOpen?: () => void;
  /** Bấm «Dời…» — nút chỉ vẽ khi có handler này. */
  onMove?: () => void;
  disabled?: boolean;
  /**
   * XUỐNG DÒNG THAY VÌ CẮT ĐUÔI (05/09 vòng 4, CH-01).
   *
   * Ô mặc định `truncate` + `title` là đúng cho một hàng đứng giữa màn: đường dẫn dài vô hạn,
   * và hàng ấy chỉ cần nói «đại khái ở đâu». Nhưng khi ô này nằm TRONG khối «Thư mục & chi tiết
   * kỹ thuật» — chỗ người ta MỞ RA đúng để đọc đường đầy đủ — thì cắt đuôi là giấu chính thứ
   * người ta vừa mở ra tìm. `title` không cứu được: bàn phím và màn cảm ứng không rê chuột được,
   * và một đường bị cắt thì KHÔNG BÔI ĐEN CHÉP ĐƯỢC phần đuôi. Lệnh CH-01 nguyên văn: «mở chi
   * tiết vẫn đọc/sao chép được đường dẫn».
   */
  wrap?: boolean;
  /** Có thì cả ba nút khoá và mang câu này làm `title`. */
  busyReason?: string;
  changeLabel?: string;
  openLabel?: string;
  moveLabel?: string;
}

export const PathField = React.forwardRef<HTMLDivElement, PathFieldProps>(function PathField(
  {
    label, path, placeholder, info, onChange, onOpen, onMove, disabled, wrap, busyReason,
    changeLabel, openLabel, moveLabel, className, ...rest
  },
  ref,
) {
  const t = useT();
  const khoa = disabled || busyReason !== undefined;
  const rong = path.length === 0;
  const nut = [
    /* ⚠ NHÃN CÓ ĐƯỜNG LUI, VÌ MỘT NÚT KHÔNG CHỮ LÀ MỘT NÚT KHÔNG AI HIỂU (07/09 v8).
       Bệnh Boss chụp được: khối «Xuất ảnh» của tab Mặc định bày một hình tròn rỗng ngay dưới ô
       đường dẫn. Nguyên nhân: chỗ gọi truyền `onChange` mà QUÊN `changeLabel`, và primitive vẽ
       thẳng `nhan: undefined` ra thành một nút rỗng — trông như một control hỏng, và với trình
       đọc màn hình thì nó là một nút không tên.
       Sửa ở ĐÂY chứ không chỉ ở chỗ gọi: chỗ gọi quên một prop là chuyện sẽ lặp lại, còn một
       primitive không thể vẽ ra nút câm thì lỗi ấy hết đường sinh. Chữ mặc định là chữ mà năm
       chỗ gọi khác đang truyền tay, nên không màn nào đổi nghĩa. */
    onChange ? { key: 'doi', nhan: changeLabel ?? t('Change…'), bam: onChange } : null,
    onMove ? { key: 'doi-cho', nhan: moveLabel ?? t('Move…'), bam: onMove } : null,
    onOpen ? { key: 'mo', nhan: openLabel ?? t('Open folder'), bam: onOpen, canPath: true } : null,
  ].filter((n): n is NonNullable<typeof n> => n !== null);

  return (
    <div ref={ref} {...rest} className={cn('flex min-w-0 flex-col gap-2', className)}>
      <SectionLabel size="xs" info={info}>
        {label}
      </SectionLabel>
      {/* `title` = đường đầy đủ: ô cắt đuôi, mà đuôi mới là phần người ta cần đọc của một đường
          dẫn — không tooltip thì là cắt câm. */}
      <div
        title={rong ? undefined : path}
        className={cn(
          'flex min-w-0 items-center rounded-control bg-sunken px-3',
          /* Cao đúng một bậc control khi cắt đuôi; nở theo chữ khi `wrap` (vẫn đủ 32 px sàn). */
          wrap ? 'min-h-control-md py-1.5' : 'h-control-md',
          khoa && 'opacity-50',
        )}
      >
        <span className={cn(
          'min-w-0 flex-1',
          wrap ? 'break-all' : 'truncate',
          rong ? 'text-caption text-ink-soft' : 'text-mono text-ink',
        )}>
          {rong ? placeholder : path}
        </span>
      </div>
      {nut.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {nut.map((n) => (
            <Button
              key={n.key}
              size="sm"
              variant="secondary"
              onClick={n.bam}
              /* «Mở thư mục» thêm điều kiện có đường: mở một thư mục rỗng tên là mở Finder về
                 nhà — một cú bấm không làm điều người ta tưởng. */
              disabled={khoa || (n.canPath === true && rong)}
              title={busyReason}
            >
              {n.nhan}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
});
