/**
 * SÂN KHẤU CỦA TAB PHÓNG TO (mũi UPSCALE 28/08) — anh em song sinh của `PreviewPanel`, không
 * phải một nhánh `if` bên trong nó.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO MỘT FILE RIÊNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `PreviewPanel` vẽ SÁU trạng thái của một lượt SINH video, và mọi con số nó cầm đều đến từ
 * lượt sinh: `aspect` đang chọn quyết tỉ lệ khung, `genPhase` quyết chip tiêu đề, `genPercent`
 * quyết thanh. Ở tab Phóng to KHÔNG có tỉ lệ nào được chọn (tỉ lệ là của FILE NGUỒN) và không
 * có phase nào cả. Nhồi thêm một tập trạng thái thứ hai vào file đó là hai máy trạng thái sống
 * chung một hàm render — chỗ mà một cú sửa nhánh này lặng lẽ làm sai nhánh kia.
 *
 * KHUÔN HÌNH GIỮ NGUYÊN LUẬT CỦA §I-bis-15: khung xem là `absolute inset-0 m-auto` +
 * `max-h-full max-w-full` + `aspect-ratio` — KHÔNG PHẢI `w-full` + `max-h-full`, cặp đó đo được
 * trên trình duyệt thật là vỡ tỉ lệ im lặng. Tỉ lệ ở đây lấy từ khổ ĐO ĐƯỢC của video nguồn
 * (hoặc khổ ra khi đã xong); chưa đo được thì rơi về 16:9 và KHÔNG khoe con số nào.
 *
 * ⚠ Mọi phép hình dạng ở gate ghim BẤT BIẾN CLASS, KHÔNG đo pixel — jsdom không chạy layout.
 */
import React from 'react';
import { AlertTriangle, FolderOpen, Maximize2, Play, RotateCcw, SquareStop } from 'lucide-react';
import { Button, Card, Chip, ProgressBar } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { isTauri, toFileSrc } from '../host';
import { openOutput } from '../services/generateService';
import { cancelUpscale } from '../services/upscaleService';
import { useStore } from '../store/useStore';

/** Mã lỗi thô của nhánh phóng to → một câu tiếng người. Mã lạ rơi về câu chung, mã thô ở tooltip. */
function errorLabel(t: (s: string) => string, code: string | null): string {
  if (code === 'BUSY') return t('Something else is already running — wait for it to finish.');
  if (code === 'SOURCE_NOT_FOUND') return t('The source video is no longer on disk.');
  if (code === 'PROBE_FAILED') return t('Could not read this video — pick another file.');
  if (code === 'SCALE_OUT_OF_RANGE') return t('This scale is too large for the source video.');
  if (code === 'OUTPUT_WRITE_FAILED') return t('The output folder could not be written to — check it in Settings.');
  return t('The video could not be enlarged. Nothing was saved.');
}

export function UpscaleStage() {
  const t = useT();
  const upStatus = useStore((s) => s.upStatus);
  const upPercent = useStore((s) => s.upPercent);
  const upSpeed = useStore((s) => s.upSpeed);
  const upOutputPath = useStore((s) => s.upOutputPath);
  const upOutputWidth = useStore((s) => s.upOutputWidth);
  const upOutputHeight = useStore((s) => s.upOutputHeight);
  const upError = useStore((s) => s.upError);
  const srcW = useStore((s) => s.upscaleSourceWidth);
  const srcH = useStore((s) => s.upscaleSourceHeight);
  const resetUpscale = useStore((s) => s.resetUpscale);
  const phongToKhac = useStore((s) => s.phongToKhac);

  const busy = upStatus === 'running' || upStatus === 'cancelling';
  const desktop = isTauri();

  /* Tỉ lệ khung: khổ RA khi đã biết, khổ NGUỒN khi chưa chạy, 16:9 khi chưa đo được gì. Phóng
     to không đổi tỉ lệ nên hai cái đầu luôn bằng nhau — dùng khổ ra trước cho ca «xong rồi mà
     người dùng đã bỏ file nguồn khỏi panel». */
  const khung =
    upOutputWidth !== null && upOutputHeight !== null
      ? { width: upOutputWidth, height: upOutputHeight }
      : srcW !== null && srcH !== null
        ? { width: srcW, height: srcH }
        : { width: 16, height: 9 };

  const [videoSrc, setVideoSrc] = React.useState<string | null>(null);
  React.useEffect(() => {
    let song = true;
    if (desktop && upStatus === 'completed' && upOutputPath !== null) {
      void toFileSrc(upOutputPath).then((url) => {
        if (song) setVideoSrc(url);
      });
    } else {
      setVideoSrc(null);
    }
    return () => {
      song = false;
    };
  }, [desktop, upStatus, upOutputPath]);

  return (
    <Card
      padding="md"
      className="flex min-h-0 flex-1 flex-col"
      title={t('Enlarge')}
      /* Chip LUÔN có mặt để hàng tiêu đề không đổi chiều cao — cùng luật với PreviewPanel. */
      actions={
        busy ? (
          <Chip shape="square" tone="blue">{t('Enlarging…')}</Chip>
        ) : upOutputWidth !== null && upOutputHeight !== null ? (
          <Chip shape="square" tone="neutral" title={t('The real pixel size this run produces')}>
            {`${upOutputWidth}×${upOutputHeight}`}
          </Chip>
        ) : (
          <Chip shape="square" tone="neutral">{t('Not AI')}</Chip>
        )
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div
            data-minimax-upscale-frame={`${khung.width}x${khung.height}`}
            style={{ aspectRatio: `${khung.width} / ${khung.height}` }}
            className="absolute inset-0 m-auto flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-control bg-sunken p-5"
          >
            {upStatus === 'idle' && (
              <div className="flex flex-col items-center gap-3">
                <Maximize2 className="size-8 text-ink-soft" aria-hidden />
                <div className="text-title">{t('Nothing enlarged yet')}</div>
                <div className="max-w-md text-center text-caption text-ink-soft">
                  {t('Pick a video on the right, choose 2× or 4×, then press Enlarge — the result plays here.')}
                </div>
              </div>
            )}

            {busy && (
              <>
                <div className="text-title">{t('Enlarging…')}</div>
                <div className="absolute inset-x-5 bottom-5 flex flex-col gap-1">
                  {/* PHẦN TRĂM `null` = KHÔNG đo được thời lượng nguồn → thanh KHÔNG XÁC ĐỊNH.
                      Vẽ nó thành 0% là một thanh đứng im suốt lượt, tức trông y hệt app treo
                      (§I-bis mục 11 của `docs/BAY-FAST-CUT.md`). ProgressBar không có nấc indeterminate nên ca này
                      nói bằng CHỮ thay vì bằng một con số bịa. */}
                  {upPercent === null ? (
                    <div className="text-mono text-ink-soft">{t('Working — length of the source is unknown')}</div>
                  ) : (
                    <>
                      <ProgressBar value={upPercent} aria-label={t('Enlarging progress')} />
                      <div className="text-mono text-ink-soft">
                        {upSpeed !== null ? `${upPercent}% · ${upSpeed}` : `${upPercent}%`}
                      </div>
                    </>
                  )}
                </div>
              </>
            )}

            {upStatus === 'completed' &&
              (videoSrc !== null ? (
                <video
                  src={videoSrc}
                  controls
                  className="absolute inset-0 size-full bg-sunken object-contain"
                  title={upOutputPath ?? undefined}
                />
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <Play className="size-8 text-ink-soft" aria-hidden />
                  <div className="text-title">{t('Video ready')}</div>
                </div>
              ))}

            {upStatus === 'error' && (
              <div className="flex flex-col items-center gap-3">
                <AlertTriangle className="size-8 text-danger" aria-hidden />
                <div className="max-w-md text-center text-body" title={upError ?? undefined}>
                  {errorLabel(t, upError)}
                </div>
              </div>
            )}

            {upStatus === 'cancelled' && (
              <div className="flex flex-col items-center gap-3">
                <SquareStop className="size-8 text-ink-soft" aria-hidden />
                <div className="text-title">{t('Cancelled')}</div>
                <div className="max-w-md text-center text-caption text-ink-soft">
                  {t('This run was stopped and its half-made output removed. Nothing was saved.')}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Hàng hành động cao CỐ ĐỊNH ở mọi trạng thái — nửa còn lại của «khung không nhảy». */}
        <div className="flex h-control-lg shrink-0 items-center justify-center gap-2">
          {upStatus === 'idle' && (
            <span className="max-w-full truncate text-caption text-ink-soft">
              {t('Enlarging keeps the length and the sound; only the picture gets bigger.')}
            </span>
          )}

          {busy &&
            (upStatus === 'cancelling' ? (
              <>
                <Button variant="secondary" size="md" disabled icon={<SquareStop />}>
                  {t('CANCELLING…')}
                </Button>
                <span className="truncate text-caption text-ink-soft">
                  {t('Waiting for the engine to stop — the half-made output will be removed.')}
                </span>
              </>
            ) : (
              <Button
                variant="secondary"
                size="md"
                icon={<SquareStop />}
                title={t('Stop this run — the half-made output is deleted, nothing is kept')}
                onClick={() => void cancelUpscale()}
              >
                {t('Cancel')}
              </Button>
            ))}

          {upStatus === 'completed' && (
            <>
              {upOutputPath !== null && (
                <span className="min-w-0 flex-1 truncate text-mono text-ink-soft" title={upOutputPath}>
                  {upOutputPath}
                </span>
              )}
              <Button
                variant="secondary"
                size="sm"
                icon={<Play />}
                disabled={!desktop}
                title={desktop ? t('Reveals the finished video in Finder.') : t('Available in the desktop app.')}
                onClick={() => void openOutput(upOutputPath ?? undefined)}
              >
                {t('Open file')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<FolderOpen />}
                disabled={!desktop}
                title={desktop ? t('Opens the MiniMax output folder in Finder.') : t('Available in the desktop app.')}
                onClick={() => void openOutput()}
              >
                {t('Open folder')}
              </Button>
              {/* `secondary` chứ không `primary` — LẦN THỨ HAI của cùng một lỗi (sửa 12/09).
                  Bên sân khấu SINH, «New video» đã hạ xuống `secondary` ngày 11/09 vì ở trạng
                  thái đã xong có BA nút cùng mang vai chính trên một mặt màn; tab Phóng to đúng
                  ca ấy mà không được chép sang — bằng chứng sống rằng một khối chú thích không
                  chặn được người thứ ba. Nay có phép đếm canh (`verify-layout`, nhóm 11).
                  NÓI ĐÚNG KẾT QUẢ, KHÔNG HỨA QUÁ: sau khi hạ, trên màn còn HAI khối brand —
                  nút «Phóng to» ở chân ghim và EXPORT trên header — đúng bằng nhánh sinh đã sửa;
                  EXPORT được miễn trừ có chủ đích vì nó là khuôn chung của cả bốn workspace và
                  sống NGOÀI cây `MiniMaxWorkspace`. Việc làm được ở đây là xoá chênh lệch 3→2.
                  VÌ SAO nút chân ghim giữ vai chính (lý lẽ thật, đừng chép lý lẽ của nhánh sinh
                  sang): nó là hành động của cột Create và gate .app `chay-do-mmbocuc.mjs:145`
                  ghim nó phải sáng. Bấm «Tạo video» lần nữa cho ra một video KHÁC (có seed);
                  bấm «Phóng to» lần nữa trên cùng nguồn + cùng hệ số thì chạy lại y hệt một
                  lượt ffmpeg — đó là một món nợ riêng, đã ghi, không sửa trong mũi này. */}
              <Button
                variant="secondary"
                size="sm"
                icon={<RotateCcw />}
                onClick={phongToKhac}
                title={t('Clear the stage and set up the next one')}
              >
                {t('Enlarge another')}
              </Button>
            </>
          )}

          {(upStatus === 'error' || upStatus === 'cancelled') && (
            <Button variant="secondary" size="sm" icon={<RotateCcw />} onClick={resetUpscale}>
              {upStatus === 'error' ? t('Try again') : t('Start over')}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
