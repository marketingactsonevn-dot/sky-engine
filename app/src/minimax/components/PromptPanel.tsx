/**
 * PROMPT PANEL — the prompt input of the MiniMax control column.
 *
 * Một `<Field>` + `<textarea>` thật, không tự chế control: textarea là input thật nên GIỮ
 * `border-hairline` (một trong bốn chỗ hairline còn được phép — LUAT-GIAO-DIEN §4), chữ
 * `text-body` vì prompt là văn xuôi người dùng đọc–sửa nhiều lần, không phải nhãn.
 *
 * KHÔNG có nút đếm ký tự, không «enhance prompt» — chỉ cần prompt thô. Prompt rỗng
 * không báo đỏ TẠI ĐÂY: ô trống là trạng thái khởi đầu hợp lệ của mọi phiên, câu «Viết prompt
 * trước đã» thuộc về nút Generate (nơi người dùng vừa tỏ ý muốn chạy) — báo lỗi lúc chưa ai làm
 * gì là mắng người mới mở app.
 */
import { Field } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';

export function PromptPanel() {
  const t = useT();
  // Luật selector §I-bis-3: một trường một selector, trả nguyên thuỷ.
  const modeTab = useStore((s) => s.modeTab);
  const prompt = useStore((s) => s.prompt);
  const setPrompt = useStore((s) => s.setPrompt);

  /* TỰ GÁC CỬA như ba anh em cùng cột (11/09) — `FrameInputs`, `ReferenceTray`, `UpscalePanel`
     và `GenerateControls` đều `return null` ngoài tab của chúng, và workspace không cầm luật.
     Tab Upscale KHÔNG đọc prompt: `startUpscale` chỉ gửi đường nguồn + hệ số (grep `prompt`
     trong `core/upscale.ts` + `services/upscaleService.ts` ra 0 kết quả). Một textarea bốn dòng
     không nối vào đâu là đúng thứ §2 của brief đóng đinh: «một control chỉ xuất hiện khi có
     handler thật». */
  if (modeTab === 'upscale') return null;

  return (
    <Field label={t('Prompt')} htmlFor="minimax-prompt">
      <textarea
        id="minimax-prompt"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        rows={4}
        placeholder={t('Describe the video — subject, motion, camera, lighting…')}
        /* resize-y chứ không resize-none: prompt video hay dài, người dùng được quyền kéo cao
           thêm; khoá bề ngang để không phá cột. */
        className="w-full resize-y rounded-control border border-hairline bg-surface p-3 text-body text-ink placeholder:text-ink-mute"
      />
    </Field>
  );
}
