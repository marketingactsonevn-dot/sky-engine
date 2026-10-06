/**
 * NẤC LỊCH SỬ CỦA NGĂN MỞ RỘNG — mọi lượt generate đã xong, vẽ bằng ĐÚNG lưới thumbnail của
 * nấc Thư viện (`LuoiThumbnail` trong `LibraryPanel.tsx`).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VẤN ĐỀ 8 CỦA ĐẠI CA (28/08, mũi MM-UI) — BẢNG 9 CỘT CHIẾM TRỌN BỀ NGANG ĐÃ ĐI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐO TRÊN TRÌNH DUYỆT THẬT trước khi sửa (Chrome 1512×950, `?mmDemo=historyLibrary`, ngăn mở
 * rộng): mỗi hàng **1440 × 41 px — trọn bề ngang ngăn** và **0 thumbnail** trong cả bảng. Một
 * bảng nói về video mà không có lấy một hình là thứ Đại ca gọi là «xấu và phí chỗ».
 *
 * ĐỔI: cùng lưới thumbnail 160px của nấc Thư viện. Hai nấc DÙNG CHUNG một loại thẻ — chính là
 * luật mà dải đáy đã đặt cho thẻ nhỏ ở đợt FOOTER, nay áp cho cả ngăn: đổi nấc chỉ đổi CHỮ trên
 * thẻ (tên file ↔ prompt), không đổi hình dạng lưới. Ngăn nhảy hình mỗi lần bấm nấc là thứ làm
 * nó trông «chưa xong».
 *
 * TÁM CỘT KHÔNG BỊ VỨT — CHÚNG CHUYỂN CHỖ (luật Đại ca đặt cho vấn đề 7, áp luôn cho vấn đề 8):
 * chế độ · chất lượng · kích thước · thời lượng · seed · lúc tạo · trạng thái gộp thành MỘT câu
 * trong `title` của thẻ, còn cột PROMPT — thứ người ta thật sự quét mắt tìm — lên làm dòng chữ
 * dưới thumbnail. Cột ACTIONS thành khay hover với đủ bốn nút cũ (dùng lại · mở · thư mục ·
 * xoá/gỡ). Không một hành động nào mất đi.
 *
 * ĐÁNH ĐỔI ĐÃ BIẾT VÀ NÓI RA (§A-11): bảng cho phép so sánh THEO CỘT giữa nhiều lượt (liếc dọc
 * xem lượt nào seed nào); lưới thumbnail thì không — muốn số thì phải rê chuột từng thẻ. Đổi lại
 * người dùng NHÌN THẤY video mình đã làm thay vì đọc chín cột chữ, và đó đúng là điều Đại ca đòi.
 *
 * «Use again» dựng lại TRỌN bối cảnh lượt chạy — phép đó KHÔNG nằm trong file này: nó là
 * `applyRunAgain` của `services/reuseRun.ts`, vì dải đáy và nấc Thư viện cũng mời «dùng lại».
 * Ba chỗ gọi, một hàm; file này chỉ còn là chỗ BẤM.
 *
 * BADGE «File missing»: đo bằng `minimax_probe_outputs` (historyService), không đoán — thẻ đổi
 * chữ sang đỏ và nút xoá thành nút gỡ bản ghi, đúng như nấc Thư viện.
 */
import { useT } from '../../lib/i18n';
import { actualSecondsForFrames } from '../core/timing';
import type { MiniMaxMode, MiniMaxPreset } from '../core/types';
import { useStore } from '../store/useStore';
import { LuoiThumbnail } from './LibraryPanel';
import type { MucLuoi } from './LibraryPanel';

/** Nhãn mode như TAB bên phải gọi chúng — cùng chữ ở hai nơi, người dùng không phải phiên dịch. */
const MODE_LABELS: Record<MiniMaxMode, string> = {
  t2v: 'Text to Video',
  i2v: 'Start Frame',
  reference: 'Reference',
};

const PRESET_LABELS: Record<MiniMaxPreset, string> = {
  draft: 'Draft',
  balanced: 'Balanced',
  high: 'High',
};

export function HistoryPanel() {
  const t = useT();
  /* Selector nguyên thuỷ / tham chiếu sẵn có — không .map trong selector (React #185). */
  const history = useStore((s) => s.history);
  const library = useStore((s) => s.library);
  const missingOutputIds = useStore((s) => s.missingOutputIds);

  const muc: MucLuoi[] = history.map((item) => {
    const lib = library.find((l) => l.id === item.id) ?? null;
    const missing = missingOutputIds.includes(item.id);
    return {
      id: item.id,
      /* Dòng chữ dưới thumbnail là PROMPT — cột duy nhất người ta quét mắt tìm. */
      tieuDe: item.prompt,
      /* TÁM CỘT CŨ, một câu. Thứ tự giữ đúng thứ tự cột của bảng đã thay để mắt quen không phải
         học lại: chế độ · chất lượng · kích thước · thời lượng · seed · lúc tạo · trạng thái. */
      chiTiet: [
        t(MODE_LABELS[item.mode]),
        t(PRESET_LABELS[item.preset]),
        `${item.width}×${item.height}`,
        `${actualSecondsForFrames(item.frames).toFixed(1)}s`,
        `${t('Seed')} ${item.seed === '' ? t('random') : item.seed}`,
        new Date(item.createdAt).toLocaleString(),
        missing ? t('File missing') : t('Completed'),
      ].join(' · '),
      width: item.width,
      height: item.height,
      giay: actualSecondsForFrames(item.frames),
      outputPath: item.outputPath,
      /* Bản ghi history không mang tên file — cắt từ đường đĩa, cùng phép mà dải đáy dùng. */
      fileName: lib?.fileName ?? item.outputPath.split('/').pop() ?? item.outputPath,
      missing,
      hist: item,
    };
  });

  return (
    <LuoiThumbnail
      muc={muc}
      rong={t('No videos generated yet — every finished run lands here with its full settings.')}
    />
  );
}
