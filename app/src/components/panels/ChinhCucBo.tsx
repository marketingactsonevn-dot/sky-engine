/**
 * NHÓM «CHỈNH CỤC BỘ» của tab Màu (HM-RT-08 pha 1) — danh sách lớp gradient / tròn, mỗi lớp bốn thanh
 * RIÊNG (phơi sáng · nhiệt độ · sắc thái · bão hoà) + độ mềm/góc/đảo. Tách khỏi `ColorPanel.tsx` (file lớn chung)
 * để điểm móc bên đó chỉ là một dòng — cùng lệ `TongCucBo.tsx`.
 *
 * Lớp sống trong `params.local.layers` (theo TỪNG ẢNH — không vào preset tab, không có tên trong `SECTION_SCOPE`);
 * đọc/ghi qua `ctx` như mọi thanh của panel (MỘT cửa ghi: `ctx.set` ⇒ `setParam` ⇒ undo + preview). Lớp đang chọn
 * là trạng thái công cụ (`store/localAdj.ts`) — tay nắm của nó hiện trên khung xem (`LocalAdjOverlay`).
 *
 * Nhóm chỉ mọc khi engine khai `localAdj` (xem `ColorPanel`): engine cũ bỏ qua khoá lạ ⇒ lớp câm.
 */
import React from 'react';
import { CircleDashed, Eye, EyeOff, RectangleHorizontal, Trash2 } from 'lucide-react';

import { useT } from '../../lib/i18n';
import { LOP_THANH, lopCoGiaTri, taoLop, tenLop, vaLop } from '../../lib/localAdj';
import type { LocalAdjLayer } from '../../lib/types';
import { useLocalAdjStore } from '../../store/localAdj';
import { Button, IconButton, ListRow, Slider, Switch } from '../ui';
import type { SliderProps } from '../ui';
import { cn } from '../ui/cn';
import type { GroupDef, PanelContext } from './Group';

const RONG: readonly LocalAdjLayer[] = [];

/** Danh sách lớp hiện có — `ctx.get` trả `unknown` cho trường mảng (ParamValue chỉ khai vô hướng). */
function docLop(ctx: PanelContext): readonly LocalAdjLayer[] {
  const v = ctx.get('local.layers') as unknown;
  return Array.isArray(v) ? (v as LocalAdjLayer[]) : RONG;
}

export interface ChinhCucBoOpts {
  /** Dải màu của hai thanh WB — cùng bảng với nhóm Cân bằng trắng (một nguồn, `ColorPanel`). */
  tempRamp: readonly string[];
  tintRamp: readonly string[];
  /** Cách hiện số khẩu của thanh Phơi sáng — hàm `ev` của `ColorPanel`. */
  ev: (v: number) => string;
}

/**
 * Một thanh của lớp — giữ giá trị ĐANG KÉO ở state cục bộ (khuôn `ValueSlider`): `Slider` báo `onCommit` bằng giá
 * trị nó đang cầm, nên thanh phải thấy ngay số vừa kéo chứ không đợi cây params vẽ lại.
 */
function ThanhLop({ value, khiKeo, khiNha, ...rest }: Omit<SliderProps, 'onChange' | 'onCommit' | 'value'> & {
  value: number;
  khiKeo: (v: number) => void;
  khiNha: (v: number) => void;
}) {
  const [local, setLocal] = React.useState<number | null>(null);
  return (
    <Slider
      {...rest}
      value={local ?? value}
      onChange={(v) => {
        setLocal(v);
        khiKeo(v);
      }}
      onCommit={(v) => {
        setLocal(null);
        khiNha(v);
      }}
    />
  );
}

function ThanLop({ ctx, disabled, opts }: { ctx: PanelContext; disabled: boolean; opts: ChinhCucBoOpts }) {
  const t = useT();
  const ds = docLop(ctx);
  const chon = useLocalAdjStore((s) => s.chon);
  const datChon = useLocalAdjStore((s) => s.datChon);
  const lop = ds.find((l) => l.id === chon) ?? null;

  /* Ghi CẢ danh sách (một trường của params) — `drag` khi đang kéo, `commit` khi nhả: một bước undo mỗi cú. */
  const ghi = (next: LocalAdjLayer[], phase: 'drag' | 'commit') => ctx.set('local.layers', next as never, phase);
  const them = (kind: LocalAdjLayer['kind']) => {
    const moi = taoLop(kind, ds);
    ghi([...ds, moi], 'commit');
    datChon(moi.id);
  };
  const va = (id: string, patch: Partial<LocalAdjLayer>, phase: 'drag' | 'commit') => ghi(vaLop(ds, id, patch), phase);

  const tenHien = (id: string) => {
    const { kind, so } = tenLop(ds, id);
    return kind === 'linear' ? t('Linear gradient {n}', { n: so }) : t('Radial gradient {n}', { n: so });
  };

  return (
    <div className="flex flex-col gap-3" data-chinh-cuc-bo="">
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={disabled}
          icon={<RectangleHorizontal />}
          title={t('Add a linear gradient — full effect at the first line, fading out by the second')}
          onClick={() => them('linear')}
        >
          {t('Linear')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={disabled}
          icon={<CircleDashed />}
          title={t('Add a radial gradient — an ellipse with a soft edge; drag its handles on the photo')}
          onClick={() => them('radial')}
        >
          {t('Radial')}
        </Button>
      </div>

      {ds.length === 0 ? (
        <p className="text-label-lc text-ink-soft">
          {t('No local adjustments on this photo yet. Add a gradient, then drag its handles on the photo.')}
        </p>
      ) : (
        <div className="flex flex-col gap-1" role="listbox" aria-label={t('Local adjustments')}>
          {ds.map((l) => (
            <ListRow
              key={l.id}
              role="option"
              aria-selected={l.id === chon}
              data-lop-id={l.id}
              interactive
              selected={l.id === chon}
              className={cn(!l.enabled && 'opacity-60')}
              icon={l.kind === 'linear' ? <RectangleHorizontal className="size-4" /> : <CircleDashed className="size-4" />}
              title={tenHien(l.id)}
              subtitle={lopCoGiaTri(l) ? undefined : t('No change yet')}
              onClick={() => datChon(l.id === chon ? null : l.id)}
              trailing={(
                <span className="flex items-center gap-1">
                  <IconButton
                    variant="ghost"
                    size="sm"
                    disabled={disabled}
                    aria-label={l.enabled ? t('Hide this adjustment') : t('Show this adjustment')}
                    aria-pressed={!l.enabled}
                    onClick={(e) => {
                      e.stopPropagation();
                      va(l.id, { enabled: !l.enabled }, 'commit');
                    }}
                  >
                    {l.enabled ? <Eye /> : <EyeOff />}
                  </IconButton>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    disabled={disabled}
                    aria-label={t('Delete this adjustment')}
                    onClick={(e) => {
                      e.stopPropagation();
                      ghi(ds.filter((x) => x.id !== l.id), 'commit');
                      if (chon === l.id) datChon(null);
                    }}
                  >
                    <Trash2 />
                  </IconButton>
                </span>
              )}
            />
          ))}
        </div>
      )}

      {lop ? (
        <div className="flex flex-col gap-3" data-lop-chon={lop.id}>
          {LOP_THANH.map((th) => (
            <ThanhLop
              key={`${lop.id}:${th.key}`}
              kind="bipolar"
              label={t(th.label)}
              aria-label={t(th.label)}
              disabled={disabled}
              min={th.min}
              max={th.max}
              step={th.step}
              value={Number(lop[th.key]) || 0}
              format={th.key === 'exposure' ? opts.ev : undefined}
              ramp={th.key === 'temperature' ? opts.tempRamp : th.key === 'tint' ? opts.tintRamp : undefined}
              khiKeo={(v) => va(lop.id, { [th.key]: v }, 'drag')}
              khiNha={(v) => va(lop.id, { [th.key]: v }, 'commit')}
            />
          ))}
          {lop.kind === 'radial' ? (
            <>
              <ThanhLop
                key={`${lop.id}:feather`}
                kind="unipolar"
                label={t('Feather')}
                aria-label={t('Feather')}
                disabled={disabled}
                value={lop.feather}
                khiKeo={(v) => va(lop.id, { feather: v }, 'drag')}
                khiNha={(v) => va(lop.id, { feather: v }, 'commit')}
              />
              <ThanhLop
                key={`${lop.id}:angle`}
                kind="bipolar"
                label={t('Angle')}
                aria-label={t('Angle')}
                disabled={disabled}
                min={-180}
                max={180}
                step={1}
                value={lop.angle}
                format={(v) => `${Math.round(v)}°`}
                khiKeo={(v) => va(lop.id, { angle: v }, 'drag')}
                khiNha={(v) => va(lop.id, { angle: v }, 'commit')}
              />
            </>
          ) : null}
          <Switch
            on={lop.invert}
            role="switch"
            aria-checked={lop.invert}
            tabIndex={disabled ? -1 : 0}
            name={t('Invert')}
            title={lop.kind === 'radial'
              ? t('Apply outside the ellipse instead of inside')
              : t('Apply on the far side of the gradient instead')}
            className={disabled ? 'w-full justify-between opacity-50' : 'w-full cursor-pointer justify-between'}
            onClick={() => {
              if (!disabled) va(lop.id, { invert: !lop.invert }, 'commit');
            }}
            onKeyDown={(event) => {
              if (disabled) return;
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                va(lop.id, { invert: !lop.invert }, 'commit');
              }
            }}
          />
          <ThanhLop
            key={`${lop.id}:luma_min`}
            kind="unipolar"
            label={t('Luminance low')}
            aria-label={t('Luminance low')}
            disabled={disabled}
            min={0}
            max={100}
            step={1}
            value={Number(lop.luma_min) || 0}
            khiKeo={(v) => va(lop.id, { luma_min: Math.min(v, Number(lop.luma_max ?? 100)) }, 'drag')}
            khiNha={(v) => va(lop.id, { luma_min: Math.min(v, Number(lop.luma_max ?? 100)) }, 'commit')}
          />
          <ThanhLop
            key={`${lop.id}:luma_max`}
            kind="unipolar"
            label={t('Luminance high')}
            aria-label={t('Luminance high')}
            disabled={disabled}
            min={0}
            max={100}
            step={1}
            value={lop.luma_max ?? 100}
            khiKeo={(v) => va(lop.id, { luma_max: Math.max(v, Number(lop.luma_min) || 0) }, 'drag')}
            khiNha={(v) => va(lop.id, { luma_max: Math.max(v, Number(lop.luma_min) || 0) }, 'commit')}
          />
          {(Number(lop.luma_min) || 0) > 0 || (lop.luma_max ?? 100) < 100 ? (
            <ThanhLop
              key={`${lop.id}:luma_smooth`}
              kind="unipolar"
              label={t('Range smoothness')}
              aria-label={t('Range smoothness')}
              disabled={disabled}
              min={0}
              max={50}
              step={1}
              value={lop.luma_smooth ?? 15}
              khiKeo={(v) => va(lop.id, { luma_smooth: v }, 'drag')}
              khiNha={(v) => va(lop.id, { luma_smooth: v }, 'commit')}
            />
          ) : null}
        </div>
      ) : ds.length ? (
        <p className="text-label-lc text-ink-soft">{t('Pick an adjustment to edit its sliders and show its handles.')}</p>
      ) : null}
    </div>
  );
}

/**
 * Nhóm khai báo được — `GroupList` dựng. Không có thanh `path` nào nên nút Đặt lại của nhóm không có gì để đặt lại:
 * xoá lớp là việc của nút thùng rác từng lớp (xoá cả chồng bằng một cú bấm là mất việc tay quá dễ). Đóng sẵn.
 */
export function taoNhomChinhCucBo(opts: ChinhCucBoOpts): GroupDef {
  return {
    id: 'color.localadj',
    title: 'Local Adjustments',
    defaultOpen: false,
    info: 'Linear and radial gradients, each with its own Exposure, Temp, Tint and Saturation. Darken a sky or floor with a gradient, brighten a face or warm a backdrop with an ellipse. Saved with this photo only — not with presets. Drags show the sharp frame after you let go.',
    rows: [
      {
        kind: 'custom',
        id: 'color.localadj.list',
        render: (ctx, disabled) => <ThanLop ctx={ctx} disabled={disabled} opts={opts} />,
      },
    ],
  };
}
