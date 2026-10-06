/**
 * MODE TABS — bốn nút chế độ của cột điều khiển MiniMax:
 *
 *     T2V | F2V | Reference | Upscale
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐỔI 28/08 THEO PHẢN HỒI ĐẠI CA (điểm 3 + điểm 5) — không phải thiết kế lại
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * · «Start Frame» + «Start + End» GỘP thành MỘT tab tên **F2V**. Hai tab cũ ứng với cùng một
 *   mode engine `i2v` và chỉ khác nhau ở chỗ bày một hay hai ô ảnh — bắt người dùng chọn tab
 *   trước khi biết mình có cần khung cuối hay không, rồi mất ô đã chọn khi đổi ý. Nay khung
 *   cuối là một CÔNG TẮC bên trong `FrameInputs`; ánh xạ xuống engine không đổi (store:
 *   `modeForTab('f2v') === 'i2v'`).
 * · Thêm tab **Upscale**. `modeForTab` vẫn trả **null** cho nó, và null vẫn đúng SAU KHI mode
 *   này đã chạy được (mũi UPSCALE 28/08): nó không có mode ENGINE nào cả — đường của nó là
 *   ffmpeg đóng kèm, không phải bridge h3, nên không có chuỗi mode nào để gửi xuống bridge.
 *   Bẻ `modeForTab` thành `'upscale'` để «cho có» là hứa với tầng Rust một mode h3 không tồn
 *   tại. Tab này có nút riêng (`UpscaleAction`) và sân khấu riêng (`UpscaleStage`).
 *   Tooltip nói ĐÚNG bản chất: nội suy ảnh, không phải AI dựng thêm chi tiết.
 *
 * Dùng `<SegmentedControl>` chuẩn của app (LUAT-GIAO-DIEN «SegmentedControl») chứ không tự chế
 * track — cùng khuôn với công tắc chất lượng của Download.
 *
 * VÌ SAO KHÔNG DISABLE TAB khi gói model chưa cài: người xem phải VÀO ĐƯỢC mọi mode để thấy mặt
 * nó; việc «Missing FL2VA → T2V disabled với Download CTA» được gác ở nút Generate
 * (`GenerateControls`) — nơi hành động thật sự bị chặn, kèm câu chỉ đường.
 *
 * Đổi tab qua `setModeTab` là mọi luật cất/trả nháp chạy ở STORE — component này không cầm luật.
 */
import { SegmentedControl } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { useStore, type MiniMaxModeTab } from '../store/useStore';

export function ModeTabs() {
  const t = useT();
  // Luật selector §I-bis-3: một trường một selector, trả nguyên thuỷ.
  const modeTab = useStore((s) => s.modeTab);
  const setModeTab = useStore((s) => s.setModeTab);

  return (
    <SegmentedControl<MiniMaxModeTab>
      fullWidth
      aria-label={t('Generation mode')}
      value={modeTab}
      onChange={setModeTab}
      options={[
        { value: 't2v', label: t('T2V'), title: t('Text to video — prompt only') },
        {
          value: 'f2v',
          // «F2V» giữ nguyên ở cả hai ngôn ngữ: là TÊN chế độ của model, không phải câu tiếng
          // người — cùng lẽ với «T2V» và với token «Picture n» của khay tham chiếu.
          label: t('F2V'),
          title: t('Frame to video — starts from one image, with an optional end frame'),
        },
        {
          value: 'reference',
          label: t('Reference'),
          title: t('The video follows ordered reference media'),
        },
        {
          value: 'upscale',
          label: t('Upscale'),
          title: t('Enlarge a finished video — image scaling, not AI'),
        },
      ]}
    />
  );
}
