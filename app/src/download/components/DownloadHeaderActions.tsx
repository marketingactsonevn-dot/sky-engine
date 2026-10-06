/**
 * CỤM NÚT BÊN PHẢI HEADER KHI Ở WORKSPACE DOWNLOAD — cắm vào ổ `actions` của Header chung.
 *
 * HAI NÚT LỚN CÙNG Ở ĐÂY — Đại ca chốt 16/08: «Cả hai trên header». DỪNG đứng TRƯỚC TẢI TẤT CẢ,
 * sát vạch ngăn, và TẢI TẤT CẢ sát mép phải — cùng thứ tự với cặp STOP · START_RENDER của Cut và
 * cụm «đưa ảnh ra khỏi app» của Retouch: hành động cuối cùng của phiên nằm ở chỗ mắt tìm nó.
 * Mỗi nút CHỈ CÓ MỘT CHỖ — bài học START_RENDER từng bị xoá khỏi sidebar Cut («the two were the
 * same button in two places»).
 *
 * This cluster is SHORT ON PURPOSE (three view buttons + divider + two buttons): the workspace
 * toggle sits in the middle of the BAR and is squeezed by the widest cluster; the «Download»
 * segment already costs width at 1024 px, so this cluster must not create a new worst case —
 * check it at 1024 px.
 *
 * Nút mờ thì TOOLTIP NÓI LÝ DO — «một nút mờ không có lời giải thích thì không phân biệt được với
 * một nút hỏng» (ghi chú FileRow, panels/Group.tsx).
 *
 * 10/09 (gói B, brief §4.1): «Header workspace chỉ hiện Download all khi có item sẵn sàng; Stop
 * all chỉ hiện khi có job đang chạy. Không giữ nút disabled lớn ở trạng thái không liên quan.»
 * Đây là lệnh ngược với lối «rơi về secondary» 29/08 ở dưới, nên lối ấy chỉ còn đúng cho ca
 * yt-dlp HỎNG mà vẫn có mục (nút mờ + tooltip, không giấu một nút hỏng). Hàng nút nay ĐỔI SỐ NÚT
 * theo trạng thái; để nó không «nhảy chỗ» dưới con trỏ, hai nút giữ cùng thứ tự và vạch ngăn chỉ
 * vẽ khi có ít nhất một nút — không có nút thì cũng không có vạch mồ côi.
 *
 * HEADER HẸP (04/09): cụm này không có hành động phụ nào ngoài ba nút cách-nhìn, và ba
 * nút ấy tự gom vào «…» bên trong `<HeaderViewControls>` khi `useHeaderHep()` bật. DỪNG và TẢI
 * TẤT CẢ ở lại thanh — `shrink-0` trên vỏ là lời thề «không nhường chỗ» mà `check:header:hep`
 * chấm cho mọi cụm chứa nút chính.
 */
import type { ReactNode } from 'react';
import { Download, Square } from 'lucide-react';
import { Button, Divider } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';

export function DownloadHeaderActions({ viewControls }: { viewControls?: ReactNode }) {
  const t = useT();
  const items = useStore((s) => s.items);
  const waitingIds = useStore((s) => s.waitingIds);
  const batchArmed = useStore((s) => s.batchArmed);
  const ytdlp = useStore((s) => s.ytdlp);
  const startAll = useStore((s) => s.startAll);
  const stopAll = useStore((s) => s.stopAll);

  const readyCount = items.filter((i) => i.state === 'ready').length;
  const pendingCount = items.filter((i) => i.state === 'queued' || i.state === 'probing').length;
  const activeCount = items.filter((i) => i.state === 'downloading' || i.state === 'merging').length;

  const ytdlpBroken = ytdlp !== null && !ytdlp.ok;
  /* Còn link đang probe cũng bấm được: TẢI TẤT CẢ «lên đạn» cả lô (`batchArmed`) — mục nào đọc
     xong tự vào hàng, người dùng không phải quay lại bấm lần hai. */
  const canStart = !ytdlpBroken && (readyCount > 0 || pendingCount > 0);
  /* DỪNG phải với tới được cả lô ĐÃ LÊN ĐẠN mà chưa mục nào chạy (bấm TẢI TẤT CẢ lúc mọi link còn
     đang đọc): thiếu vế thứ ba là người dùng nhận ra sai thư mục mà không có cách nào chặn — từng
     probe xong là từng mục tự lao vào tải, trước mắt một nút DỪNG mờ. */
  const canStop = activeCount > 0 || waitingIds.length > 0 || (batchArmed && pendingCount > 0);

  /* Có gì để tải không — kể cả khi yt-dlp hỏng: khi ấy nút VẪN vẽ nhưng mờ, tooltip nói vì sao
     (một nút hỏng biến mất là người dùng tưởng app không có chức năng tải). */
  const coViecTai = readyCount > 0 || pendingCount > 0;
  const startTitle = ytdlpBroken
    ? t('yt-dlp is missing — downloads are unavailable')
    : t('Download every item that is ready — links still being read join in as they finish');

  return (
    <div className="flex shrink-0 items-center gap-2">
      {viewControls}

      {/* Vạch ngăn nói «nút bên phải là hành động của lô» — cùng vai với vạch trước cụm xuất của
          Retouch, không phải trang trí. Không nút thì không vạch. */}
      {canStop || coViecTai ? <Divider orientation="vertical" /> : null}

      {/* MÀU THEO VIỆC CÓ THẬT (29/08, luật §Đ), và từ 10/09 CÓ VIỆC MỚI CÓ NÚT (brief §4.1):
          «Stop all» đỏ chỉ đứng đây khi thật sự có thứ để dừng — không còn bản mờ `secondary`. */}
      {canStop ? (
        <Button
          variant="danger"
          icon={<Square />}
          title={t('Stop the batch — running items are killed and their half-written files deleted; finished files stay')}
          onClick={stopAll}
        >
          {t('Stop all')}
        </Button>
      ) : null}

      {coViecTai ? (
        <Button
          variant="primary"
          icon={<Download />}
          className="text-label"
          disabled={!canStart}
          title={startTitle}
          onClick={startAll}
        >
          {t('DOWNLOAD_ALL')}
        </Button>
      ) : null}
    </div>
  );
}
