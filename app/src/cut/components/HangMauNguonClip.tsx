/**
 * HÀNG «MÀU NGUỒN» CỦA BẢNG THUỘC TÍNH CLIP (HM-FC-15 + HM-FC-36) — hàng ĐẦU của nhóm «Hình», vì trong file
 * ra đây là mắt ĐẦU chuỗi hình (`chuoiMauNguon` ngay sau `setpts`, trước chống rung/da/màu/LUT).
 *
 * Hai việc, một hàng:
 *   · NÓI file khai gì — nhãn HDR (HLG/PQ/BT.2020) và dải (tv/pc/không khai) đọc từ probe của CHÍNH nguồn clip.
 *     HDR không có công tắc (quyết định 15: tự dò) — chỉ một dòng nói nó sẽ được đưa về BT.709 khi clip nén lại,
 *     và clip sao chép nhanh thì giữ nguyên HDR.
 *   · GHI ĐÈ DẢI cho file khai sai cờ: ba nấc «theo file · hẹp · đủ». Ghi cho MỌI clip cùng nguồn trong một bước
 *     hoàn tác (`setDaiMauNguon`) — dải màu là tính chất của FILE, sửa từng clip là để sót clip.
 *
 * GIỚI HẠN NÓI THẲNG (luật «không nút giả»): khung xem trước là thẻ `<video>` của WebKit, nó đọc cờ của file và tự
 * tone-map HDR — ghi đè dải chỉ đổi FILE RA (và ô mẫu màu, vốn đi qua chính ffmpeg). Câu «?» nói điều đó.
 *
 * File export ĐÚNG MỘT giá trị runtime (§I-bis-2 — Fast Refresh).
 */
import { useStore } from '../store/useStore';
import { sourceOf } from '../store/sources';
import { daiMauHopLe, nhanMauNguon, tinHieuHdr } from '../engine/mauNguon';
import { useT } from '../../lib/i18n';
import type { DaiMau } from '../core/types';
import type { VideoSegment } from '../types';
import { Field, SegmentedControl } from './ui';

type Nac = 'file' | DaiMau;

export function HangMauNguonClip({ clip }: { clip: VideoSegment }) {
  const t = useT();
  const sources = useStore((s) => s.sources);
  const segments = useStore((s) => s.segments);
  const setDaiMauNguon = useStore((s) => s.setDaiMauNguon);

  const nguon = sourceOf(sources, clip);
  const video = nguon?.probe?.video;
  const nhan = nhanMauNguon(video);
  const hdr = tinHieuHdr(video) !== null;
  const nac: Nac = daiMauHopLe(clip.daiMau) ?? 'file';
  /* Số clip cùng nguồn — đúng luật `setDaiMauNguon` (thanh nguồn/dòng tiêu đề không tính). */
  const soCungNguon = nguon
    ? segments.filter((s) => !s.isSource && !s.isGroup && sourceOf(sources, s)?.id === nguon.id).length
    : 1;

  const fileKhai =
    video?.colorRange === 'pc'
      ? t('The file says full range (0-255).')
      : video?.colorRange === 'tv'
        ? t('The file says limited range (16-235).')
        : t('The file does not state its range; players read it as limited.');
  const dongHdr = nhan
    ? hdr
      ? t('{label} HDR source: brought to BT.709 whenever this clip is re-encoded. A fast copy keeps the HDR file as it is.', { label: nhan })
      : t('{label} wide-gamut source: brought to BT.709 whenever this clip is re-encoded.', { label: nhan })
    : null;

  return (
    <Field
      label={t('Source colour range')}
      hint={[dongHdr, nac === 'file' ? fileKhai : t('Applies to all {n} clips from this source. The clip is re-encoded.', { n: String(soCungNguon) })]
        .filter(Boolean)
        .join(' ')}
      info={t('Only for a file that states its range wrongly: blacks crushed or whites clipped after colour means the file is really full range; a grey, washed-out picture means it is really limited. The preview plays the file as it is flagged - only the exported file and the colour swatches change.')}
    >
      <SegmentedControl
        size="sm"
        fullWidth
        value={nac}
        options={[
          { value: 'file', label: t('As flagged') },
          { value: 'tv', label: t('Limited'), title: t('Read as limited range, 16-235') },
          { value: 'pc', label: t('Full'), title: t('Read as full range, 0-255') },
        ]}
        onChange={(v) => setDaiMauNguon(clip.id, v === 'file' ? null : (v as DaiMau))}
      />
    </Field>
  );
}
