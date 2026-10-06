/**
 * PROPERTIES · BIẾN ĐỔI (nghiêng · phối cảnh) + HÀNG LƯỚI/HÍT của tab Thiết kế (BIEN-DOI).
 *
 * Hai khối, cùng khuôn với phần còn lại của panel (thước răng cưa `RulerRow`, nút icon ghost 28 px, khối
 * `sunken`, `SegmentedControl` chọn giá trị — không primitive mới):
 *
 *   · `BienDoiLop` — ngay dưới hàng Xoay của Properties: hai thước «Nghiêng ngang/dọc» (±60°, nhấp đúp về
 *     0) + hai nút bật CHẾ ĐỘ TRÊN KHUNG (tay giữa mép kéo nghiêng · tay góc kéo phối cảnh — bấm lại hoặc
 *     Esc để thoát) + «Đặt lại». Khoá vị trí ⇒ cả khối mờ (khoá vị trí chặn mọi biến đổi hình học).
 *     Model + toán: `lib/designBienDoi.ts`; bộ vẽ phối cảnh: `components/design/phoiCanh.ts`; tay cầm:
 *     `components/design/tayCam.ts`.
 *   · `LuoiVaHit` — ngay dưới công tắc «Đường gióng thông minh»: «Hít vào» ba đích (khung ảnh · lớp khác ·
 *     lưới) + «Lưới» (hiện/ẩn + số ô). Thói quen của MÁY (localStorage, `designSnap.ts`), không vào doc.
 *
 * Icon nghiêng/phối cảnh VẼ TAY theo luật lucide (lưới 24, nét 2, đầu tròn) — lucide 0.546 không có hình
 * bình hành/hình thang; soi ở 16 px như mọi icon của tab.
 */
import { Grid3x3, Magnet, RotateCcw } from 'lucide-react';
import React from 'react';

import type { DesignLayer } from '../../lib/design';
import { coBienDoi, nghiengOf, nhanBienDoi, NGHIENG_TRAN, phoiCanhTacDung, SO_O_LUOI } from '../../lib/designBienDoi';
import { setLuoi, useLuoi, useSnapOn } from '../../lib/designSnap';
import { useT } from '../../lib/i18n';
import { useDesignStore } from '../../store/useDesignStore';
import { IconButton, LOP_DOAN_CHON, LOP_DOAN_NGHI, SegmentedControl } from '../ui';
import { cn } from '../ui/cn';
import { RulerRow, TwoCol } from './DesignColorList';

type SetLayer = (id: string, patch: Partial<DesignLayer>) => void;

/** Hình bình hành — «nghiêng» (lucide: viewBox 24, stroke 2, round). */
export function IconNghieng(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <path d="M8 5h13l-5 14H3z" />
    </svg>
  );
}

/** Hình thang có bốn chấm góc — «phối cảnh» (bốn góc dời tự do). */
export function IconPhoiCanh(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <path d="M7 5h10l4 14H3z" />
      <circle cx="7" cy="5" r="1" />
      <circle cx="17" cy="5" r="1" />
      <circle cx="21" cy="19" r="1" />
      <circle cx="3" cy="19" r="1" />
    </svg>
  );
}

/* ================================================================================================
 * PROPERTIES · BIẾN ĐỔI
 * ============================================================================================== */

export function BienDoiLop({ layer, set, khoa }: { layer: DesignLayer; set: SetLayer; khoa: boolean }) {
  const t = useT();
  const bienDoiVe = useDesignStore((s) => s.bienDoiVe);
  const setBienDoiVe = useDesignStore((s) => s.setBienDoiVe);
  if (!nhanBienDoi(layer)) return null;
  const ng = nghiengOf(layer);
  const dangVe = bienDoiVe && bienDoiVe.id === layer.id ? bienDoiVe.cheDo : null;
  const coPhoiCanh = phoiCanhTacDung(layer) !== null;
  const bat = (cheDo: 'nghieng' | 'phoiCanh') => setBienDoiVe(dangVe === cheDo ? null : { id: layer.id, cheDo });

  return (
    <div className={cn('flex flex-col gap-1.5', khoa && 'opacity-50')} data-design-bien-doi="" inert={khoa || undefined}>
      <TwoCol>
        <RulerRow
          label={t('Skew horizontal')}
          value={Math.round(ng.x)}
          min={-NGHIENG_TRAN}
          max={NGHIENG_TRAN}
          origin={0}
          disabled={khoa}
          format={(v) => `${v}°`}
          onChange={(v) => set(layer.id, { skewX: v })}
        />
        <RulerRow
          label={t('Skew vertical')}
          value={Math.round(ng.y)}
          min={-NGHIENG_TRAN}
          max={NGHIENG_TRAN}
          origin={0}
          disabled={khoa}
          format={(v) => `${v}°`}
          onChange={(v) => set(layer.id, { skewY: v })}
        />
      </TwoCol>
      <div className="flex items-center gap-1">
        <span className="min-w-0 flex-1 truncate text-body text-ink-soft">{t('Transform on the canvas')}</span>
        <IconButton
          aria-label={t('Skew on the canvas')}
          title={t('Skew on the canvas — drag the middle of an edge; hold Alt to skew both sides around the centre. Click again or press Esc when done.')}
          aria-pressed={dangVe === 'nghieng'}
          size="sm"
          variant={dangVe === 'nghieng' ? 'primary' : 'ghost'}
          onClick={() => bat('nghieng')}
        >
          <IconNghieng />
        </IconButton>
        <IconButton
          aria-label={t('Perspective on the canvas')}
          title={t('Perspective — drag each corner freely (a twisted shape is refused). Click again or press Esc when done.')}
          aria-pressed={dangVe === 'phoiCanh'}
          size="sm"
          variant={dangVe === 'phoiCanh' ? 'primary' : 'ghost'}
          onClick={() => bat('phoiCanh')}
        >
          <IconPhoiCanh />
        </IconButton>
        <IconButton
          aria-label={t('Reset skew and perspective')}
          title={t('Reset skew and perspective')}
          size="sm"
          variant="ghost"
          disabled={!coBienDoi(layer)}
          onClick={() => {
            set(layer.id, { skewX: 0, skewY: 0, phoiCanh: undefined });
            if (dangVe) setBienDoiVe(null);
          }}
        >
          <RotateCcw />
        </IconButton>
      </div>
      {dangVe ? (
        <p className="text-caption text-ink-soft">
          {dangVe === 'nghieng'
            ? t('Drag the round handles in the middle of each edge. Alt = around the centre.')
            : coPhoiCanh
              ? t('Drag the corner handles. The effects of the layer bend with it.')
              : t('Drag a corner handle to start the perspective.')}
        </p>
      ) : null}
    </div>
  );
}

/* ================================================================================================
 * LƯỚI + HÍT VÀO ĐÂU
 * ============================================================================================== */

export function LuoiVaHit() {
  const t = useT();
  const snapOn = useSnapOn();
  const luoi = useLuoi();
  const dich: Array<{ k: 'hitKhung' | 'hitLop' | 'hitLuoi'; ten: string; title: string }> = [
    { k: 'hitKhung', ten: t('Frame'), title: t('Snap to the frame edges and centre') },
    { k: 'hitLop', ten: t('Layers'), title: t('Snap to the edges and centres of other layers, and to equal spacing between them') },
    { k: 'hitLuoi', ten: t('Grid'), title: t('Snap to the grid lines (only while the grid is shown)') },
  ];
  return (
    <div className="flex flex-col gap-1" data-design-luoi-hit="">
      {/* Ba đích BẬT/TẮT RIÊNG (nhiều cái cùng bật) — dựng lại rãnh của `SegmentedControl` sm tại chỗ vì
          primitive chỉ chọn MỘT giá trị; «đang bật» nói bằng đúng hai chuỗi `LOP_DOAN_CHON/NGHI` (§LOM). */}
      <div className={cn('flex items-center gap-1', !snapOn && 'opacity-50')} inert={!snapOn || undefined}>
        <Magnet className="size-4 shrink-0 text-ink-soft" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-body text-ink-soft">{t('Snap to')}</span>
        <div className="inline-flex h-control-sm shrink-0 items-center gap-0.5 rounded-control bg-sunken p-0.5 text-body-md">
          {dich.map((d) => (
            <button
              key={d.k}
              type="button"
              aria-pressed={luoi[d.k]}
              title={d.title}
              onClick={() => setLuoi({ [d.k]: !luoi[d.k] })}
              className={cn(
                'inline-flex h-control-chip items-center justify-center rounded-chip px-2 whitespace-nowrap transition-colors',
                luoi[d.k] ? LOP_DOAN_CHON : LOP_DOAN_NGHI,
              )}
            >
              {d.ten}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-1">
        <IconButton
          aria-label={luoi.hien ? t('Hide the grid') : t('Show the grid')}
          title={t('Layout grid — square cells, never printed into the file')}
          aria-pressed={luoi.hien}
          size="sm"
          variant={luoi.hien ? 'primary' : 'ghost'}
          onClick={() => setLuoi({ hien: !luoi.hien })}
        >
          <Grid3x3 />
        </IconButton>
        <span className="min-w-0 flex-1 truncate text-body text-ink-soft" title={t('Grid cells on the short edge')}>
          {t('Grid')}
        </span>
        <SegmentedControl
          size="sm"
          aria-label={t('Grid cells on the short edge')}
          options={SO_O_LUOI.map((n) => ({ value: String(n), label: String(n), title: t('{n} cells across the short edge', { n }) }))}
          value={String(luoi.soO)}
          onChange={(v) => setLuoi({ soO: Number(v), hien: true })}
        />
      </div>
    </div>
  );
}
