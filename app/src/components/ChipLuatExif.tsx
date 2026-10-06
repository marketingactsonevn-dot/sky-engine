/**
 * CHIP «LUẬT ĐÃ TỰ ÁP» TRÊN KHUNG XEM (HM-RT-26) — cụm chip trạng thái của `Viewer` (cạnh PROXY,
 * «NO FACE» và cờ giữ/loại): chỗ DUY NHẤT trên khung xem để đọc trạng thái của tấm đang mở. Soi Chrome
 * 24/09 (1440×900): cụm này nằm góc dưới-phải khung xem, dưới hộp «Engine không phản hồi» khi có.
 *
 * VÌ SAO PHẢI CÓ: luật áp NGẦM lúc nhập ảnh — mở một tấm thấy màu đã ấm lên mà không biết vì sao là
 * đúng loại «bất ngờ» mà đặc tả gọi tên. Chip nói TÊN luật (dữ liệu người dùng đặt, không dịch) và
 * tooltip nói cách gỡ.
 *
 * CHỈ HIỆN KHI ẢNH CÒN `dirty`: `Photo.luatExif` là ghi nhận lúc nhập, không phải trạng thái; ⌘Z bước
 * «Luật tự áp» (hoặc đặt lại hết) đưa params về mặc định ⇒ chip tắt theo thay vì kể một việc đã bị gỡ.
 * Hai selector trả giá trị NGUYÊN THUỶ/tham chiếu ổn định ⇒ ảnh khác đổi không vẽ lại chip này.
 */
import { Wand2 } from 'lucide-react';

import { useT } from '../lib/i18n';
import { useStore } from '../store/useStore';
import { Chip } from './ui';

export function ChipLuatExif(): React.ReactElement | null {
  const t = useT();
  const ten = useStore((s) => (s.photoId ? s.photos[s.photoId]?.luatExif : undefined));
  const dirty = useStore((s) => (s.photoId ? s.photos[s.photoId]?.dirty === true : false));
  if (!ten?.length || !dirty) return null;
  return (
    <Chip
      size="micro"
      tone="neutral"
      icon={<Wand2 />}
      data-chip-luat-exif=""
      className="max-w-64"
      title={t('Applied automatically on import by: {names}. Undo (⌘Z) removes it.', { names: ten.join(' · ') })}
    >
      {/* Tên luật là chữ người dùng gõ (≤ 60 ký tự) — cắt đuôi ở 256 px, bản đủ nằm ở `title`. */}
      <span className="truncate">
        {ten.length > 1 ? t('Rule: {name} +{n}', { name: ten[0], n: ten.length - 1 }) : t('Rule: {name}', { name: ten[0] })}
      </span>
    </Chip>
  );
}
