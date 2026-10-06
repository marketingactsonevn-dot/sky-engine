/**
 * KHỐI CHIP CẠNH WORDMARK KHI ĐANG Ở WORKSPACE CUT — chip phiên bản «V1.6» và, chỉ khi thiếu
 * FFmpeg, chip đỏ NO_FFMPEG. Truyền vào ổ `status` của Header chung (thay chỗ chip sức khoẻ engine
 * Python — engine ấy không liên quan gì đến việc cắt video, chip của nó ở đó là nói dối).
 *
 * Chép từ nửa trên của `App Cut Video Engine/src/components/Header.tsx`. NO_FFMPEG là the one
 * condition that makes the whole workspace decorative, so it is the loudest thing in the bar: the
 * only red surface in the header, a warning glyph so the alarm is not carried by the tint alone, a
 * slow pulse (suppressed for anyone who asked the OS for less motion), and clickable — it repeats
 * the sentence as a toast, because a toast fades and the reason has to stay reachable.
 */
import { AlertTriangle } from 'lucide-react';
import { useStore } from '../store/useStore';
import { APP_VERSION, APP_VERSION_SHORT } from '../core/version';
import { FFMPEG_MISSING_MESSAGE, ffmpegMissingMessage } from '../hooks/useRenderBlockedReason';
import { notify } from '../host';
import { useT } from '../../lib/i18n';
import { Chip } from './ui';

export function CutBrandStatus() {
  const t = useT();
  /** Null while unknown, false once the desktop shell reports no usable FFmpeg. */
  const ffmpegOk = useStore((s) => s.ffmpegAvailable);

  return (
    <>
      <Chip className="shrink-0" shape="square" title={`FastCut::Engine ${APP_VERSION}`}>
        {APP_VERSION_SHORT}
      </Chip>
      {ffmpegOk === false && (
        <button
          type="button"
          onClick={() => notify('error', ffmpegMissingMessage())}
          className="shrink-0 cursor-pointer rounded-chip motion-safe:animate-pulse"
          title={`${t(FFMPEG_MISSING_MESSAGE)} ${t('Install it, make sure it is on the PATH, then restart the app.')}`}
          aria-label={t('FFmpeg is missing - clips cannot be cut until FFmpeg is installed')}
        >
          <Chip tone="red" shape="square" icon={<AlertTriangle />}>
            NO_FFMPEG
          </Chip>
        </button>
      )}
    </>
  );
}
