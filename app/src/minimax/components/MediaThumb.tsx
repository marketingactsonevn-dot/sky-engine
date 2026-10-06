/**
 * Ô XEM TRƯỚC MỘT FILE ĐÃ CHỌN — dùng chung cho khung neo F2V, khay Reference và nguồn Upscale
 * (28/08, phản hồi Đại ca điểm 2: «sau khi chọn file phải hiện thumbnail THẬT»).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT THÀNH PHẦN CHO BA CHỖ, VÌ BA CHỖ CÙNG MỘT BÀI TOÁN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cả ba đều có: một đường dẫn đĩa · một URL phải giải bất đồng bộ · một URL phải THU HỒI khi
 * người dùng đổi file hoặc rời màn. Viết ba lần là ba cơ hội quên đúng cái dòng revoke đó — và
 * tiền lệ rò blob đã có thật trong repo này (khối «Ô ẢNH THAM CHIẾU» của AiPanel.tsx).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÒNG ĐỜI objectURL — BA CA, KHÔNG ĐƯỢC THIẾU CA NÀO
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   1. đổi file   → cleanup của effect chạy TRƯỚC lần giải mới ⇒ URL cũ chết đúng lúc.
 *   2. gỡ thẻ     → cùng cleanup ấy ⇒ không còn URL nào sống sau khi component biến mất.
 *   3. VỀ MUỘN    → promise trả lời SAU khi thẻ đã gỡ: `song` đã false, nên URL vừa sinh bị thu
 *                   hồi NGAY trong nhánh đó. Thiếu ca này là một rò rỉ không bao giờ thấy được
 *                   bằng mắt — nó chỉ xảy ra khi người dùng bấm nhanh hơn cái đĩa.
 * Cả ba nằm trong MỘT effect, khoá theo `path` — không có `useRef` đối chiếu, không có sổ URL
 * riêng để lệch với state.
 *
 * KHÔNG «ẢNH HỎNG» LÀM MẶT CHÍNH: giải thất bại (engine chưa dậy, file lạ) thì thẻ rơi về icon
 * + tên file. Một ô ảnh vỡ là thứ người dùng đọc thành «app hỏng», trong khi sự thật chỉ là
 * «chưa xem trước được» — file vẫn đã chọn xong và vẫn dùng được.
 */
import React from 'react';
import { FileAudio, FileVideo, Film, ImageIcon } from 'lucide-react';
import { useT } from '../../lib/i18n';
import type { MiniMaxReferenceKind } from '../core/types';
import { resolveMediaPreview } from '../services/previewService';

/** Giây → «1:07». Thời lượng media là chữ máy đếm, luôn hai chữ số phần giây. */
function thoiLuong(sec: number): string {
  const tong = Math.max(0, Math.round(sec));
  const phut = Math.floor(tong / 60);
  return `${phut}:${String(tong % 60).padStart(2, '0')}`;
}

const ICONS: Record<MiniMaxReferenceKind, React.ReactNode> = {
  image: <ImageIcon aria-hidden className="size-4 text-ink-soft" />,
  video: <FileVideo aria-hidden className="size-4 text-ink-soft" />,
  audio: <FileAudio aria-hidden className="size-4 text-ink-soft" />,
  videoAudio: <Film aria-hidden className="size-4 text-ink-soft" />,
};

export interface MediaThumbProps {
  kind: MiniMaxReferenceKind;
  /** `null` = chưa chọn file — thẻ vẽ ô rỗng có icon, KHÔNG biến mất (khung không được nhảy). */
  path: string | null;
  /** Tên hiển thị — vào `alt`/`title`. Là dữ liệu người dùng, không qua t(). */
  name?: string;
  /** Kích thước ô, do chỗ gọi quyết (`size-12` cho hàng khay, `h-14 w-20` cho ô khung neo). */
  className?: string;
}

export function MediaThumb({ kind, path, name, className = 'h-14 w-20' }: MediaThumbProps) {
  const t = useT();
  const [url, setUrl] = React.useState<string | null>(null);
  const [giay, setGiay] = React.useState<number | null>(null);

  React.useEffect(() => {
    setUrl(null);
    setGiay(null);
    if (path === null) return;

    let song = true;
    /** URL cần thu hồi của LƯỢT NÀY — chỉ gán khi lượt còn sống (xem ba ca ở đầu file). */
    let phaiThuHoi: string | null = null;

    void resolveMediaPreview(kind, path)
      .then((preview) => {
        if (preview === null) return;
        if (!song) {
          // Ca 3: thẻ đã gỡ trong lúc chờ — URL vừa sinh không ai vẽ, thu hồi ngay tại đây.
          if (preview.revoke) URL.revokeObjectURL(preview.url);
          return;
        }
        if (preview.revoke) phaiThuHoi = preview.url;
        setUrl(preview.url);
      })
      .catch(() => {
        // Giải không được là chuyện bình thường (engine chưa dậy, đuôi lạ) — rơi về icon.
      });

    return () => {
      song = false;
      if (phaiThuHoi !== null) URL.revokeObjectURL(phaiThuHoi);
    };
  }, [kind, path]);

  const khung = `relative flex shrink-0 items-center justify-center overflow-hidden rounded-control bg-canvas ${className}`;
  const nhan = name ?? undefined;

  /* Ảnh: `<img>` thật. `object-cover` vì ô là một khuôn xem trước, không phải chỗ ngắm ảnh — và
     tấm ảnh gốc vẫn nguyên vẹn ở chỗ engine đọc nó. */
  if (url !== null && kind === 'image') {
    return (
      <div className={khung} title={nhan}>
        <img src={url} alt={nhan ?? t('Chosen file')} className="size-full object-cover" />
      </div>
    );
  }

  /* Video (và video+tiếng): `<video preload="metadata">` TỰ vẽ khung đầu và tự nói thời lượng —
     không cần canvas, không cần thư viện. `muted` + không `controls`: đây là một ô xem trước,
     không phải một trình phát; một ô 80px có thanh điều khiển là một control giả. */
  if (url !== null && (kind === 'video' || kind === 'videoAudio')) {
    return (
      <div className={khung} title={nhan}>
        <video
          src={url}
          muted
          playsInline
          preload="metadata"
          aria-label={nhan ?? t('Chosen file')}
          className="size-full object-cover"
          onLoadedMetadata={(e) => setGiay(e.currentTarget.duration)}
        />
        {giay !== null && Number.isFinite(giay) ? (
          <span className="absolute right-0.5 bottom-0.5 rounded-chip bg-canvas/85 px-1 text-label-xs tabular-nums text-ink-soft">
            {thoiLuong(giay)}
          </span>
        ) : null}
      </div>
    );
  }

  /* Âm thanh — và mọi ca chưa giải được URL: icon + (nếu đo được rẻ) thời lượng. Thẻ `<audio>`
     ở đây KHÔNG phát gì, nó chỉ nạp metadata để nói ra file dài bao nhiêu. */
  return (
    <div className={khung} title={nhan}>
      {ICONS[kind]}
      {url !== null && kind === 'audio' ? (
        <audio
          src={url}
          preload="metadata"
          className="hidden"
          onLoadedMetadata={(e) => setGiay(e.currentTarget.duration)}
        />
      ) : null}
      {giay !== null && Number.isFinite(giay) ? (
        <span className="absolute right-0.5 bottom-0.5 rounded-chip bg-canvas/85 px-1 text-label-xs tabular-nums text-ink-soft">
          {thoiLuong(giay)}
        </span>
      ) : null}
    </div>
  );
}
