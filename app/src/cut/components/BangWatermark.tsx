/**
 * KHE «WATERMARK» CỦA CỘT PHẢI — bảng THAM SỐ CHỈNH ĐƯỢC của lượt xoá (chuẩn hoá 04/09).
 *
 * HỢP ĐỒNG — ba điều, không hơn:
 *   1. Export ĐÚNG MỘT component tên `BangWatermark`, KHÔNG NHẬN PROP. `CutWorkspace` cắm nó
 *      bằng đúng ba thứ đó và không biết gì thêm về watermark.
 *   2. Render trong một `<aside>` cuộn dọc, bề ngang 200–600 px kéo được: không bề ngang cứng.
 *   3. CHỈ mount khi `useCongCu.watermarkMo === true`; cột gập lại là component này unmount.
 *
 * TRƯỚC 04/09 nó CHỈ ĐỌC (đọc một lần lúc mount) với lời hứa «cửa ghi ở Config Hub». Nay nó là
 * cửa ghi thứ hai — nhưng KHÔNG phải bộ số thứ hai: `ghiThamSoWatermark` là cùng một cửa Config
 * Hub dùng, và `WatermarkStage` SUBSCRIBE qua `useThamSoWatermark`, nên đổi độ mạnh ở đây là lượt
 * xoá kế tiếp ăn đúng số ấy. Số mục đang chạy vẫn ở lại dải chỉ số: lô sống trong Rust lâu hơn
 * khung duyệt, đây là chỗ duy nhất nói ra điều đó khi khung đã đóng.
 *
 * File export ĐÚNG MỘT giá trị runtime (§I-bis-2 — Fast Refresh).
 */
import { Loader2 } from 'lucide-react';
import { Card, Chip, Disclosure, Field, Input, SectionLabel, SegmentedControl, SettingRow, Slider } from './ui';
import { DaiChiSo } from './DaiChiSo';
import { useT } from '../../lib/i18n';
import { useCongCu } from '../store/congCu';
import { ghiThamSoWatermark, useThamSoWatermark } from '../services/watermarkSettings';
import type { ThamSoWatermark } from '../core/watermark';

/** Đọc một ô số nguyên không âm: chữ rỗng / không phải số ⇒ `null` (không ghi). */
function docSoNguyen(chu: string): number | null {
  if (chu.trim() === '') return null;
  const so = Math.round(Number(chu));
  return Number.isFinite(so) ? Math.max(0, so) : null;
}

export function BangWatermark() {
  const t = useT();
  const dangChay = useCongCu((s) => s.watermarkDangChay);
  const ts = useThamSoWatermark();

  const ghiXoa = (va: Partial<ThamSoWatermark['xoa']>) =>
    ghiThamSoWatermark({ ...ts, xoa: { ...ts.xoa, ...va } });
  const ghiDo = (va: Partial<ThamSoWatermark['do']>) =>
    ghiThamSoWatermark({ ...ts, do: { ...ts.do, ...va } });

  /* TIÊU ĐỀ VIẾT THƯỜNG — `text-title` mang tracking âm; một chuỗi CAPS đặt vào đó là «caps set
     solid». Danh tính của bộ số này là CÁCH XOÁ đang có hiệu lực. */
  const cachXoa = ts.xoa.method === 'fast' ? t('Fast pass') : t('Quality pass');

  return (
    <Card
      padding="sm"
      className="bg-transparent shadow-none"
      title={cachXoa}
      subtitle={t('Applies to the next scan and clean; remembered on this Mac')}
      actions={
        dangChay > 0 ? (
          <Chip tone="blue" shape="square">
            <Loader2 className="mr-1 inline size-3 animate-spin" />
            {dangChay}
          </Chip>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        <DaiChiSo
          o={[
            { nhan: t('clips running'), giaTri: dangChay, tone: dangChay > 0 ? 'blue' : 'muted' },
            { nhan: t('strength'), giaTri: ts.xoa.strength },
          ]}
        />

        {/* ── CÁCH XOÁ — năm ô quyết định chất lượng bản sạch ────────────────────────────── */}
        <section className="flex flex-col gap-2">
          <SectionLabel info={t('The same settings as the Config Hub. Strength is how hard the patch is blended; padding and feather widen and soften its edge.')}>
            {t('Clean settings')}
          </SectionLabel>
          <Field label={t('Method')}>
            <SegmentedControl<ThamSoWatermark['xoa']['method']>
              size="sm"
              fullWidth
              value={ts.xoa.method}
              options={[
                { value: 'fast', label: t('Fast pass') },
                { value: 'quality', label: t('Quality pass') },
              ]}
              onChange={(v) => ghiXoa({ method: v })}
            />
          </Field>
          <Slider
            label={t('Strength')}
            value={ts.xoa.strength}
            min={1}
            max={100}
            step={1}
            onChange={(v) => ghiXoa({ strength: v })}
          />
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('Padding (px)')} htmlFor="wm-side-padding">
              <Input
                id="wm-side-padding"
                size="sm"
                mono
                type="number"
                min={0}
                step={1}
                key={`pad-${ts.xoa.paddingPx}`}
                defaultValue={ts.xoa.paddingPx}
                onBlur={(e) => {
                  const so = docSoNguyen(e.target.value);
                  if (so !== null) ghiXoa({ paddingPx: so });
                }}
              />
            </Field>
            <Field label={t('Feather (px)')} htmlFor="wm-side-feather">
              <Input
                id="wm-side-feather"
                size="sm"
                mono
                type="number"
                min={0}
                step={1}
                key={`fea-${ts.xoa.featherPx}`}
                defaultValue={ts.xoa.featherPx}
                onBlur={(e) => {
                  const so = docSoNguyen(e.target.value);
                  if (so !== null) ghiXoa({ featherPx: so });
                }}
              />
            </Field>
          </div>
          <SettingRow
            label={t('Keep audio')}
            note={t('Off writes a silent clip')}
            on={ts.xoa.keepAudio}
            onToggle={() => ghiXoa({ keepAudio: !ts.xoa.keepAudio })}
          />
        </section>

        {/* ── NÂNG CAO — tham số DÒ, ít chạm; summary nêu giá trị chính để không phải mở ra ── */}
        <Disclosure
          summary={t('Advanced · sensitivity {sensitivity} · {frames} frames', {
            sensitivity: ts.do.sensitivity,
            frames: ts.do.sampleFrames,
          })}
        >
          <div className="flex flex-col gap-2 pt-1">
            <Slider
              label={t('Sensitivity')}
              value={ts.do.sensitivity}
              min={1}
              max={100}
              step={1}
              onChange={(v) => ghiDo({ sensitivity: v })}
            />
            <Field label={t('Frames sampled')} htmlFor="wm-side-frames">
              <Input
                id="wm-side-frames"
                size="sm"
                mono
                type="number"
                min={1}
                step={1}
                key={`fr-${ts.do.sampleFrames}`}
                defaultValue={ts.do.sampleFrames}
                onBlur={(e) => {
                  const so = docSoNguyen(e.target.value);
                  if (so !== null && so > 0) ghiDo({ sampleFrames: so });
                }}
              />
            </Field>
          </div>
        </Disclosure>
      </div>
    </Card>
  );
}
