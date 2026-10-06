/**
 * REFERENCE TRAY — the ORDERED reference tray of Reference mode.
 *
 * XEM TRƯỚC THẬT (28/08, phản hồi Đại ca điểm 2): mỗi thẻ mở đầu bằng MỘT Ô ẢNH — ảnh thì hiện
 * ảnh, video thì hiện khung đầu + thời lượng, âm thanh thì icon + thời lượng. Ở khay này ô ảnh
 * không phải trang trí: thứ tự là ngữ nghĩa, nên người dùng phải nhận ra «Picture 2» là tấm nào
 * bằng MẮT trước khi bấm mũi tên sắp lại. Vòng đời objectURL (và cái bẫy rò blob đã có tiền lệ
 * trong repo) nằm trọn trong `MediaThumb` — thẻ ở đây chỉ đưa `path`.
 *
 * THỨ TỰ LÀ NGỮ NGHĨA: engine hiểu «Picture 1», «Picture 2»… theo vị trí trong danh sách, và
 * prompt gọi được đích danh từng tấm — nên mỗi thẻ đeo huy hiệu «Picture n» theo CHỈ SỐ HIỆN
 * TẠI (đổi chỗ là số đổi theo), và chữ «Picture n» GIỮ NGUYÊN TIẾNG ANH ở cả hai ngôn ngữ vì nó
 * là TOKEN của engine, không phải câu tiếng người (xem chú ở i18n.ts).
 *
 * SẮP XẾP bằng nút lên/xuống chứ không kéo-thả: hai IconButton là đường chắc chắn — bàn phím
 * dùng được, không dính bẫy portal/drag §BAY, không thêm thư viện; kéo-thả để dành khi có nhu
 * cầu thật. `moveReference` của store tự kẹp biên.
 *
 * LOẠI TRỪ TRÊN UI: component tự `return null` ngoài tab Reference — gương của
 * `FrameInputs` (gác chiều i2v). Thêm tham chiếu qua action store là hai anchor tự về null.
 *
 * CHỌN FILE qua `pickOnePath` (khuôn dialog sẵn có — xem doc FrameInputs). Bốn loại tham chiếu
 * V1 (image/video/audio/videoAudio) là bốn nút thêm; loại nào môi trường hiện tại không chọn
 * được (trình duyệt dev không import nổi video/audio) thì nút MỜ kèm lý do trong title — đúng
 * hợp đồng `canPickOnePath` («người gọi dùng hàm này để quyết định BẬT/TẮT nút»).
 */
import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, FileAudio, FileVideo, Film, ImagePlus, X } from 'lucide-react';
import { Button, Chip, IconButton, SectionLabel } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { canPickOnePath, pickOnePath } from '../../lib/pick';
import { MAX_REFERENCES } from '../core/presets';
import type { MiniMaxReferenceKind } from '../core/types';
import { useStore } from '../store/useStore';
import { MediaThumb } from './MediaThumb';

/**
 * Đuôi file theo loại tham chiếu. Ảnh khớp họ `lib/pick.ts`; video/audio là các đuôi container
 * phổ biến phía người dùng — hộp thoại chỉ LỌC cho dễ tìm, còn engine mở được gì là chuyện
 * bridge trả lời (validation nội dung không nằm ở tên đuôi).
 */
const KIND_EXTS: Record<MiniMaxReferenceKind, string[]> = {
  image: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tif', 'tiff'],
  video: ['mp4', 'mov', 'm4v', 'webm', 'mkv'],
  audio: ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg'],
  // Video+Audio = một file video CÓ tiếng — cùng bộ đuôi với video, khác Ý ĐỊNH dùng.
  videoAudio: ['mp4', 'mov', 'm4v', 'webm', 'mkv'],
};

/** Tên file cuối đường dẫn — chỉ hiện; đường dẫn đầy đủ nằm trong title của thẻ. */
function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function ReferenceTray() {
  const t = useT();
  // Luật selector §I-bis-3: một trường một selector. `references` là MẢNG SỐNG TRONG STORE
  // (tham chiếu ổn định giữa hai lần render không đổi) — hợp lệ, không phải mảng dựng mới.
  const modeTab = useStore((s) => s.modeTab);
  const references = useStore((s) => s.references);
  const addReference = useStore((s) => s.addReference);
  const removeReference = useStore((s) => s.removeReference);
  const moveReference = useStore((s) => s.moveReference);

  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // GÁC LOẠI TRỪ: ngoài tab Reference thì khay không tồn tại trên cây — xem doc đầu file.
  if (modeTab !== 'reference') return null;

  const add = async (kind: MiniMaxReferenceKind, filterName: string) => {
    if (picking) return;
    setPicking(true);
    setError(null);
    try {
      const path = await pickOnePath(filterName, KIND_EXTS[kind]);
      // null = người dùng huỷ hộp thoại — im lặng, đổi ý không phải lỗi.
      if (path !== null) addReference(kind, baseName(path), path);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPicking(false);
    }
  };

  /** Nhãn + icon của từng loại — nhãn loại là chữ NGƯỜI đọc nên đi qua t(). */
  const KINDS: Array<{ kind: MiniMaxReferenceKind; label: string; filterName: string; icon: ReactNode }> = [
    { kind: 'image', label: t('Image'), filterName: 'Image', icon: <ImagePlus /> },
    { kind: 'video', label: t('Video'), filterName: 'Video', icon: <FileVideo /> },
    { kind: 'audio', label: t('Audio'), filterName: 'Audio', icon: <FileAudio /> },
    { kind: 'videoAudio', label: t('Video + Audio'), filterName: 'Video', icon: <Film /> },
  ];

  const kindChipLabel: Record<MiniMaxReferenceKind, string> = {
    image: t('IMAGE'),
    video: t('VIDEO'),
    audio: t('AUDIO'),
    videoAudio: t('VIDEO+AUDIO'),
  };

  /* TRẦN 12 CỦA ENGINE, ĐỌC TỪ ĐÚNG MỘT VẬT (`core/presets.ts`, chép từ `h3.c:582`).
     LỖI SỬA 12/09: trần này sống ở validation và ở câu báo lỗi dưới nút Tạo, nhưng KHÔNG có
     mặt ở chính cái khay — bốn nút «Thêm» sáng suốt tới tấm thứ 15, khay nhận đủ 15 thẻ, và
     người dùng chỉ biết mình đã quá tay khi mắt trôi xuống chân cột. `>=` chứ không `>`: trần
     là 12 nên nút tắt KHI đã đủ 12, không đợi tràn. */
  const dayKhay = references.length >= MAX_REFERENCES;

  return (
    <div className="flex flex-col gap-2">
      {/* Bộ đếm đi vào ô `actions` CÓ SẴN của SectionLabel (khuôn «nhãn trái + số phải» đã tồn
          tại), không lấp tay vào một `<div justify-between>` một-con — dựng hình dạng thứ hai
          cho cùng một việc là đúng thứ luật «có mấy vật cùng mang sự thật này» cấm.
          `amber` chứ KHÔNG `red` khi đầy: red/green là cặp mang nghĩa «hỏng»/«lành» và red tự
          vẽ một chấm trạng thái (xem `Chip.tsx`) — một khay đủ 12 là một request HỢP LỆ, engine
          nhận đúng 12, nên tô đỏ là màn hình nói dối theo chiều ngược lại. «Đầy», không «hỏng».
          `square` + `tabular-nums` là chữ ký badge đếm của kho: 9→10 không làm hàng nhích.
          Khay rỗng vẫn hiện «0/12», không ẩn — ẩn rồi hiện là hàng tiêu đề nhảy chỗ. */}
      <SectionLabel
        className="min-w-0 truncate"
        actions={
          <Chip shape="square" tone={dayKhay ? 'amber' : 'neutral'} className="tabular-nums">
            {`${references.length}/${MAX_REFERENCES}`}
          </Chip>
        }
      >
        {t('References')}
      </SectionLabel>

      {/* Hàng nút thêm — wrap được vì cột hẹp; nút không chọn được ở môi trường này thì MỜ kèm
          lý do, không ẨN (§I-10: nút mờ chứ không biến mất). */}
      <div className="flex flex-wrap items-center gap-2">
        {KINDS.map(({ kind, label, filterName, icon }) => {
          const pickable = canPickOnePath(KIND_EXTS[kind]);
          return (
            <Button
              key={kind}
              size="sm"
              variant="secondary"
              icon={icon}
              disabled={picking || !pickable || dayKhay}
              /* Thứ tự ưu tiên của lời giải thích: «máy này không chọn được loại file ấy» là
                 cản NẶNG hơn «đã đủ 12» — nói cái gỡ được sau cùng.
                 Câu trần dùng lại NGUYÊN khoá của `CreateAction` (i18n.ts:4628), không đẻ chuỗi
                 mới và không chôn số 12 vào câu chữ: khay và chân cột nói CÙNG MỘT CÂU, người
                 dùng nhận ra là cùng một luật chứ không phải hai luật. */
              title={
                !pickable
                  ? t('Only the desktop app can pick this file type')
                  : dayKhay
                    ? t('The engine takes at most {max} references — remove some.', { max: MAX_REFERENCES })
                    : undefined
              }
              onClick={() => void add(kind, filterName)}
            >
              {label}
            </Button>
          );
        })}
      </div>

      {error !== null ? <div className="text-caption text-danger">{error}</div> : null}

      {references.length === 0 ? (
        <div className="rounded-control bg-sunken p-3 text-caption text-ink-soft">
          {t('No references yet. Order matters — the prompt can call out Picture 1, Picture 2…')}
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          {references.map((ref, i) => (
            <div
              key={ref.id}
              title={ref.path || undefined}
              className="flex min-w-0 items-center gap-2 rounded-control bg-sunken p-2"
            >
              {/* Ô XEM TRƯỚC (28/08, điểm 2): thấy TẤM ẢNH chứ không phải đọc tên file — nhất là
                  ở khay này, nơi thứ tự là ngữ nghĩa và người dùng phải nhận ra «Picture 2» là
                  tấm nào chỉ bằng mắt. Vòng đời objectURL nằm trong `MediaThumb`. */}
              <MediaThumb kind={ref.kind} path={ref.path || null} name={ref.displayName} className="size-11" />
              {/* Hai huy hiệu + tên xếp DỌC: cột Create rộng 360px, một hàng ngang gồm ô ảnh +
                  hai chip + tên + ba nút thì tên file bị bóp còn vài ký tự. */}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex min-w-0 items-center gap-1">
                  {/* «Picture n» là token thứ tự cho engine — xanh brand để mắt bám vào số. */}
                  <Chip tone="blue" shape="square">{t('Picture {n}', { n: i + 1 })}</Chip>
                  <Chip>{kindChipLabel[ref.kind]}</Chip>
                </div>
                {/* Tên file là dữ liệu người dùng — không qua t(), mono vì đọc theo ký tự. */}
                <span className="min-w-0 truncate text-mono text-ink">{ref.displayName}</span>
              </div>
              <IconButton
                size="sm"
                variant="ghost"
                aria-label={t('Move up')}
                title={t('Move up')}
                disabled={i === 0}
                onClick={() => moveReference(ref.id, i - 1)}
              >
                <ArrowUp />
              </IconButton>
              <IconButton
                size="sm"
                variant="ghost"
                aria-label={t('Move down')}
                title={t('Move down')}
                disabled={i === references.length - 1}
                onClick={() => moveReference(ref.id, i + 1)}
              >
                <ArrowDown />
              </IconButton>
              <IconButton
                size="sm"
                variant="ghost"
                aria-label={t('Remove {name}', { name: ref.displayName })}
                title={t('Remove {name}', { name: ref.displayName })}
                onClick={() => removeReference(ref.id)}
              >
                <X />
              </IconButton>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
