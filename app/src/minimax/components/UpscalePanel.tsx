/**
 * UPSCALE PANEL — panel nhập của tab **Phóng to**.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CÂU ĐẦU PANEL NÓI THẬT NÓ CHẠY BẰNG GÌ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Hai bộ, câu chữ đi theo BỘ ĐANG CHỌN (h3 không có cờ super-resolution nào, nên không bộ nào
 * đi qua bridge):
 *   · `lanczos` (mặc định) — `scale=…:flags=lanczos` + một nhát `unsharp` nhẹ của ffmpeg đóng
 *     kèm: nội suy những gì đã có ra khổ lớn hơn, KHÔNG dựng thêm chi tiết. Panel nói thẳng
 *     «không phải AI» — người dùng đọc chữ «Upscale» mặc định nghĩ tới AI dựng nét, và để họ
 *     nghĩ thế rồi giao một bản phóng mềm là nói dối bằng cách im lặng.
 *   · `ai` — Real-ESRGAN compact trên từng khung; panel nói trước hai cái giá của nó (nhấp nháy
 *     giữa khung, chậm hơn nhiều) và chỉ cho bấm khi Rust báo có model + engine.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỌI CON SỐ TRÊN PANEL LÀ SỐ ĐO, KHÔNG PHẢI SỐ NHÂN NHẨM
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Chọn xong một file là gọi ffprobe qua Rust (`probeUpscaleSource`). Trước khi kết quả về,
 * panel KHÔNG nói khổ ra — chú thích cũ của chính file này đã ghi đúng luật ấy («chưa đọc được
 * kích thước nguồn thì mọi con số đều là bịa»); nay có phép đo nên nó nói được, chứ luật không
 * đổi. Mức phóng vượt trần thì nút mức ĐÓ mờ kèm lý do, KHÔNG âm thầm hạ xuống mức nhỏ hơn.
 *
 * VÌ SAO KHÔNG DÙNG LẠI `firstFramePath`: khung neo của F2V và video nguồn của Upscale là hai
 * thứ khác nghĩa nhau; dùng chung một trường thì đổi tab một cái là mang lậu dữ liệu của nhau.
 *
 * LOẠI TRỪ TRÊN UI: tự `return null` ngoài tab Upscale — gương của `FrameInputs`/`ReferenceTray`.
 */
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button, Callout, Field, IconButton, SegmentedControl } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { pickOnePath } from '../../lib/pick';
import { tenFileCuaPath } from '../core/history';
import { useModelRegistry } from '../../lib/modelRegistry';
import {
  isFactorAvailable,
  lyDoKhongAi,
  MAX_SIDE_PX,
  UPSCALE_AI_MODEL_FILE,
  UPSCALE_FACTORS,
  upscaleTargetSize,
  type LyDoKhongAi,
} from '../core/upscale';
import type { MiniMaxUpscaleEngine, MiniMaxUpscaleFactor } from '../core/types';
import { isTauri } from '../host';
import { loadUpscaleAiStatus, probeUpscaleSource } from '../services/upscaleService';
import { useStore } from '../store/useStore';
import { MediaThumb } from './MediaThumb';

/** Đuôi container video phổ biến — cùng bộ với nút «Video» của khay tham chiếu. */
const VIDEO_EXTS = ['mp4', 'mov', 'm4v', 'webm', 'mkv'];

export function UpscalePanel() {
  const t = useT();
  // Luật selector §I-bis-3: một trường một selector, trả nguyên thuỷ.
  const modeTab = useStore((s) => s.modeTab);
  const sourcePath = useStore((s) => s.upscaleSourcePath);
  const factor = useStore((s) => s.upscaleFactor);
  const srcW = useStore((s) => s.upscaleSourceWidth);
  const srcH = useStore((s) => s.upscaleSourceHeight);
  const probeError = useStore((s) => s.upscaleProbeError);
  const upStatus = useStore((s) => s.upStatus);
  const library = useStore((s) => s.library);
  const missingOutputIds = useStore((s) => s.missingOutputIds);
  const setSource = useStore((s) => s.setUpscaleSource);
  const setFactor = useStore((s) => s.setUpscaleFactor);
  const engine = useStore((s) => s.upscaleEngine);
  const setEngine = useStore((s) => s.setUpscaleEngine);
  const aiCoModel = useStore((s) => s.upscaleAiCoModel);
  const aiCoEngine = useStore((s) => s.upscaleAiCoEngine);
  /* Một lượt tải/xoá model vừa KẾT THÚC ở Config Hub (nhịp của sổ tải toàn app) ⇒ hỏi lại đĩa: Boss
     tải xong model compact thì lựa chọn «AI» sáng lên mà không phải đổi tab. */
  const nhipModel = useModelRegistry((s) => s.nhipKetThuc);
  useEffect(() => {
    if (modeTab === 'upscale') void loadUpscaleAiStatus();
  }, [modeTab, nhipModel]);

  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* Danh sách «lấy từ Thư viện» chỉ bung khi được hỏi: cụm Create là một cột hẹp, và một danh
     sách 20 video luôn mở ở đó đẩy mức phóng lẫn nút chạy xuống dưới tầm mắt. */
  const [moKho, setMoKho] = useState(false);

  // GÁC LOẠI TRỪ: ngoài tab Upscale thì panel không tồn tại trên cây.
  if (modeTab !== 'upscale') return null;

  const dangChay = upStatus === 'running' || upStatus === 'cancelling';
  const nguon = srcW !== null && srcH !== null ? { width: srcW, height: srcH } : null;
  const khoRa = upscaleTargetSize(nguon, factor);

  /* Nguồn lấy được từ Thư viện: chỉ video CÒN TRÊN ĐĨA. Một thẻ «File not found» mời phóng to
     là mời một lượt chạy chắc chắn trượt. */
  const trongKho = library.filter((l) => !missingOutputIds.includes(l.id));

  const chon = async () => {
    if (picking || dangChay) return;
    setPicking(true);
    setError(null);
    try {
      // 'Video' là tên bộ lọc cho hộp thoại hệ thống — chuỗi kỹ thuật, không qua t().
      const path = await pickOnePath('Video', VIDEO_EXTS);
      // null = người dùng huỷ hộp thoại — im lặng, đổi ý không phải lỗi.
      if (path !== null) {
        setSource(path);
        void probeUpscaleSource(path);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPicking(false);
    }
  };

  const chonTuKho = (path: string) => {
    setMoKho(false);
    setSource(path);
    void probeUpscaleSource(path);
  };

  const lyDoAi = lyDoKhongAi(aiCoModel, aiCoEngine, isTauri());
  const cauLyDoAi = (ly: LyDoKhongAi): string => {
    switch (ly) {
      case 'desktop':
        return t('Available in the desktop app.');
      case 'checking':
        return t('Checking the AI upscaler…');
      case 'engine':
        return t('The app engine was not found — reinstall the app to use the AI upscaler.');
      case 'model':
        return t('Needs {file} (about 5 MB) — download it in Config Hub › Retouch › Real-ESRGAN.', {
          file: UPSCALE_AI_MODEL_FILE,
        });
    }
  };

  /** Câu dưới ô SCALE: nói ĐÚNG cái đang biết, không hơn. Ba trạng thái, ba câu khác nhau. */
  const goiYKho = (): string => {
    if (nguon === null) {
      return probeError !== null
        ? t('Could not read this video — pick another file.')
        : t('Pick a video to see the size it will come out at.');
    }
    if (khoRa === null) {
      return t('{f}× would exceed {max} px on one side — pick a smaller step.', { f: factor, max: MAX_SIDE_PX });
    }
    return t('{sw} × {sh} px → {dw} × {dh} px', {
      sw: nguon.width,
      sh: nguon.height,
      dw: khoRa.width,
      dh: khoRa.height,
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {/* CÂU NÓI THẬT VỀ BẢN CHẤT, đứng TRƯỚC mọi ô nhập — xem doc đầu file. Tone `info` vì đây
          không phải lỗi, đây là một giới hạn của công cụ và người dùng có quyền biết trước. */}
      {/* HM-AI-30: câu nói thật đi theo BỘ ĐANG CHỌN. Lanczos giữ nguyên câu «không phải AI» (gate
          `check:minimax:upscale` canh); AI nói trước hai cái giá của nó — nhấp nháy giữa khung và chậm. */}
      {engine === 'lanczos' ? (
        <Callout tone="info" size="sm">
          {t('This enlarges the picture with an image algorithm (Lanczos + light sharpening). It is not AI — no new detail is invented.')}
        </Callout>
      ) : (
        <Callout tone="info" size="sm">
          {t('AI upscaling (Real-ESRGAN compact) rebuilds detail frame by frame. Each frame is processed on its own, so fine texture can flicker between frames, and it is much slower than Lanczos.')}
        </Callout>
      )}

      <Field label={t('Enlarge with')} hint={lyDoAi !== null ? cauLyDoAi(lyDoAi) : undefined}>
        <SegmentedControl<string>
          fullWidth
          aria-label={t('Enlarge with')}
          value={engine}
          onChange={(v) => setEngine(v as MiniMaxUpscaleEngine)}
          options={[
            { value: 'lanczos', label: t('Lanczos — not AI'), disabled: dangChay },
            {
              value: 'ai',
              label: t('AI — Real-ESRGAN'),
              disabled: dangChay || lyDoAi !== null,
              title: lyDoAi !== null ? cauLyDoAi(lyDoAi) : undefined,
            },
          ]}
        />
      </Field>

      <Field label={t('Source video')}>
        <div className="flex items-center gap-2">
          <div
            className="flex min-w-0 flex-1 items-center gap-2 rounded-control bg-sunken p-2"
            title={sourcePath ?? undefined}
          >
            <MediaThumb
              kind="video"
              path={sourcePath}
              name={sourcePath !== null ? tenFileCuaPath(sourcePath) : undefined}
              className="h-12 w-16"
            />
            <div className="flex min-w-0 flex-1 flex-col">
              {sourcePath !== null ? (
                <span className="truncate text-mono text-ink">{tenFileCuaPath(sourcePath)}</span>
              ) : (
                <span className="truncate text-body text-ink-mute">{t('No video chosen')}</span>
              )}
              {/* Dòng phụ = SỐ ĐO của ffprobe. Chưa đo xong thì nói «đang đọc», không nói khổ. */}
              {sourcePath !== null ? (
                <span className={`truncate text-caption ${probeError !== null ? 'text-danger' : 'text-ink-soft'}`}>
                  {probeError !== null
                    ? t('Could not read this video — pick another file.')
                    : nguon === null
                      ? t('Reading the video…')
                      : `${nguon.width}×${nguon.height}`}
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-stretch gap-1">
            <Button size="sm" variant="ghost" onClick={() => void chon()} disabled={picking || dangChay}>
              {sourcePath !== null ? t('Change…') : t('Choose…')}
            </Button>
            {sourcePath !== null ? (
              <IconButton
                size="sm"
                variant="ghost"
                aria-label={t('Remove the source video')}
                title={t('Remove the source video')}
                disabled={dangChay}
                onClick={() => setSource(null)}
              >
                <X />
              </IconButton>
            ) : null}
          </div>
        </div>
        {error !== null ? <div className="mt-1 text-caption text-danger">{error}</div> : null}

        {/* ── LẤY TỪ THƯ VIỆN — đường ngắn cho ca thường gặp nhất: vừa sinh xong một video và
            muốn bản to hơn. Không có nó thì người dùng phải nhớ tên file rồi lội Finder. */}
        {trongKho.length > 0 ? (
          <div className="mt-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={dangChay}
              aria-expanded={moKho}
              onClick={() => setMoKho((v) => !v)}
            >
              {t('Pick from the library')}
            </Button>
            {moKho ? (
              <div className="mt-1 flex max-h-40 flex-col gap-1 overflow-y-auto rounded-control bg-sunken p-1">
                {trongKho.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    className="flex min-w-0 items-center justify-between gap-2 rounded-control px-2 py-1 text-left hover:bg-surface"
                    title={l.outputPath}
                    onClick={() => chonTuKho(l.outputPath)}
                  >
                    <span className="min-w-0 flex-1 truncate text-mono text-ink">{l.fileName}</span>
                    <span className="shrink-0 text-caption tabular-nums text-ink-soft">
                      {`${l.width}×${l.height}`}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Field>

      {/* MỨC PHÓNG — mức vượt trần thì MỜ KÈM LÝ DO, không âm thầm hạ xuống: «bấm 4× ra 2×» là
          nói dối. Trần là số ĐO trên chính ffmpeg đóng kèm, xem `core/upscale.ts`. */}
      <Field label={t('Scale')} hint={goiYKho()}>
        <SegmentedControl<string>
          fullWidth
          aria-label={t('Scale')}
          value={String(factor)}
          onChange={(v) => setFactor(Number(v) as MiniMaxUpscaleFactor)}
          options={UPSCALE_FACTORS.map((f) => ({
            value: String(f),
            label: `${f}×`,
            disabled: dangChay || !isFactorAvailable(nguon, f),
            title: isFactorAvailable(nguon, f)
              ? undefined
              : t('{f}× would exceed {max} px on one side — pick a smaller step.', { f, max: MAX_SIDE_PX }),
          }))}
        />
      </Field>
    </div>
  );
}
