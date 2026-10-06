/**
 * PROPERTIES · HIỆU ỨNG THEO HÌNH + MẶT NẠ LỚP (HM-RT-29) — tab Thiết kế.
 *
 * Hai khối nối NGAY SAU bộ công tắc hiệu ứng cũ (`FxRows` trong `DesignPanel.tsx`), cùng một khuôn:
 * hàng công tắc (`ToggleRow`) · bật lên là khối tham số nền `sunken` · thước răng cưa (`RulerRow`,
 * double-click về mặc định) · ô màu (`ColorPickerPopover`). Không đẻ control thứ hai cho việc đã có
 * control — «Viền theo hình» khác «Viền» cũ (viền HỘP) ở chỗ bám ALPHA, nên nó là một dòng riêng có
 * tên nói rõ điều đó.
 *
 *   · HIỆU ỨNG THEO HÌNH — viền theo hình (sticker) · phủ màu · bóng trong · vát nổi. Model + toán:
 *     `lib/designLopPro.ts`; bộ vẽ: `components/design/lopPro.ts` (MỘT `_render` cho màn hình và file).
 *   · MẶT NẠ LỚP — thêm (hiện hết / ẩn hết) · vẽ lên mặt nạ bằng cọ (ẩn = đen / hiện = trắng, phím X đổi,
 *     Alt đảo một nét, Esc cất cọ) · đảo · tắt tạm · xoá. Ảnh mẫu mặt nạ ở đây và ở hàng layer
 *     (`MatNaThumb`) vẽ bằng ĐÚNG hàm dựng kênh mặt nạ của bộ vẽ (`veKenhMatNa`).
 *
 * Lớp VẼ và watermark lưới không có hai khối này (`nhanLopPro`) — chưa làm (nợ «Thiết kế — mặt nạ lớp,
 * hiệu ứng theo hình, biến đổi» ở `docs/TRANG-THAI.md`).
 */
import { Brush, Contrast, Eye, EyeOff, Layers2, SquareDashed, Trash2 } from 'lucide-react';
import React from 'react';

import { STROKE_POSITIONS, type DesignLayer, type LayerEffects, type StrokePos } from '../../lib/design';
import {
  alphaStrokeOf,
  bevelOf,
  innerShadowOf,
  makeMask,
  nhanLopPro,
  overlayOf,
  type LayerMask,
} from '../../lib/designLopPro';
import { useT } from '../../lib/i18n';
import { useDesignStore } from '../../store/useDesignStore';
import { useStore } from '../../store/useStore';
import { taoMatNaTuChon } from '../design/matNaTuChon';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { canvasTam } from '../design/hieuUng';
import { veKenhMatNa } from '../design/lopPro';
import { Button, IconButton, SegmentedControl } from '../ui';
import { cn } from '../ui/cn';
import { RulerRow, ToggleRow, TwoCol } from './DesignColorList';
import { ThanhLamMuot } from './ThanhLamMuot';

type SetLayer = (id: string, patch: Partial<DesignLayer>) => void;

/* ================================================================================================
 * HIỆU ỨNG THEO HÌNH
 * ============================================================================================== */

export function HieuUngTheoHinh({ layer, set }: { layer: DesignLayer; set: SetLayer }) {
  const t = useT();
  if (!nhanLopPro(layer)) return null;
  const fx = layer.fx;
  const patch = (p: Partial<LayerEffects>) => set(layer.id, { fx: { ...fx, ...p } });
  const st = alphaStrokeOf(fx);
  const ov = overlayOf(fx);
  const is = innerShadowOf(fx);
  const bv = bevelOf(fx);
  const TEN_VI_TRI: Record<StrokePos, string> = { inside: t('Inside'), center: t('Center'), outside: t('Outside') };

  return (
    <div className="flex flex-col gap-1" data-design-hieu-ung-hinh="">
      {/* Viền theo hình — sticker: bám mép PNG người đã tách nền, tròn đều cả đường chéo. */}
      <ToggleRow name={t('Stroke around the shape')} on={st.on} onToggle={() => patch({ alphaStroke: { ...st, on: !st.on } })} />
      {st.on ? (
        <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
          <ColorPickerPopover value={st.color} label={t('Stroke color')} onChange={(hex) => patch({ alphaStroke: { ...st, color: hex } })} />
          <TwoCol>
            <RulerRow
              label={t('Stroke width')}
              value={Math.round(st.width)}
              min={1}
              max={60}
              origin={8}
              format={(v) => `${v}px`}
              onChange={(v) => patch({ alphaStroke: { ...st, width: v } })}
            />
            <RulerRow
              label={t('Stroke opacity')}
              value={Math.round(st.opacity * 100)}
              min={0}
              max={100}
              origin={100}
              format={(v) => `${v}%`}
              onChange={(v) => patch({ alphaStroke: { ...st, opacity: v / 100 } })}
            />
          </TwoCol>
          <div className="min-w-0">
            <div className="mb-1 truncate text-body text-ink-soft">{t('Stroke position')}</div>
            <SegmentedControl
              size="sm"
              fullWidth
              options={STROKE_POSITIONS.map((p) => ({ value: p, label: TEN_VI_TRI[p] }))}
              value={st.pos}
              onChange={(p) => patch({ alphaStroke: { ...st, pos: p } })}
            />
          </div>
        </div>
      ) : null}

      <ToggleRow name={t('Color overlay')} on={ov.on} onToggle={() => patch({ overlay: { ...ov, on: !ov.on } })} />
      {ov.on ? (
        <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
          <ColorPickerPopover value={ov.color} label={t('Overlay color')} onChange={(hex) => patch({ overlay: { ...ov, color: hex } })} />
          <RulerRow
            label={t('Overlay opacity')}
            value={Math.round(ov.opacity * 100)}
            min={0}
            max={100}
            origin={100}
            format={(v) => `${v}%`}
            onChange={(v) => patch({ overlay: { ...ov, opacity: v / 100 } })}
          />
        </div>
      ) : null}

      <ToggleRow name={t('Inner shadow')} on={is.on} onToggle={() => patch({ innerShadow: { ...is, on: !is.on } })} />
      {is.on ? (
        <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
          <ColorPickerPopover value={is.color} label={t('Shadow color')} onChange={(hex) => patch({ innerShadow: { ...is, color: hex } })} />
          <TwoCol>
            <RulerRow label={t('Offset X')} value={Math.round(is.dx)} min={-40} max={40} origin={3} format={(v) => `${v}px`} onChange={(v) => patch({ innerShadow: { ...is, dx: v } })} />
            <RulerRow label={t('Offset Y')} value={Math.round(is.dy)} min={-40} max={40} origin={4} format={(v) => `${v}px`} onChange={(v) => patch({ innerShadow: { ...is, dy: v } })} />
          </TwoCol>
          <TwoCol>
            <RulerRow label={t('Blur')} value={Math.round(is.blur)} min={0} max={50} origin={6} format={(v) => `${v}px`} onChange={(v) => patch({ innerShadow: { ...is, blur: v } })} />
            <RulerRow
              label={t('Shadow opacity')}
              value={Math.round(is.opacity * 100)}
              min={0}
              max={100}
              origin={60}
              format={(v) => `${v}%`}
              onChange={(v) => patch({ innerShadow: { ...is, opacity: v / 100 } })}
            />
          </TwoCol>
        </div>
      ) : null}

      <ToggleRow name={t('Bevel')} on={bv.on} onToggle={() => patch({ bevel: { ...bv, on: !bv.on } })} />
      {bv.on ? (
        <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
          <TwoCol>
            <RulerRow label={t('Bevel size')} value={Math.round(bv.size)} min={1} max={40} origin={8} format={(v) => `${v}px`} onChange={(v) => patch({ bevel: { ...bv, size: v } })} />
            <RulerRow
              label={t('Bevel depth')}
              value={Math.round(bv.depth * 100)}
              min={0}
              max={100}
              origin={60}
              format={(v) => `${v}%`}
              onChange={(v) => patch({ bevel: { ...bv, depth: v / 100 } })}
            />
          </TwoCol>
          <RulerRow label={t('Light angle')} value={Math.round(bv.angle)} min={0} max={360} origin={120} format={(v) => `${v}°`} onChange={(v) => patch({ bevel: { ...bv, angle: v } })} />
        </div>
      ) : null}
    </div>
  );
}

/* ================================================================================================
 * ẢNH MẪU MẶT NẠ — kênh xám (trắng = hiện, đen = ẩn) dựng bằng đúng `veKenhMatNa` của bộ vẽ
 * ============================================================================================== */

const CO_THUMB = 20;

export function MatNaThumb({ mask, className }: { mask: LayerMask; className?: string }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const cv = ref.current;
    const c = cv?.getContext('2d');
    if (!cv || !c) return;
    const s = 2;
    cv.width = CO_THUMB * s;
    cv.height = CO_THUMB * s;
    c.fillStyle = '#000000';
    c.fillRect(0, 0, cv.width, cv.height);
    try {
      const hop = { x: 0, y: 0, w: CO_THUMB, h: CO_THUMB };
      const M = canvasTam(s, hop, 0);
      veKenhMatNa(M, mask, hop, null);
      M.c.save();
      M.c.setTransform(1, 0, 0, 1, 0, 0);
      M.c.globalCompositeOperation = 'source-in';
      M.c.fillStyle = '#ffffff';
      M.c.fillRect(0, 0, M.W, M.H);
      M.c.restore();
      c.drawImage(M.cv, 0, 0, cv.width, cv.height);
      M.cv.width = 1;
      M.cv.height = 1;
    } catch {
      // Ảnh mẫu là trang trí — canvas hỏng thì để ô đen, không làm sập hàng layer.
    }
  }, [mask]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={cn('block size-full', !mask.on && 'opacity-40', className)}
      style={{ width: CO_THUMB, height: CO_THUMB }}
    />
  );
}

/* ================================================================================================
 * MẶT NẠ LỚP — khối Properties
 * ============================================================================================== */

export function MatNaLop({ photoId, layer, set }: { photoId: string; layer: DesignLayer; set: SetLayer }) {
  const t = useT();
  const soChon = useDesignStore((s) => s.selectedIds.length);
  const pushToast = useStore((s) => s.pushToast);
  const [dangTao, setDangTao] = React.useState(false);
  const matNaVe = useDesignStore((s) => s.matNaVe);
  const setMatNaVe = useDesignStore((s) => s.setMatNaVe);
  const coMatNa = useDesignStore((s) => s.coMatNa);
  const setCoMatNa = useDesignStore((s) => s.setCoMatNa);
  const dangVe = matNaVe?.id === layer.id;
  const mask = layer.mask;

  /* Phím của cọ mặt nạ — CHỈ khi đang vẽ lên mặt nạ: X đổi ẩn↔hiện (Photoshop đổi màu tiền/hậu cảnh),
     Esc cất cọ. Không nghe khi đang gõ trong ô nhập. */
  React.useEffect(() => {
    if (!dangVe) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'x' || e.key === 'X') {
        e.preventDefault();
        const cur = useDesignStore.getState().matNaVe;
        if (cur) setMatNaVe({ ...cur, an: !cur.an });
      } else if (e.key === 'Escape') {
        setMatNaVe(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dangVe, setMatNaVe]);

  if (!nhanLopPro(layer)) return null;

  if (!mask) {
    return (
      <div className="flex flex-col gap-1.5 py-1" data-design-mat-na="">
        <div className="truncate text-body text-ink-soft">{t('Layer mask')}</div>
        <TwoCol>
          <Button size="sm" variant="secondary" icon={<SquareDashed />} onClick={() => set(layer.id, { mask: makeMask('hien') })} title={t('Add a white mask — everything shows; paint black to hide')}>
            {t('Reveal all')}
          </Button>
          <Button size="sm" variant="secondary" icon={<SquareDashed />} onClick={() => set(layer.id, { mask: makeMask('an') })} title={t('Add a black mask — everything hides; paint white to reveal')}>
            {t('Hide all')}
          </Button>
        </TwoCol>
        {/* «Tạo từ vùng chọn» của tab Thiết kế = từ HÌNH các layer đang chọn khác (xem `matNaTuChon.ts`). */}
        <Button
          size="sm"
          variant="secondary"
          icon={<Layers2 />}
          disabled={soChon < 2 || dangTao}
          title={
            soChon < 2
              ? t('Cmd/Shift-click other layers first — the mask will show this layer only where their shapes are')
              : t('Make the mask from the shapes of the other selected layers — hidden everywhere else')
          }
          onClick={() => {
            setDangTao(true);
            void taoMatNaTuChon(photoId, layer)
              .then((ok) => {
                if (!ok) pushToast('warn', t('The other selected layers do not cover this layer — no mask was made.'));
              })
              .finally(() => setDangTao(false));
          }}
        >
          {t('From the selected layers')}
        </Button>
      </div>
    );
  }

  const datMask = (p: Partial<LayerMask>) => set(layer.id, { mask: { ...mask, ...p } });
  return (
    <div className="flex flex-col gap-1.5 py-1" data-design-mat-na="">
      <div className="flex items-center gap-2">
        <span className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-nub border border-hairline">
          <MatNaThumb mask={mask} />
        </span>
        <span className="min-w-0 flex-1 truncate text-body text-ink-soft">{mask.on ? t('Layer mask') : t('Layer mask (off)')}</span>
        <IconButton aria-label={t('Invert the mask')} title={t('Invert the mask — what was hidden shows, what showed hides')} variant="ghost" size="sm" onClick={() => datMask({ dao: !mask.dao })}>
          <Contrast />
        </IconButton>
        <IconButton
          aria-label={mask.on ? t('Turn the mask off') : t('Turn the mask on')}
          title={mask.on ? t('Turn the mask off — the layer shows whole, the mask is kept') : t('Turn the mask on')}
          aria-pressed={!mask.on}
          variant="ghost"
          size="sm"
          onClick={() => datMask({ on: !mask.on })}
        >
          {mask.on ? <Eye /> : <EyeOff />}
        </IconButton>
        <IconButton
          aria-label={t('Delete the mask')}
          title={t('Delete the mask')}
          variant="ghost"
          size="sm"
          onClick={() => {
            if (dangVe) setMatNaVe(null);
            set(layer.id, { mask: undefined });
          }}
        >
          <Trash2 />
        </IconButton>
      </div>
      <Button
        size="sm"
        variant={dangVe ? 'primary' : 'secondary'}
        icon={<Brush />}
        aria-pressed={dangVe}
        disabled={!mask.on}
        onClick={() => setMatNaVe(dangVe ? null : { id: layer.id, an: true })}
        title={mask.on ? t('Paint on the mask with a brush — X swaps hide/reveal, Alt flips one stroke, Esc puts the brush down') : t('Turn the mask on to paint it')}
      >
        {dangVe ? t('Painting the mask') : t('Paint on the mask')}
      </Button>
      {dangVe ? (
        <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
          <SegmentedControl
            size="sm"
            fullWidth
            options={[
              { value: 'an', label: t('Hide (black)') },
              { value: 'hien', label: t('Reveal (white)') },
            ]}
            value={matNaVe?.an ? 'an' : 'hien'}
            onChange={(v) => setMatNaVe({ id: layer.id, an: v === 'an' })}
          />
          <TwoCol>
            <RulerRow
              label={t('Brush size')}
              value={Math.round(coMatNa.r * 1000) / 10}
              min={0.2}
              max={25}
              step={0.1}
              origin={4}
              format={(v) => `${v}%`}
              onChange={(v) => setCoMatNa({ r: v / 100 })}
            />
            <RulerRow
              label={t('Edge softness')}
              value={Math.round(coMatNa.soft * 100)}
              min={0}
              max={100}
              origin={60}
              format={(v) => `${v}%`}
              onChange={(v) => setCoMatNa({ soft: v / 100 })}
            />
          </TwoCol>
          <RulerRow
            label={t('Brush opacity')}
            value={Math.round(coMatNa.opacity * 100)}
            min={1}
            max={100}
            origin={100}
            format={(v) => `${v}%`}
            onChange={(v) => setCoMatNa({ opacity: v / 100 })}
          />
          {/* HM-RT-30 — dây làm mượt của cọ mặt nạ (số riêng, tách khỏi bút vẽ như cỡ/độ mềm). */}
          <ThanhLamMuot congCu="thietKe.matNa" />
          {mask.net.length ? (
            <Button size="sm" variant="ghost" onClick={() => datMask({ net: [] })}>
              {t('Clear mask strokes')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
