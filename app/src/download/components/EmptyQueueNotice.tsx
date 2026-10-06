/**
 * TRẠNG THÁI RỖNG CỦA HÀNG ĐỢI — một trạng thái CÓ THIẾT KẾ, không phải một vùng trắng (§3.6
 * luật 4). Khung ba vùng quanh nó giữ nguyên (rail · ô link · thẻ · cột tuỳ chọn); chỉ ruột vùng
 * cuộn là câu chào này. 10/09 (gói B, brief §4.2): tiêu đề là LỜI MỜI HÀNH ĐỘNG «Dán link để bắt
 * đầu» thay cho câu tả trạng thái «Chưa có link nào»; dải tóm tắt / dải tổng / chip `0 / 0` KHÔNG
 * còn vẽ ở màn rỗng — `DownloadWorkspace` quyết.
 *
 * `tone="neutral" size="sm"` — «A NOTICE IS neutral sm» (README): đây là những điều ĐÚNG, không
 * phải điều phải xử lý. Căn trái, không hero, không hình minh hoạ — «Nothing is centred that is
 * not a single short line.»
 *
 * The playlist limit is stated RIGHT HERE, before anyone tries: one line saying «the app does
 * NOT do this» is cheaper than an error read after a 30-second wait.
 */
import { ClipboardPaste } from 'lucide-react';
import { Callout } from '../../components/ui';
import { useT } from '../../lib/i18n';

export function EmptyQueueNotice() {
  const t = useT();
  return (
    <Callout tone="neutral" size="sm" icon={<ClipboardPaste />} title={t('Paste a link to start')}>
      {/* Cả hai câu ĐỨNG THƯỜNG TRỰC: câu dán link (check:chu ghim) và ranh giới playlist (UX-04
          ghim — «không để người dùng thử rồi mới biết»), nên không câu nào vào chấm «?». */}
      <p>
        {t('Paste links into the box above — one video per line — or drop a link from the browser anywhere in this window.')}
      </p>
      <p className="mt-1">
        {t('The app downloads single videos. A playlist or channel link is refused with a note, never downloaded.')}
      </p>
    </Callout>
  );
}
