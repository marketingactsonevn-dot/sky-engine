/**
 * KHE «HIGHLIGHT» CỦA CỘT PHẢI — bảng THAM SỐ CHỈNH ĐƯỢC của lượt dựng (chuẩn hoá 04/09).
 *
 * HỢP ĐỒNG (giống `BangWatermark.tsx`): export ĐÚNG MỘT component tên `BangHighlight`, KHÔNG
 * NHẬN PROP; render trong `<aside>` cuộn dọc rộng 200–600 px; chỉ mount khi `highlightMo`.
 *
 * TRƯỚC 04/09 nó là ô CHỈ ĐỌC (tư liệu + tổng dài). Nay sáu tham số sâu của lượt dựng — BPM gõ tay,
 * lệch pha, độ dài đích, âm lượng bed, hai fade — sửa được NGAY TẠI ĐÂY, ghi qua
 * `ghiThamSoHighlight` (cùng cửa mà Config Hub dùng) và dải `HighlightBar` SUBSCRIBE qua
 * `useThamSoHighlight` — nên không có bộ số thứ hai nào để lệch. Con số tư liệu vẫn ở lại trên
 * dải chỉ số: nó là thứ lượt dựng sắp ăn vào.
 *
 * File export ĐÚNG MỘT giá trị runtime (§I-bis-2 — Fast Refresh).
 */
import { useMemo } from 'react';
import { Card, Field, Input, SectionLabel, Select, Slider } from './ui';
import { DaiChiSo } from './DaiChiSo';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import { segmentDuration } from '../core/segmentQueries';
import { formatDuration } from '../core/timecode';
import {
  ghiThamSoHighlight,
  useThamSoHighlight,
  type DoDaiDichHL,
  type ThamSoHighlight,
} from '../services/highlightSettings';

/** Đọc một ô số: chữ rỗng / không phải số ⇒ `null` (không ghi), còn lại là số hữu hạn. */
function docSo(chu: string): number | null {
  if (chu.trim() === '') return null;
  const so = Number(chu.replace(',', '.'));
  return Number.isFinite(so) ? so : null;
}

export function BangHighlight() {
  const t = useT();
  /* Tham chiếu sẵn có trong store, không dựng mảng mới — luật `check:selectors`. */
  const segments = useStore((s) => s.segments);
  const selectedIds = useStore((s) => s.selectedSegmentIds);
  const ts = useThamSoHighlight();

  const tuLieu = useMemo(() => {
    const clips = segments.filter((s) => !s.isSource);
    const chon = selectedIds.length > 0 ? clips.filter((s) => selectedIds.includes(s.id)) : clips;
    let tong = 0;
    for (const c of chon) tong += segmentDuration(c);
    return { soClip: clips.length, soChon: chon.length, tong, theoVungChon: selectedIds.length > 0 };
  }, [segments, selectedIds]);

  /** Ghi một trường; các trường khác giữ nguyên bản đang sống. */
  const ghi = <K extends keyof ThamSoHighlight>(k: K, v: ThamSoHighlight[K]) =>
    ghiThamSoHighlight({ ...ts, [k]: v });
  /** Ô số: chỉ ghi khi có số, và không ghi số âm cho những ô vật lý không âm. */
  const ghiSo = (k: 'bpmTay' | 'phaTay' | 'doDaiTuyChinh' | 'fadeVao' | 'fadeRa', chu: string) => {
    const so = docSo(chu);
    if (so === null) return;
    ghi(k, k === 'phaTay' ? so : Math.max(0, so));
  };

  return (
    <Card
      padding="sm"
      className="bg-transparent shadow-none"
      /* Tiêu đề = PHẠM VI đang ăn (danh tính của lượt dựng) — nhãn đầu cột đã in «Highlight». */
      title={tuLieu.theoVungChon ? t('Selected clips') : t('Whole timeline')}
      subtitle={
        tuLieu.theoVungChon
          ? t('The build eats only what is selected on the track')
          : t('Nothing is selected, so the build eats the whole track')
      }
    >
      <div className="flex flex-col gap-4">
        <DaiChiSo
          o={[
            { nhan: t('clips in'), giaTri: tuLieu.soChon, tone: tuLieu.soChon > 0 ? 'blue' : 'muted' },
            {
              nhan: t('material length'),
              giaTri: formatDuration(tuLieu.tong),
              tone: tuLieu.soChon > 0 ? 'blue' : 'muted',
            },
            { nhan: t('on track'), giaTri: tuLieu.soClip, tone: tuLieu.soClip > 0 ? 'default' : 'muted' },
          ]}
        />

        {/* ── THAM SỐ DỰNG — cùng sáu ô của Config Hub, cùng cửa ghi ─────────────────────── */}
        <section className="flex flex-col gap-2">
          <SectionLabel info={t('The same settings as the Config Hub; changes apply to the next build and are remembered on this Mac.')}>
            {t('Build settings')}
          </SectionLabel>
          <Field label={t('Target length')} htmlFor="hl-side-dai">
            <Select
              id="hl-side-dai"
              size="sm"
              value={ts.doDaiDich}
              onChange={(e) => ghi('doDaiDich', e.target.value as DoDaiDichHL)}
            >
              <option value="15">15s</option>
              <option value="30">30s</option>
              <option value="60">60s</option>
              <option value="90">90s</option>
              <option value="nhac">{t('Music range')}</option>
              <option value="tuyChinh">{t('Custom')}</option>
            </Select>
          </Field>
          {ts.doDaiDich === 'tuyChinh' ? (
            <Field label={t('Seconds')} htmlFor="hl-side-tuychinh">
              <Input
                id="hl-side-tuychinh"
                size="sm"
                mono
                type="number"
                min={3}
                max={3600}
                step={1}
                defaultValue={ts.doDaiTuyChinh}
                onBlur={(e) => ghiSo('doDaiTuyChinh', e.target.value)}
              />
            </Field>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <Field
              label={t('BPM by hand')}
              htmlFor="hl-side-bpm"
              info={t('0 lets the app detect the beat. Type a number when the detector gets a rubato or tempo-change track wrong.')}
            >
              <Input
                id="hl-side-bpm"
                size="sm"
                mono
                type="number"
                min={0}
                step={1}
                key={`bpm-${ts.bpmTay}`}
                defaultValue={ts.bpmTay}
                onBlur={(e) => ghiSo('bpmTay', e.target.value)}
              />
            </Field>
            <Field label={t('Beat offset (s)')} htmlFor="hl-side-pha">
              <Input
                id="hl-side-pha"
                size="sm"
                mono
                type="number"
                step={0.05}
                key={`pha-${ts.phaTay}`}
                defaultValue={ts.phaTay}
                onBlur={(e) => ghiSo('phaTay', e.target.value)}
              />
            </Field>
          </div>
          <Slider
            label={t('Music volume')}
            value={Math.round(ts.amLuong * 100)}
            format={(v) => `${v}%`}
            onChange={(v) => ghi('amLuong', v / 100)}
          />
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('Fade in')} htmlFor="hl-side-fadein">
              <Input
                id="hl-side-fadein"
                size="sm"
                mono
                type="number"
                min={0}
                step={0.25}
                key={`fi-${ts.fadeVao}`}
                defaultValue={ts.fadeVao}
                onBlur={(e) => ghiSo('fadeVao', e.target.value)}
              />
            </Field>
            <Field label={t('Fade out')} htmlFor="hl-side-fadeout">
              <Input
                id="hl-side-fadeout"
                size="sm"
                mono
                type="number"
                min={0}
                step={0.25}
                key={`fo-${ts.fadeRa}`}
                defaultValue={ts.fadeRa}
                onBlur={(e) => ghiSo('fadeRa', e.target.value)}
              />
            </Field>
          </div>
        </section>
      </div>
    </Card>
  );
}
