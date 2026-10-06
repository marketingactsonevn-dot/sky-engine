/**
 * MENU CHUỘT PHẢI DẢI PHIM (HM-RT-15) — chỗ của «dán cộng thêm» và «chỉnh đồng thời».
 *
 * VÌ SAO Ở ĐÂY: cả hai việc đều nói về MỘT LÔ ẢNH, và lô ảnh chỉ nhìn thấy được trên dải phim. Hàng nút
 * của dải đã chật (lệnh «less chrome» 27/08) — hai lối thường dùng (⌘⇧C/⌘⇧V, chip «Dán cho n», «Đồng bộ
 * cả lô») vẫn đứng nguyên; menu này THÊM lối tường minh cho từng lần dán, không thay lối nào.
 *
 * ĐÍCH CỦA MENU — luật Finder/Lightroom: bấm phải vào một ảnh ĐANG trong lô chọn ⇒ cả lô; bấm vào
 * ảnh NGOÀI lô ⇒ riêng ảnh đó (không đổi lô chọn — chuột phải không phải cú chọn).
 *
 * CỘNG vs GÁN ĐỨNG CẠNH NHAU và cộng mang dòng xem trước ngay dưới («Exposure +0,3 · Temp +12»):
 * nhầm hai thứ là sai cả lô, nên chữ không được để hai mục trông như một.
 *
 * MENU DÙNG `ContextMenu` CỦA CUT (`cut/components/ui/ContextMenu.tsx`) — import thẳng như bảng Layer
 * của tab Thiết kế đang làm (§C2 of `LUAT-GIAO-DIEN-WS.md`: the context menu is one shared component). Ghi chú ở
 * `cut/components/ui/index.ts` nói có khách thứ hai thì dời nó về `components/ui/`; nay đã có hai khách
 * ngoài Fast Cut (menu này + bảng Layer) mà nó CHƯA dời — dời là đổi import ở cả ba nơi trong MỘT lượt.
 *
 * `data-menu-dai-phim` bọc nội dung: panel lưới của dải phim đóng khi bấm RA NGOÀI nó (`useDismiss`
 * pha capture), mà menu đi qua portal nên về DOM là «ngoài» — cú bấm một mục menu không được đóng
 * luôn panel lưới người dùng đang đứng trong.
 */
import { ClipboardCopy, ClipboardPaste, Images, Layers, Plus } from 'lucide-react';
import { ContextMenu, ContextMenuItem } from '../cut/components/ui/ContextMenu';
import { useT } from '../lib/i18n';
import { nhomDongLoat } from '../lib/danCong';
import { useStore } from '../store/useStore';
import { DongTomTatCong } from './TomTatCong';

export interface MenuDaiPhimProps {
  x: number;
  y: number;
  /** Ảnh dưới con trỏ lúc bấm phải. */
  anhId: string;
  /** Id các ảnh dải phim đang bày (đã lọc, cùng nguồn `visiblePhotoIds`) — tập của «cả lô». */
  anhHien: readonly string[];
  onDismiss: () => void;
  /** Mở hộp Chép — vắng thì mục Chép không hiện (bản không có App). */
  onCopyEdits?: () => void;
}

export function MenuDaiPhim({ x, y, anhId, anhHien, onDismiss, onCopyEdits }: MenuDaiPhimProps) {
  const t = useT();
  const clip = useStore((s) => s.editClipboard);
  const selectedIds = useStore((s) => s.selectedIds);
  const photoId = useStore((s) => s.photoId);
  const dongLoat = useStore((s) => s.chinhDongLoat);
  const pasteEdits = useStore((s) => s.pasteEdits);
  const setChinhDongLoat = useStore((s) => s.setChinhDongLoat);

  const dich = selectedIds.includes(anhId) ? selectedIds : [anhId];
  const n = dich.length;
  /* Dán CỘNG bỏ ảnh nguồn của bảng chép (store làm thế — xem `pasteEdits`); con số trên mục phải
     là số ảnh THẬT SỰ được cộng, không phải số ảnh đang chọn. */
  const nguon = clip?.sourceId;
  const dichCong = nguon ? dich.filter((id) => id !== nguon) : dich;
  const nCong = dichCong.length;
  const nCongHien = anhHien.length - (nguon && anhHien.includes(nguon) ? 1 : 0);
  /* Nhóm chỉnh đồng thời = ảnh đang mở + mọi ảnh đang chọn (đúng tập `setParam` lan sang). */
  const nhom = nhomDongLoat(selectedIds, photoId);
  const lam = (f: () => void) => () => {
    f();
    onDismiss();
  };

  return (
    <ContextMenu x={x} y={y} label={t('Photo actions')} onDismiss={onDismiss} width={272}>
      <div data-menu-dai-phim="">
        {onCopyEdits ? (
          <ContextMenuItem
            disabled={anhId !== photoId}
            title={anhId !== photoId ? t('Open this photo first — edits are copied from the photo on screen') : undefined}
            onSelect={lam(onCopyEdits)}
          >
            <ClipboardCopy className="size-3.5 text-brand" /> {t('Copy edits… (⌘⇧C)')}
          </ContextMenuItem>
        ) : null}
        <ContextMenuItem disabled={!clip} onSelect={lam(() => pasteEdits(dich, 'gan'))}>
          <ClipboardPaste className="size-3.5 text-brand" />
          {n === 1 ? t('Paste as set values') : t('Paste as set values to {n} photos', { n })}
        </ContextMenuItem>
        <ContextMenuItem
          data-dan-cong=""
          disabled={!clip || nCong === 0}
          title={clip && nCong === 0 ? t('This is the photo the edits were copied from — it already has them') : undefined}
          onSelect={lam(() => pasteEdits(dichCong, 'cong'))}
        >
          <Plus className="size-3.5 text-brand" />
          {nCong <= 1 ? t('Add edits on top') : t('Add edits on top of {n} photos', { n: nCong })}
        </ContextMenuItem>
        {/* Dòng xem trước thẳng cột chữ của mục phía trên: cùng `px-2` + ô icon 14 px + `gap-2` như
            `ContextMenuItem` — dựng bằng chính các bậc ấy, không gõ một lề 30 px lẻ. */}
        {clip ? (
          <div className="flex gap-2 px-2 pb-1">
            <span aria-hidden className="size-3.5 shrink-0" />
            <DongTomTatCong clip={clip} className="min-w-0 flex-1 truncate" />
          </div>
        ) : null}
        {nCongHien > 1 ? (
          <ContextMenuItem disabled={!clip} onSelect={lam(() => pasteEdits('visible', 'cong'))}>
            <Images className="size-3.5 text-brand" /> {t('Add on top of all {n} shown', { n: nCongHien })}
          </ContextMenuItem>
        ) : null}
        {!clip ? (
          <p className="px-2 pb-1 text-caption text-ink-soft">{t('Nothing to paste — copy edits first (⌘⇧C).')}</p>
        ) : null}
        <div className="my-1 h-px bg-hairline" />
        <ContextMenuItem
          data-dong-loat=""
          aria-pressed={dongLoat}
          disabled={!dongLoat && nhom.length < 2}
          title={t('Every slider you release on the open photo is added to the selected photos too')}
          onSelect={lam(() => setChinhDongLoat(!dongLoat))}
        >
          <Layers className="size-3.5 text-brand" />
          {dongLoat ? t('Stop editing together') : t('Edit {n} photos together', { n: nhom.length })}
        </ContextMenuItem>
      </div>
    </ContextMenu>
  );
}
