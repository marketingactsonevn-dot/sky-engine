/**
 * LÀM SẠCH GIỌNG TRÊN KHỐI AUDIO — mục menu (chuột phải / `•••`) + dấu trạng thái (C10 · HM-AI-08).
 *
 * Vị trí: làm sạch giọng là việc trên MỘT dải tiếng ⇒ nằm ở menu chuột phải / `•••` của chính dải ấy, không thành
 * nút trên thanh công cụ. Tách thành file riêng thay vì viết thẳng vào `Timeline.tsx` (~4 800 dòng) — ở đó chỉ
 * còn ba điểm móc một dòng.
 *
 * LUẬT «KHÔNG NÚT GIẢ»: bản web không có ffmpeg, dải không có đường file trên đĩa thì không có gì để làm sạch ⇒
 * mục menu KHÔNG hiện (không hiện rồi bấm vào mới báo lỗi).
 *
 * Ba cú bấm, cả ba là MỘT bước undo qua `updateMusicTrack` — không cú nào chờ ffmpeg:
 *   · «Làm sạch giọng»    ⇒ ghi ý định `giongSach: { phienBan }`; `useLamSachGiongTuDong` làm file nền.
 *   · «Dừng làm sạch»     ⇒ gỡ ý định; phép soi thấy lượt đang chạy không còn ai cần ⇒ giết ffmpeg.
 *   · «Dùng lại giọng gốc» ⇒ gỡ ý định; file sạch vẫn nằm trong sổ phiên nên ⌘Z lấy lại tức thì.
 */
import React from 'react';
import { RotateCcw, Sparkles, Square } from 'lucide-react';

import { useT } from '../../../lib/i18n';
import { duongGiongSach, PHIEN_BAN_LAM_SACH } from '../../core/giongSach';
import { isTauri } from '../../engine/native';
import { thuLaiLamSach, useLamSachGiong } from '../../store/lamSachGiong';
import { useStore } from '../../store/useStore';
import type { MusicTrack } from '../../types';
import { cn } from '../ui/cn';
import { ContextMenuItem } from '../../../components/ui/ContextMenu';
import { DauNho } from './DauTrangThai';

type T = ReturnType<typeof useT>;

/** Có làm sạch được dải này không — desktop + có đường file thật. */
function lamSachDuoc(music: Pick<MusicTrack, 'sourcePath'>): boolean {
  return isTauri() && !!music.sourcePath && !music.sourcePath.startsWith('web:');
}

/** Mục menu của khối audio. `dong` đóng menu sau cú bấm. */
export function MucMenuGiongSach({ music, dong }: { music: MusicTrack; dong: () => void }): React.ReactElement | null {
  const t = useT();
  const updateMusicTrack = useStore((s) => s.updateMusicTrack);
  const muc = useLamSachGiong((s) => s.muc[music.id]);
  if (!music.giongSach && !lamSachDuoc(music)) return null;

  if (music.giongSach) {
    const dang = muc?.pha === 'dang';
    return (
      <ContextMenuItem
        data-giong-sach-menu={dang ? 'dung' : 'bo'}
        onSelect={() => {
          updateMusicTrack(music.id, { giongSach: undefined });
          dong();
        }}
        title={t('The cleaned file is kept for this session, so Undo brings it back at once.')}
      >
        {dang ? <Square className="size-3.5 text-brand" /> : <RotateCcw className="size-3.5 text-brand" />}
        {dang ? t('Stop cleaning up the voice') : t('Use the original voice again')}
      </ContextMenuItem>
    );
  }
  return (
    <ContextMenuItem
      data-giong-sach-menu="lam"
      onSelect={() => {
        updateMusicTrack(music.id, { giongSach: { phienBan: PHIEN_BAN_LAM_SACH } });
        dong();
      }}
      title={t(
        'Makes a new cleaned WAV for this track: clicks, pops, hum and room noise out, softer "s", clearer words, even level. The original sound is not changed.',
      )}
    >
      <Sparkles className="size-3.5 text-brand" />
      {t('Clean up voice (new WAV)')}
    </ContextMenuItem>
  );
}

/**
 * Dấu trạng thái trên hàng thông tin (khe `giua` của `HangDauAudio`). Chỉ tồn tại khi dải có ý định:
 * đang làm (bấm = dừng), hỏng (bấm = làm lại), xong (một glyph ✦ tĩnh — dải này đang phát file sạch).
 */
export function DauGiongSach({ music }: { music: MusicTrack }): React.ReactElement | null {
  const t = useT();
  const updateMusicTrack = useStore((s) => s.updateMusicTrack);
  const muc = useLamSachGiong((s) => s.muc[music.id]);
  if (!music.giongSach) return null;
  if (duongGiongSach(music)) {
    return (
      <DauNho
        vai="chinh"
        icon={<Sparkles />}
        data-giong-sach="xong"
        className="h-3.5 shrink-0"
        title={t('Voice cleaned up: this track plays and exports a new WAV. The original sound is unchanged.')}
      />
    );
  }
  if (!muc) return null;
  const dang = muc.pha === 'dang';
  return (
    <button
      type="button"
      data-giong-sach={dang ? 'dang' : 'loi'}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (dang) updateMusicTrack(music.id, { giongSach: undefined });
        else thuLaiLamSach(music.id);
      }}
      title={dang ? t('Stop cleaning up the voice') : t('The voice could not be cleaned up: {loi}', { loi: muc.loi ?? '' })}
      className={cn(
        'h-3.5 shrink-0 whitespace-nowrap rounded-chip px-1 text-label-xs-lc',
        dang ? 'animate-pulse bg-brand-tint text-brand' : 'bg-warn-tint text-warn-ink',
      )}
    >
      {dang ? t('Cleaning up voice...') : t('Clean up voice again')}
    </button>
  );
}

/** Một dòng cho tooltip của khối — nói dải đang phát/xuất từ đâu. `null` khi dải không có ý định. */
export function dongGiongSach(t: T, music: MusicTrack, pha: 'dang' | 'loi' | undefined): string | null {
  if (!music.giongSach) return null;
  if (duongGiongSach(music)) return t('Voice cleaned up: this track plays and exports a new WAV. The original sound is unchanged.');
  if (pha === 'dang') return t('Cleaning up the voice into a new file - until it is ready, this track plays and exports the original.');
  if (pha === 'loi') return t('The voice could not be cleaned up, so this track plays and exports the original.');
  return null;
}
