/**
 * BẢNG HÀNG — menu quản lý các hàng của một họ (FC-2 mũi B5, 11/09).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO LÀ MỘT MENU CHỨ KHÔNG PHẢI MỘT CỘT NHÃN NHIỀU TẦNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đường «đúng sách» là chẻ cột nhãn của thước thành một hàng cho mỗi track, mỗi hàng bốn nút.
 * Nó cũng là đường phải động vào: lưới hai cột, phép ảo hoá, `timelineMinPx`, marquee (đang tra
 * `querySelector('[data-lane="clip"]')` và nhận ĐÚNG MỘT phần tử), và bộ mốc hít (`collectSnapEdges`
 * gõ cứng ba mảng). Năm thứ ấy có sáu cổng canh và hai kịch bản `.app` đi qua.
 *
 * Menu này làm ĐÚNG việc người dựng cần làm với một hàng — thêm, đặt tên, khoá, dời, xoá — mà
 * KHÔNG đụng một pixel hình học nào. Khi nào cột nhãn được chẻ thật (mũi B6) thì menu vẫn đúng:
 * nó gọi cùng năm action của store, không giữ trạng thái riêng.
 *
 * `hidden` và `muted` CÓ MẶT TỪ 11/09 TỐI — sau khi chúng được nối trọn BA CỬA: đường xuất (thư
 * viện lô + bốn cửa đọc con dấu), khung xem trước (vòng vẽ + tiếng của bed), và chữ ký lô (cái
 * tick CONFIRM rơi khi ẩn/câm một hàng). Trước đó chúng cố ý KHÔNG có nút: bày một công tắc «ẩn»
 * mà file ra vẫn có lớp ấy là đúng thứ cả kho này viết ra để tránh.
 *
 * `hidden` chỉ mọc trên hàng LỚP PHỦ, `muted` chỉ trên hàng TIẾNG — và cả hai bị chặn ở CỬA STORE
 * nữa, không chỉ ở đây (giấu một cái nút không phải là chặn).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MENU ĐI QUA PORTAL RA `body` (13/09 — Boss chụp màn: «popover để chỉnh layer nhưng bị ẩn, ko
 * show full đc»)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản 11/09 neo `absolute right-0 top-8 w-64` NGAY TRONG nút. Nút đứng ở cột nhãn lane — cột ấy
 * rộng ~165 px và CẮT phần tràn — nên một menu 256 px canh mép PHẢI vào nút thò ~90 px sang
 * TRÁI, ra khỏi cột: ô tên hàng và hai nút khoá/ẩn nằm ngoài vùng vẽ, chỉ còn ▲ ▼ 🗑 lộ ra ở mép.
 * Đúng bẫy mà ba hộp bật ra của thẻ clip đã dính 28/08 (xem `popoverPlacement.ts`), chỉ khác
 * pane. Nên chữa bằng CHÍNH phép đã có gate (`datHopClip`: portal + `fixed`, dưới nút nếu vừa,
 * không thì lật lên, luôn kẹp trong cửa sổ, quy đổi `zoom` của `:root`) — không viết phép thứ tư.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, Eye, EyeOff, Lock, LockOpen, Plus, Trash2, Volume2, VolumeX } from 'lucide-react';

import { IconButton } from '../../../components/ui/IconButton';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { useT } from '../../../lib/i18n';
import { useStore } from '../../store/useStore';
import { TRACK_CHINH, doiThuTuDuoc } from '../../core/track';
import type { Track } from '../../types';
import { datHopClip, type ChoDatHop } from './popoverPlacement';
import { uiZoomOf } from './laneMetrics';

interface Props {
  /** Họ hàng mà bảng này quản: lớp phủ hay tiếng. */
  kind: 'overlay' | 'audio';
}

export const BangHang: React.FC<Props> = ({ kind }) => {
  const t = useT();
  const [mo, datMo] = useState(false);
  const hop = useRef<HTMLDivElement>(null);
  /* Menu sống trong portal nên KHÔNG còn là con của `hop` — phép «bấm ra ngoài» phải hỏi cả hai,
     không thì cú mousedown lên chính một nút trong menu đóng menu trước khi click kịp tới. */
  const menu = useRef<HTMLDivElement>(null);
  const [cho, datCho] = useState<ChoDatHop | null>(null);
  const tracks = useStore((s) => s.tracks);
  const themTrack = useStore((s) => s.themTrack);
  const xoaTrack = useStore((s) => s.xoaTrack);
  const doiTenTrack = useStore((s) => s.doiTenTrack);
  const doiThuTuTrack = useStore((s) => s.doiThuTuTrack);
  const datCongTacTrack = useStore((s) => s.datCongTacTrack);

  // Bấm ra ngoài / Escape đóng — cùng nếp với menu «+ Text» ngay cạnh.
  useEffect(() => {
    if (!mo) return;
    const ngoai = (e: MouseEvent) => {
      const dich = e.target as Node;
      if (hop.current?.contains(dich) || menu.current?.contains(dich)) return;
      datMo(false);
    };
    const phim = (e: KeyboardEvent) => {
      if (e.key === 'Escape') datMo(false);
    };
    window.addEventListener('mousedown', ngoai);
    window.addEventListener('keydown', phim);
    return () => {
      window.removeEventListener('mousedown', ngoai);
      window.removeEventListener('keydown', phim);
    };
  }, [mo]);

  const cuaHo = tracks.filter((tr) => tr.kind === kind);

  /* ĐẶT CHỖ sau khi menu đã mount (đo chiều cao THẬT — số hàng đổi thì menu cao thêm), và đặt lại
     khi cửa sổ đổi cỡ hay thước cuộn (nút trôi theo). `useLayoutEffect` xả trước khi vẽ nên lượt
     đầu (menu còn ẩn bằng `visibility`) không bao giờ lọt ra mắt. */
  const soHang = cuaHo.length;
  useLayoutEffect(() => {
    if (!mo) {
      datCho(null);
      return undefined;
    }
    const dat = () => {
      const nut = hop.current;
      const h = menu.current;
      if (!nut || !h) return;
      const moi = datHopClip({
        neo: nut.getBoundingClientRect(),
        hop: { rong: h.offsetWidth, cao: h.offsetHeight },
        cuaSo: { rong: window.innerWidth, cao: window.innerHeight },
        zoom: uiZoomOf(nut),
        khe: 4,
      });
      datCho((cu) => (cu && cu.left === moi.left && cu.top === moi.top && cu.lat === moi.lat ? cu : moi));
    };
    dat();
    window.addEventListener('resize', dat);
    window.addEventListener('scroll', dat, true);
    return () => {
      window.removeEventListener('resize', dat);
      window.removeEventListener('scroll', dat, true);
    };
  }, [mo, soHang]);

  /* TIÊU ĐIỂM (soát chéo 13/09). Menu nằm ở CUỐI `body`, nên Tab từ nút mở đi thẳng sang nút kế bên
     trên thước — ô tên, khoá, ẩn, dời, xoá đều ngoài tầm bàn phím. Mở thì đưa tiêu điểm vào CHÍNH
     khung menu (không vào ô tên: bấm chuột mở menu rồi gõ phím tắt không được rơi vào ô chữ), đóng
     thì trả về nút mở — cùng nếp `ContextMenu`. */
  const coCho = cho !== null;
  useEffect(() => {
    /* ĐỢI CÓ CHỖ rồi mới focus: lượt vẽ đầu menu còn `visibility: hidden` (chờ đo chiều cao), và một
       phần tử ẩn KHÔNG nhận tiêu điểm — đo trên Browser pane 13/09, bản focus ngay khi `mo` bật để
       tiêu điểm nằm lại trên nút mở. */
    if (!mo || !coCho) return undefined;
    const truoc = document.activeElement as HTMLElement | null;
    menu.current?.focus({ preventScroll: true });
    return () => {
      if (truoc && document.contains(truoc)) truoc.focus({ preventScroll: true });
    };
  }, [mo, coCho]);
  /** Nhãn mặc định: «Lớp phủ 1», «Tiếng 2»… theo thứ tự TRONG HỌ, không theo chỉ số mảng chung. */
  const nhanCua = (tr: Track): string =>
    tr.name || t(kind === 'overlay' ? 'Overlay {n}' : 'Audio {n}', { n: cuaHo.indexOf(tr) + 1 });

  return (
    <div className="relative" ref={hop} data-bang-hang={kind}>
      <IconButton
        variant="ghost"
        size="sm"
        onClick={() => datMo(!mo)}
        aria-expanded={mo}
        aria-label={t('Rows on this lane')}
        title={t('Rows on this lane')}
        data-bang-hang-mo={kind}
      >
        <span className="text-label-xs tabular-nums" aria-hidden>
          {cuaHo.length}
        </span>
      </IconButton>

      {mo && createPortal(
        <div
          ref={menu}
          role="menu"
          tabIndex={-1}
          data-bang-hang-menu={kind}
          data-bang-hang-lat={cho?.lat ? '' : undefined}
          style={cho ? { left: cho.left, top: cho.top } : { left: 0, top: 0, visibility: 'hidden' }}
          /* `z-50`, không `z-[100]`: hộp thoại (`DialogShell`, portal z-50) mở SAU menu thì đứng sau
             nó trong DOM và đè lên nó — với z-100 menu nổi trên cả lớp phủ của hộp thoại. */
          className="fixed z-50 w-64 rounded-card border border-hairline bg-surface p-2 shadow-raised outline-none"
        >
          {cuaHo.map((tr) => (
            <div key={tr.id} className="flex items-center gap-1 py-0.5" data-bang-hang-row={tr.id}>
              <Input
                size="sm"
                className="min-w-0 flex-1"
                aria-label={t('Row name')}
                data-bang-hang-ten={tr.id}
                defaultValue={tr.name ?? ''}
                placeholder={nhanCua(tr)}
                key={`${tr.id}:${tr.name ?? ''}`}
                onBlur={(e) => doiTenTrack(tr.id, e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />
              <IconButton
                size="sm"
                variant="ghost"
                aria-pressed={tr.locked === true}
                aria-label={tr.locked ? t('Unlock row') : t('Lock row')}
                title={tr.locked ? t('Unlock row') : t('Lock row')}
                data-bang-hang-khoa={tr.id}
                onClick={() => datCongTacTrack(tr.id, { locked: !tr.locked })}
              >
                {tr.locked ? <Lock className="text-warn-ink" /> : <LockOpen />}
              </IconButton>
              <IconButton
                size="sm"
                variant="ghost"
                aria-pressed={kind === 'overlay' ? tr.hidden === true : tr.muted === true}
                aria-label={kind === 'overlay' ? (tr.hidden ? t('Show row') : t('Hide row')) : tr.muted ? t('Unmute row') : t('Mute row')}
                title={kind === 'overlay' ? (tr.hidden ? t('Show row') : t('Hide row')) : tr.muted ? t('Unmute row') : t('Mute row')}
                data-bang-hang-an={tr.id}
                onClick={() =>
                  datCongTacTrack(tr.id, kind === 'overlay' ? { hidden: !tr.hidden } : { muted: !tr.muted })
                }
              >
                {kind === 'overlay'
                  ? tr.hidden
                    ? <EyeOff className="text-warn-ink" />
                    : <Eye />
                  : tr.muted
                    ? <VolumeX className="text-warn-ink" />
                    : <Volume2 />}
              </IconButton>
              {/* Hàng chỉ dời được TRONG khối cùng họ (`core/track.ts`). Hỏi `doiThuTuDuoc` chứ
                  đừng chép lại luật ranh-giới-họ ở đây — một luật, một chỗ. Nút bị TẮT chứ không
                  biến mất, cùng nếp nút Xoá ngay dưới: trước 12/09 hai nút này luôn sáng, và trên
                  ba hàng mặc định thì ▲ không làm gì còn ▼ đẩy hàng lớp phủ xuống dưới hàng tiếng
                  mà thước vẽ y như cũ — người dựng bấm hai lần rồi thôi, tưởng app đơ. */}
              <IconButton
                size="sm"
                variant="ghost"
                disabled={!doiThuTuDuoc(tracks, tr.id, -1)}
                aria-label={t('Move row up')}
                title={doiThuTuDuoc(tracks, tr.id, -1) ? t('Move row up') : t('This row is already at the top of its lane.')}
                data-bang-hang-len={tr.id}
                onClick={() => doiThuTuTrack(tr.id, -1)}
              >
                <ChevronUp />
              </IconButton>
              <IconButton
                size="sm"
                variant="ghost"
                disabled={!doiThuTuDuoc(tracks, tr.id, 1)}
                aria-label={t('Move row down')}
                title={doiThuTuDuoc(tracks, tr.id, 1) ? t('Move row down') : t('This row is already at the bottom of its lane.')}
                data-bang-hang-xuong={tr.id}
                onClick={() => doiThuTuTrack(tr.id, 1)}
              >
                <ChevronDown />
              </IconButton>
              <IconButton
                size="sm"
                variant="ghost"
                /* Hàng chính và hàng CUỐI CÙNG của một họ không xoá được — luật ở `core/track.ts`,
                   và nút bị tắt chứ không biến mất: một nút vắng mặt không giải thích được vì sao. */
                /* Hàng KHOÁ cũng không xoá được (R05): xoá hàng là dời mọi món của nó — cú sửa mà khoá hứa chặn. */
                disabled={tr.id === TRACK_CHINH || cuaHo.length <= 1 || tr.locked === true}
                aria-label={t('Delete row')}
                title={
                  cuaHo.length <= 1
                    ? t('The last row of a lane cannot be deleted.')
                    : tr.locked
                      ? t('Unlock the row before deleting it.')
                      : t('Delete row')
                }
                data-bang-hang-xoa={tr.id}
                onClick={() => xoaTrack(tr.id)}
              >
                <Trash2 />
              </IconButton>
            </div>
          ))}

          <Button
            role="menuitem"
            variant="ghost"
            size="sm"
            className="mt-1 w-full justify-start text-ink"
            icon={<Plus className="text-brand" />}
            data-bang-hang-them={kind}
            onClick={() => themTrack(kind)}
          >
            {t('Add a row')}
          </Button>
        </div>,
        document.body,
      )}
    </div>
  );
};
