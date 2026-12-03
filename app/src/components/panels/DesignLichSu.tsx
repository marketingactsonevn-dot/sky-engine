/**
 * BẢNG LỊCH SỬ CỦA TAB THIẾT KẾ (HM-KT-15) — món «bảng lịch sử riêng» của khảo sát Photoshop 31/07
 * («thử 5 phương án layout rồi quay lại bản đẹp hơn»), mở theo quyết định 31 của Boss (tab Thiết kế kiểu
 * Photoshop).
 *
 * ============================================================================================
 * MỘT NGĂN XẾP, HAI CHỖ NHÌN — không đẻ lịch sử thứ hai
 * ============================================================================================
 * Dữ liệu là đúng ngăn xếp chung của `useStore` mà nút Lịch sử trên Header mở ra (bước Thiết kế
 * nay nằm trong đó — `HistoryEntry.design`). Bảng này chỉ là chỗ nhìn THỨ HAI, gắn cứng trong cột
 * phải khi đang dựng layout, như bảng History của Photoshop đứng cạnh bảng Layers: bấm một hàng =
 * `jumpToHistory` (cùng cửa của popover), hàng sau con trỏ hiện mờ (còn quay lại được, thao tác
 * mới là mất). Hiện MỌI bước của ảnh — kể cả bước chỉnh ảnh — vì ngăn xếp là một đường thẳng:
 * nhảy về một bước Thiết kế cũ là đi lùi qua cả những bước chỉnh ảnh nằm giữa; giấu chúng đi là
 * nói dối về cái sẽ xảy ra. Bước Thiết kế mang icon lớp, bước chỉnh ảnh mang icon thanh trượt.
 *
 * PHƯƠNG ÁN = Snapshot của Photoshop: một THAM CHIẾU tới doc bất biến lúc bấm (không sao gì), sống
 * trong phiên. Khác bước lịch sử ở chỗ nó KHÔNG bị cắt khi có thao tác mới — thử phương án 2 xong
 * vẫn quay về phương án 1 được. Quay về là MỘT bước hoàn tác («Quay về phương án n»), lùi được.
 *
 * Vị trí: sau Properties, trước Thư viện asset — gập sẵn như Thư viện (hai khu «không nói về
 * layer đang chọn»), trạng thái gập nhớ ở localStorage.
 */
import React from 'react';
import { Camera, ChevronDown, ChevronRight, ImageIcon, Layers, SlidersHorizontal, X } from 'lucide-react';

import { Button, Chip, IconButton } from '../ui';
import { cn } from '../ui/cn';
import { stepLabel } from '../HistoryPanel';
import { designBang, nhanBuoc } from '../../lib/designLichSu';
import { useT } from '../../lib/i18n';
import { datNhanKeTiep } from '../../store/designGhiLichSu';
import { PHUONG_AN_TOI_DA, useDesignStore, type PhuongAn } from '../../store/useDesignStore';
import { photoHistorySteps, useStore } from '../../store/useStore';

const OPEN_KEY = 'retouch.designHistoryOpen';
const KHONG_CO: readonly PhuongAn[] = [];

function docMo(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

function ghiMo(v: boolean): void {
  try {
    localStorage.setItem(OPEN_KEY, v ? '1' : '0');
  } catch {
    // Chế độ riêng tư chặn localStorage — quên trạng thái gập là chuyện nhỏ, đừng nổ.
  }
}

export function DesignLichSu({ photoId }: { photoId: string }): React.ReactElement {
  const t = useT();
  const [open, setOpen] = React.useState(docMo);

  /* Hai trường ổn định + useMemo (không selector lọc sẵn — xem ghi chú zustand v5 ở HistoryPanel). */
  const history = useStore((s) => s.history);
  const historyIndex = useStore((s) => s.historyIndex);
  const jumpToHistory = useStore((s) => s.jumpToHistory);
  const steps = React.useMemo(() => photoHistorySteps(history, photoId), [history, photoId]);
  const soBuocDesign = React.useMemo(() => steps.filter((x) => x.entry.design).length, [steps]);

  const doc = useDesignStore((s) => s.docs[photoId]);
  const phuongAn = useDesignStore((s) => s.phuongAn[photoId]) ?? KHONG_CO;
  const chupPhuongAn = useDesignStore((s) => s.chupPhuongAn);
  const xoaPhuongAn = useDesignStore((s) => s.xoaPhuongAn);
  const restoreDoc = useDesignStore((s) => s.restoreDoc);

  const listRef = React.useRef<HTMLDivElement>(null);
  /* Cuộn tới bước đang đứng khi mở và khi con trỏ đổi — CHỈ trong khung danh sách. Không dùng
     `scrollIntoView`: nó cuộn MỌI tổ tiên cuộn được, tức kéo cả cột phải đi mỗi lần kéo một layer
     trên ảnh (thử tay 24/09 thấy cột nhảy 35 px mỗi bước). Tự tính `scrollTop` của riêng khung. */
  React.useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>('[data-current="true"]');
    if (!list || !row) return;
    const tren = row.offsetTop;
    const duoi = tren + row.offsetHeight;
    if (tren < list.scrollTop) list.scrollTop = tren;
    else if (duoi > list.scrollTop + list.clientHeight) list.scrollTop = duoi - list.clientHeight;
  }, [open, historyIndex, steps.length]);

  const toggle = (): void => {
    setOpen((v) => {
      ghiMo(!v);
      return !v;
    });
  };

  const quayVe = (pa: PhuongAn): void => {
    if (designBang(pa.doc, doc)) return;
    datNhanKeTiep(nhanBuoc('phuongan', pa.so, ''));
    restoreDoc(photoId, pa.doc);
  };

  const coLop = (doc?.layers.length ?? 0) > 0;

  return (
    <div className="flex flex-col gap-1.5" data-design-lichsu="">
      <button
        type="button"
        aria-expanded={open}
        title={open ? t('Fold the design history away') : t('Open the design history')}
        onClick={toggle}
        className="flex h-control-md items-center gap-1.5 rounded-control text-label text-ink-soft uppercase hover:text-ink"
      >
        {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        {t('History')}
        {soBuocDesign ? (
          <Chip size="micro" tone="neutral">
            {soBuocDesign}
          </Chip>
        ) : null}
      </button>

      {open ? (
        <>
          {/* ── PHƯƠNG ÁN ─────────────────────────────────────────────────────────────────── */}
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-caption text-ink-soft">
              {t('Versions keep a layout across sessions — trying another never loses them.')}
            </span>
            <Button
              size="sm"
              variant="secondary"
              disabled={!coLop}
              title={t('Save the current layout as a version (up to {n} per photo; the oldest drops off)', {
                n: PHUONG_AN_TOI_DA,
              })}
              onClick={() => chupPhuongAn(photoId)}
            >
              <Camera className="size-4" /> {t('Save version')}
            </Button>
          </div>
          {phuongAn.length ? (
            <div className="flex flex-wrap gap-1" role="list" aria-label={t('Versions')}>
              {phuongAn.map((pa) => {
                const dangLa = designBang(pa.doc, doc);
                return (
                  <div
                    key={pa.id}
                    role="listitem"
                    className={cn(
                      'flex items-center rounded-control border border-hairline',
                      dangLa ? 'bg-brand-tint' : 'bg-surface',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => quayVe(pa)}
                      title={dangLa ? t('This is the current layout') : t('Go back to this version (one undo step)')}
                      className="h-control-sm px-2 text-body-md text-ink hover:text-brand"
                    >
                      {t('Version {n}', { n: pa.so })}
                    </button>
                    <IconButton
                      size="sm"
                      variant="ghost"
                      aria-label={t('Delete version {n}', { n: pa.so })}
                      onClick={() => xoaPhuongAn(photoId, pa.id)}
                    >
                      <X />
                    </IconButton>
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* ── CÁC BƯỚC ──────────────────────────────────────────────────────────────────── */}
          <div
            ref={listRef}
            role="list"
            aria-label={t('History')}
            className="relative max-h-56 overflow-x-hidden overflow-y-auto rounded-control bg-sunken/60 py-1"
          >
            {steps.length === 0 ? (
              <p className="px-3 py-4 text-center text-caption text-ink-soft">
                {t('No steps yet — every change to a layer lands here, and Cmd/Ctrl+Z steps back through it.')}
              </p>
            ) : (
              steps.map(({ index, entry }, row) => {
                const current = index === historyIndex;
                const ahead = index > historyIndex;
                const Icon = entry.design ? Layers : entry.label === 'Open photo' ? ImageIcon : SlidersHorizontal;
                return (
                  <button
                    key={index}
                    type="button"
                    role="listitem"
                    data-current={current || undefined}
                    onClick={() => jumpToHistory(index)}
                    className={cn(
                      'flex w-full items-center gap-2 px-2 py-1 text-left transition-colors',
                      current ? 'bg-brand-tint text-ink' : 'text-ink hover:bg-sunken',
                      ahead && !current ? 'text-ink-soft opacity-55' : null,
                    )}
                  >
                    <span className="w-5 shrink-0 text-right text-mono text-caption text-ink-soft">{row}</span>
                    <Icon className={cn('size-4 shrink-0', entry.design ? 'text-ink' : 'text-ink-soft')} aria-hidden="true" />
                    <span className={cn('min-w-0 flex-1 truncate text-body-md', !entry.design && 'text-ink-soft')}>
                      {stepLabel(t, entry.label)}
                    </span>
                    {current ? (
                      <span className="size-1.5 shrink-0 rounded-full bg-brand" aria-label={t('Current step')} />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
