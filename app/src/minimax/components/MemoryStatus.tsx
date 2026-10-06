/**
 * H3 RAM STATUS STRIP + RELEASE MEMORY BUTTON — final position and wording.
 *
 * VÌ SAO CÓ DẢI NÀY: model H3 chiếm hàng chục GB RAM khi Fast mode giữ nó lại giữa hai lượt
 * generate. Người dùng cần THẤY khoản chiếm đó và có một nút trả lại — không phải
 * restart app. Dải đứng NGOÀI các tab phụ, luôn hiện, vì «đang tốn bao nhiêu RAM» là câu hỏi
 * thường trực chứ không phải một mục thiết lập.
 *
 * PLAN 05 NỐI DÂY THẬT: `memLoadedRam` trong store là lời của BRIDGE (event status/done),
 * không phải suy diễn UI. Nút mở khi model còn trong RAM và không có lượt render sống; bấm là
 * `minimax_release_memory` → bridge h3_cache_clear + h3_free — app không restart.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BUG ĐẠI CA BẮT ĐƯỢC 28/08 — «ô H3 Memory vẫn ghi *Weights not loaded — 0 GB in RAM* dù model
 * đã nạp». Hai lỗi chồng lên nhau, cả hai đều nằm ngoài file này:
 *
 *   1. `memLoadedRam` chỉ bật khi có event `status` — mà Rust **chưa từng gửi lệnh `status`**.
 *      Không lệnh → không event → cờ đứng `false` cả phiên. Sửa ở `minimax.rs::hoi_trang_thai`
 *      (hỏi lúc nhận việc, lúc chốt việc, lúc mở workspace).
 *   2. Câu chữ ĐÓNG CỨNG «0 GB» — kể cả khi cờ đúng thì con số vẫn là một hằng. Nay ô này khoe
 *      `memLoadedBytes`: RAM THẬT của tiến trình bridge, đo bằng `phys_footprint` chứ không
 *      phải RSS. Khác biệt không nhỏ: cùng một lượt render, RSS nói 5,8 GB, thật là 32 GB —
 *      buffer Metal không được tính vào resident size.
 *
 * Hậu quả của (1) không chỉ là một dòng chữ sai: nút Release Memory mờ theo cờ ấy, nên người
 * dùng KHÔNG có đường nào trả lại 32 GB ngoài việc thoát app.
 */
import { MemoryStick } from 'lucide-react';
import { Button, Card, InfoDot, SectionLabel } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { releaseRam } from '../services/generateService';
import { useStore } from '../store/useStore';

export function MemoryStatus() {
  const t = useT();
  const genStatus = useStore((s) => s.genStatus);
  const memLoadedRam = useStore((s) => s.memLoadedRam);
  const memLoadedBytes = useStore((s) => s.memLoadedBytes);
  const busy = genStatus === 'generating' || genStatus === 'cancelling';

  // Locked while rendering; locked too when nothing is loaded — a button that can be pressed but
  // does nothing is a button that lies.
  const khoa = busy || !memLoadedRam;

  // GB thập phân (10^9) — cùng đơn vị Finder/About This Mac dùng, để con số ở đây so được với
  // con số người dùng thấy ở nơi khác. Một chữ số lẻ là đủ: 32,0 GB, không phải 32,0000 GB.
  const gb = (memLoadedBytes / 1_000_000_000).toFixed(1);

  return (
    <Card padding="sm" className="flex shrink-0 items-center gap-3">
      <MemoryStick className="size-4 shrink-0 text-ink-soft" aria-hidden />
      <SectionLabel className="shrink-0">{t('H3 memory')}</SectionLabel>
      {/* TRẠNG THÁI NGẮN + CHẤM «?» (mũi TEXT, 29/08). Trước đây ô này nhồi cả trạng thái lẫn
          bài giảng vào MỘT dòng `truncate` — nghĩa là nửa sau bị cắt cụt ngay trên màn hình:
          chữ vừa chiếm chỗ vừa không đọc được, cách hỏng tệ nhất của cả hai bên. Nay con số RAM
          (thứ mũi H3 vừa chữa cho nói thật) đứng cạnh hai chữ trạng thái, còn câu giảng nằm
          nguyên vẹn trong chấm — đọc được đầy đủ, bằng chuột hay bằng Tab. */}
      <span className="min-w-0 flex-1 truncate text-caption text-ink-soft">
        {memLoadedRam ? `${t('Warm in RAM')} · ${gb} GB` : t('Not loaded')}
      </span>
      <InfoDot label={t('H3 memory')}>
        {memLoadedRam
          ? t('The model is warm in RAM — the next generate starts faster. Release it to get the RAM back.')
          : t('Weights not loaded — nothing in RAM. The model loads on the first Generate and stays for faster follow-ups.')}
      </InfoDot>
      <Button
        variant="secondary"
        size="sm"
        disabled={khoa}
        title={
          busy
            ? t('A video is being generated — stop it first, then release the memory.')
            : memLoadedRam
              ? t('Frees the model RAM without restarting the app — the next generate reloads it.')
              : t('Nothing is loaded, so there is nothing to release. After a real run this frees the model RAM without restarting the app.')
        }
        onClick={() => void releaseRam()}
      >
        {t('Release Memory')}
      </Button>
    </Card>
  );
}
