/**
 * FRAME INPUTS — ô chọn ảnh neo của tab **F2V** (gộp 28/08, phản hồi Đại ca điểm 3 + điểm 2):
 *
 *     F2V   → ô «Frame đầu»  +  công tắc «Thêm khung cuối»  → (bật) ô «Frame cuối»
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT TAB, HAI CA — CÔNG TẮC CHỨ KHÔNG PHẢI TAB THỨ HAI (điểm 3)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản trước có hai tab «Start Frame» / «Start + End» cho CÙNG một mode engine `i2v`. Đổi ý giữa
 * chừng là đổi tab, mà đổi tab thì store dọn dữ liệu — người dùng mất tấm vừa chọn. Nay khung
 * cuối là một công tắc: bật thì mọc thêm MỘT ô, tắt thì ô ấy biến mất VÀ đường dẫn bị xoá
 * (`setWantEndFrame` giữ bất biến đó ở store — không có khung cuối vô hình).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * XEM TRƯỚC THẬT (điểm 2)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Chọn xong phải THẤY tấm ảnh, không phải đọc tên file. Ô ảnh do `<MediaThumb>` vẽ — nó gánh
 * cả việc giải đường-dẫn-đĩa → URL lẫn việc thu hồi objectURL (xem doc của nó); component này
 * chỉ đưa `path` và quên nó đi.
 *
 * LOẠI TRỪ TRÊN UI: component tự gác cửa `return null` ngoài tab F2V — ở Reference /
 * Upscale nó BIẾN MẤT khỏi cây, không phải bị mờ. Hai control cùng hứa hai điều không thể cùng
 * đúng (anchor và khay reference) không được cùng có mặt; khay bên `ReferenceTray` gác chiều
 * ngược lại.
 *
 * CHỌN FILE đi qua `pickOnePath` — KHUÔN DIALOG SẴN CÓ của app (lib/pick.ts): desktop mở hộp
 * thoại hệ thống thật, dev trình duyệt đi đường import sẵn có. KHÔNG IPC mới. Ba kết cục của
 * pickOnePath được tôn trọng đủ: string = chọn xong, null = người dùng huỷ (IM LẶNG — đổi ý
 * không phải lỗi), ném = lỗi thật (hiện câu đỏ).
 */
import { useState } from 'react';
import { X } from 'lucide-react';
import { Button, Field, IconButton, Switch } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { pickOnePath } from '../../lib/pick';
import { useStore } from '../store/useStore';
import { MediaThumb } from './MediaThumb';

/** Đuôi ảnh cho hộp thoại — khớp họ ảnh `lib/pick.ts` mở được ở cả hai môi trường. */
const FRAME_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tif', 'tiff'];

/** Tên file cuối đường dẫn — chỉ để HIỆN; đường dẫn đầy đủ nằm trong title. */
function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/**
 * MỘT ô ảnh: nhãn + hàng «ô xem trước · tên file (hoặc chưa chọn) · nút Chọn/Đổi · nút bỏ».
 * Hàng theo đúng khuôn «thư mục lưu» của Download OptionsPanel: hộp `bg-sunken` là GIÁ TRỊ ĐỌC
 * (không phải ô gõ nên không viền), nút hệ thống đứng cạnh.
 */
function FrameSlot(props: {
  label: string;
  path: string | null;
  onPick: (path: string) => void;
  onClear: () => void;
  clearLabel: string;
}) {
  const t = useT();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async () => {
    if (picking) return;
    setPicking(true);
    setError(null);
    try {
      // 'Image' là tên bộ lọc cho hộp thoại hệ thống — chuỗi kỹ thuật, không qua t().
      const path = await pickOnePath('Image', FRAME_EXTS);
      if (path !== null) props.onPick(path);
    } catch (cause) {
      // Lỗi thật (đuôi sai, engine import không chạy…) — nguyên văn là DỮ LIỆU, không dịch.
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPicking(false);
    }
  };

  return (
    <Field label={props.label}>
      <div className="flex items-center gap-2">
        <div
          className="flex min-w-0 flex-1 items-center gap-2 rounded-control bg-sunken p-2"
          title={props.path ?? undefined}
        >
          {/* Ô XEM TRƯỚC — luôn có mặt, kể cả khi chưa chọn (khung không được nhảy khi chọn xong). */}
          <MediaThumb
            kind="image"
            path={props.path}
            name={props.path !== null ? baseName(props.path) : undefined}
            className="h-12 w-16"
          />
          {props.path !== null ? (
            /* Tên file là chữ máy đọc theo ký tự → mono, cùng luật với đường dẫn Download. */
            <span className="min-w-0 flex-1 truncate text-mono text-ink">{baseName(props.path)}</span>
          ) : (
            <span className="min-w-0 flex-1 truncate text-body text-ink-mute">{t('No image chosen')}</span>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-1">
          <Button size="sm" variant="ghost" onClick={() => void pick()} disabled={picking}>
            {props.path !== null ? t('Change…') : t('Choose…')}
          </Button>
          {props.path !== null ? (
            <IconButton
              size="sm"
              variant="ghost"
              aria-label={props.clearLabel}
              title={props.clearLabel}
              onClick={props.onClear}
            >
              <X />
            </IconButton>
          ) : null}
        </div>
      </div>
      {error !== null ? <div className="mt-1 text-caption text-danger">{error}</div> : null}
    </Field>
  );
}

export function FrameInputs() {
  const t = useT();
  // Luật selector §I-bis-3: một trường một selector, trả nguyên thuỷ.
  const modeTab = useStore((s) => s.modeTab);
  const firstFramePath = useStore((s) => s.firstFramePath);
  const lastFramePath = useStore((s) => s.lastFramePath);
  const wantEndFrame = useStore((s) => s.wantEndFrame);
  const setFirstFrame = useStore((s) => s.setFirstFrame);
  const setLastFrame = useStore((s) => s.setLastFrame);
  const setWantEndFrame = useStore((s) => s.setWantEndFrame);

  // GÁC LOẠI TRỪ: ngoài tab F2V thì component không tồn tại trên cây — xem doc đầu file.
  if (modeTab !== 'f2v') return null;

  return (
    <div className="flex flex-col gap-3">
      <FrameSlot
        label={t('Start frame')}
        path={firstFramePath}
        onPick={(p) => setFirstFrame(p)}
        onClear={() => setFirstFrame(null)}
        clearLabel={t('Remove the start frame')}
      />

      {/* CÔNG TẮC KHUNG CUỐI — cả hàng là một `<button>`, `<Switch>` chỉ VẼ bên trong (hợp đồng
          bắt buộc của primitive: nó là một `<span>`, lồng control trong control là HTML sai và
          nuốt cú bấm). Đích bấm là cả bề ngang cột, không phải một cái công tắc 36px. */}
      <button
        type="button"
        role="switch"
        aria-checked={wantEndFrame}
        title={t('The video will land on this second image instead of ending wherever the model takes it')}
        onClick={() => setWantEndFrame(!wantEndFrame)}
        className="flex w-full items-center gap-3 rounded-control py-1 text-left transition-colors"
      >
        <span className="min-w-0 flex-1 text-body text-ink">{t('Add an end frame')}</span>
        <Switch name="" on={wantEndFrame} />
      </button>

      {wantEndFrame ? (
        <FrameSlot
          label={t('End frame')}
          path={lastFramePath}
          onPick={(p) => setLastFrame(p)}
          onClear={() => setLastFrame(null)}
          clearLabel={t('Remove the end frame')}
        />
      ) : null}
    </div>
  );
}
