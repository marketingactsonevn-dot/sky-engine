/**
 * DẢI «ĐANG RENDER» — bốn thứ của một lượt đang chạy, ở những tab KHÔNG có sân khấu sinh.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ (lỗi đo được 12/09): đổi sang tab Phóng to giữa lượt là MẤT SẠCH màn hình chạy
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Sân khấu preview là chỗ DUY NHẤT mang bốn thứ của một lượt: thanh %, chip tên bước, dòng
 * «đã chạy · còn khoảng», và nút Huỷ. `PreviewPanel` đổi trọn sân khấu sang `UpscaleStage` khi
 * tab là Phóng to, mà đổi tab giữa lượt là việc được phép — nên sau cú chuyển tab, một lượt
 * render mười lăm phút KHÔNG còn một điểm nào trên màn nói rằng nó đang chạy, và đường huỷ
 * duy nhất còn lại là ⌘. (khi ấy phím này còn chết lúc ngăn Thư viện mở — sửa 26/09, xem
 * `usePhimTatMiniMax`).
 *
 * ĐẶT TRÊN CÚ RẼ TAB, KHÔNG ĐEO VÀO `UpscaleStage`: `MiniMaxWorkspace` vẽ dải này VÔ ĐIỀU KIỆN
 * và chính nó TỰ GÁC CỬA bằng `tabHasEngine(modeTab)` — đúng khuôn năm component prop-less của
 * cột Create (workspace không cầm một luật hiển thị nào). Đeo vào sân khấu Phóng to là
 * đúng-nhờ-kỷ-luật: tab thứ năm ra đời sẽ quên thêm lần nữa; hỏi `tabHasEngine` là
 * đúng-theo-kiến-trúc, và đó cũng là hàm mà `PreviewPanel` hỏi để rẽ sân khấu.
 *
 * KHÔNG ĐẺ ĐỒNG HỒ THỨ HAI: mốc bấm Tạo nằm ở store (`genStartedAt`) và phép tính nằm ở
 * `hooks/useDongHoLuot.ts` — dải này và dòng tiến độ dưới khung xem đọc CÙNG một hàm. Tên bước
 * cũng vậy: `phaseLabel` nhập từ `PreviewPanel`, không chép bảng pha lần thứ hai.
 *
 * KHÔNG BAO GIỜ CÓ HAI CHỖ CÙNG IN MỘT PHẦN TRĂM: dải chỉ được vẽ khi sân khấu sinh VẮNG MẶT.
 *
 * KHÔNG CHUỖI VIỆT MỚI: mọi câu ở đây đã sống sẵn trong `i18n.ts` (chúng là câu của chính
 * sân khấu sinh) — dải nói CÙNG MỘT GIỌNG với sân khấu, và không khoá nào mọc thêm.
 *
 * `z-40`: ngăn Thư viện mở ra là một lớp `absolute inset-0 z-30` bắt cú bấm ra ngoài. Không
 * nâng dải lên trên nó thì cú bấm đầu tiên vào nút Dừng chỉ ĐÓNG NGĂN — người dùng bấm một cái
 * không thấy gì xảy ra, đúng loại «nút bấm không ăn» mà workspace này đã trả giá một lần.
 */
import { SquareStop } from 'lucide-react';
import { Button, Card, Chip, ProgressBar } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { useDongHoLuot, dongHo } from '../hooks/useDongHoLuot';
import { cancelRun } from '../services/generateService';
import { tabHasEngine, useStore } from '../store/useStore';
import { phaseLabel } from './PreviewPanel';

export function LuotDangChay() {
  const t = useT();
  const modeTab = useStore((s) => s.modeTab);
  const genStatus = useStore((s) => s.genStatus);
  const genPercent = useStore((s) => s.genPercent);
  const genPhase = useStore((s) => s.genPhase);
  const { daChay, conLai } = useDongHoLuot();

  /* Hai điều kiện, không một điều kiện: có lượt đang chạy, VÀ sân khấu sinh đang vắng mặt.
     Vế thứ hai là thứ giữ lời hứa «không bao giờ hai chỗ cùng in một phần trăm». */
  const busy = genStatus === 'generating' || genStatus === 'cancelling';
  if (!busy || tabHasEngine(modeTab)) return null;

  return (
    <Card
      padding="sm"
      data-minimax-run-banner=""
      className="relative z-40 flex shrink-0 items-center gap-3"
    >
      <Chip
        shape="square"
        tone="blue"
        data-minimax-run-banner-step=""
        title={genPhase === null ? undefined : t('Engine step: {ma}', { ma: genPhase })}
      >
        {phaseLabel(t, genPhase)}
      </Chip>
      <div className="min-w-0 flex-1">
        <ProgressBar value={genPercent} aria-label={t('Generation progress')} />
      </div>
      <div className="flex shrink-0 items-center gap-2 text-mono text-ink-soft">
        <span className="tabular-nums">{`${genPercent}%`}</span>
        <span className="tabular-nums">{t('{t} elapsed', { t: dongHo(daChay) })}</span>
        {/* VẮNG MẶT khi chưa đủ mẫu — im còn hơn đoán (xem `useDongHoLuot`). */}
        {conLai !== null && (
          <span className="tabular-nums">{t('about {t} left', { t: dongHo(conLai) })}</span>
        )}
      </div>
      {/* Cancel is a PROCESS: once pressed, the button changes its words AT ONCE instead of going mute. */}
      {genStatus === 'cancelling' ? (
        <Button variant="secondary" size="sm" disabled icon={<SquareStop />}>
          {t('Cancelling…')}
        </Button>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          icon={<SquareStop />}
          title={t('Stop this run — the half-made output is deleted, nothing is kept')}
          onClick={() => void cancelRun()}
        >
          {t('Cancel')}
        </Button>
      )}
    </Card>
  );
}
