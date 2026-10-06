/**
 * DANH SÁCH FORMAT THẬT CỦA MỤC ĐANG CHỌN — «ai cần thì bật» (§3.5): chọn một dòng là mục đó tải
 * bằng `-f <format_id>`, bỏ chọn (dòng «Tự động») là quay về mức chất lượng chung.
 *
 * Dữ liệu là `formats[]` từ probe. THỨ TỰ (đổi 22/08, DL-03): TRỘN SẴN trước, rồi CHỈ HÌNH, rồi
 * CHỈ TIẾNG; trong nhóm thì giảm theo `height` rồi `tbr`. Bản cũ xếp thuần theo height nên bốn
 * dòng đầu của một mục YouTube đều là DASH không tiếng và không có chữ nào nói thế — chọn một dòng
 * là nhận một file câm. Nay dòng chỉ-hình mang chip «KHÔNG TIẾNG · tự ghép» (app ghép `+ba` khi
 * tải), dòng chỉ-tiếng mang chip «CHỈ TIẾNG». Dòng không hình không tiếng đã bị `download.rs` lọc. Chưa chọn mục nào — hoặc mục chưa probe xong — thì nhóm
 * VẪN Ở NGUYÊN CHỖ với một notice: §I-10, panel không có vùng nào biến mất.
 *
 * Mỗi dòng là `<ListRow>` bọc trong `<button>` của CHÍNH NÓ — đúng ghi chú của ListRow: nó là một
 * `<div>` không hành vi, người gọi tự đem nút tới để bàn phím dùng được như chuột.
 */
import { Callout, Chip, ListRow } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { describeFormat } from '../core/format';
import { compareFormats, isAudioOnlyFormat, isVideoOnlyFormat } from '../core/formatKind';
import { useStore } from '../store/useStore';

export function FormatList() {
  const t = useT();
  const selectedId = useStore((s) => s.selectedId);
  const items = useStore((s) => s.items);
  const setItemFormat = useStore((s) => s.setItemFormat);

  const item = items.find((i) => i.id === selectedId) ?? null;

  if (!item || !item.formats || item.formats.length === 0) {
    return (
      <Callout tone="neutral" size="sm">
        {item
          ? t('This item has not been read yet — the formats appear once the probe finishes.')
          : t('Click a queue item to see the formats it offers.')}
      </Callout>
    );
  }

  const sorted = [...item.formats].sort(compareFormats);

  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="block w-full text-left" onClick={() => setItemFormat(item.id, undefined)}>
        <ListRow
          interactive
          selected={!item.formatId}
          title={t('Automatic — follow the quality level')}
          subtitle={t('The safe default: yt-dlp picks the best match')}
        />
      </button>
      {sorted.map((f) => (
        <button
          key={f.formatId}
          type="button"
          className="block w-full text-left"
          onClick={() => setItemFormat(item.id, f.formatId)}
        >
          <ListRow
            interactive
            selected={item.formatId === f.formatId}
            title={describeFormat(f)}
            subtitle={
              /* format_id + ghi chú của yt-dlp: chữ máy, đọc theo ký tự → mono nhỏ. */
              <span className="text-mono-sm">
                #{f.formatId}
                {f.note ? ` · ${f.note}` : ''}
              </span>
            }
            trailing={
              <>
                {isVideoOnlyFormat(f) && (
                  /* Chip CHỮ, không chỉ màu: «không tiếng» là thứ phải đọc được trước khi bấm. */
                  <Chip size="micro" shape="square" tone="blue" title={t('This stream has no audio — the app merges the best audio track into it when downloading')}>
                    {t('NO AUDIO · merged')}
                  </Chip>
                )}
                {isAudioOnlyFormat(f) && (
                  <Chip size="micro" shape="square">{t('AUDIO ONLY')}</Chip>
                )}
                <Chip shape="square">{f.ext}</Chip>
              </>
            }
          />
        </button>
      ))}
    </div>
  );
}
