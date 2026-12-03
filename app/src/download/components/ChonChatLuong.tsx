/**
 * HAI THANG CHỌN ĐẦU RA — hình (Best/1080/720/480) và tiếng (MP3/M4A/WAV) — MỘT component,
 * hai chỗ dùng (10/09, gói B): cột tuỳ chọn (thiết lập mặc định) và hộp «Tải lại» (DL-02, bộ chọn
 * của RIÊNG một mục). Trước 10/09 hai thang này nằm thẳng trong `OptionsPanel`; tách ra để hộp
 * tải lại «dùng lại control Download hiện có» đúng nghĩa đen (brief §4.4), không chép.
 *
 * MỘT Ý ĐỊNH, HAI THANG, KHÔNG CÔNG TẮC: `quality === 'audio'` là «chỉ lấy tiếng». Thang không
 * phải phía đang chọn mờ đi (`bg-sunken/50`) chứ không tắt — bấm sang là đổi ý ngay. Xem lịch sử
 * ở `core/types.ts` (`CookieBrowser`) vì sao app tránh cặp «công tắc + ô chọn».
 */
import { SegmentedControl } from '../../components/ui';
import { cn } from '../../components/ui/cn';
import { useT } from '../../lib/i18n';
import type { AudioFormat, QualityLevel } from '../core/types';

export interface ChonChatLuongProps {
  quality: QualityLevel;
  audioFormat: AudioFormat;
  onChange: (patch: { quality: QualityLevel; audioFormat: AudioFormat }) => void;
}

export function ChonChatLuong({ quality, audioFormat, onChange }: ChonChatLuongProps) {
  const t = useT();
  const audioOnly = quality === 'audio';
  return (
    <div className="flex flex-col gap-2">
      <SegmentedControl
        fullWidth
        className={cn('transition-colors', audioOnly && 'opacity-65 hover:opacity-100')}
        aria-label={t('Video quality level')}
        value={audioOnly ? '' : quality}
        onChange={(value) => onChange({ quality: value as QualityLevel, audioFormat })}
        options={[
          { value: 'best', label: t('Best'), title: t('Highest quality the source offers') },
          { value: '1080', label: '1080p' },
          { value: '720', label: '720p' },
          { value: '480', label: '480p' },
        ]}
      />
      <SegmentedControl
        fullWidth
        className={cn('transition-colors', !audioOnly && 'opacity-65 hover:opacity-100')}
        aria-label={t('Audio only')}
        value={audioOnly ? audioFormat : ''}
        onChange={(value) => onChange({ quality: 'audio', audioFormat: value as AudioFormat })}
        options={[
          { value: 'mp3', label: 'MP3', title: t('Plays everywhere') },
          { value: 'm4a', label: 'M4A', title: t('Best quality per megabyte') },
          { value: 'wav', label: 'WAV', title: t('Uncompressed — for editing') },
        ]}
      />
    </div>
  );
}
