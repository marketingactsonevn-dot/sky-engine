/**
 * BẢN XEM TRƯỚC «SẼ CỘNG GÌ» (HM-RT-15) — một dòng chữ nhỏ: «Exposure +0,3 · Temp +12 ·
 * +3 thanh · 1 mục gán».
 *
 * Hai chỗ đọc nó: hộp Chép (khi chọn «Cộng thêm») và dòng «Dán cộng thêm» của menu chuột phải dải
 * phim. Một component cho cả hai để hai nơi không bao giờ nói hai con số khác nhau về cùng một bảng
 * chép. Số liệu đến từ `tomTatCong` (`lib/danCong.ts`) — CÙNG hàm đi lá mà phép dán dùng.
 *
 * Chỉ bày BỐN thanh đầu: dòng này là để nhận ra «đúng bảng chép mình định dán chưa», không phải để
 * đọc lại cả tab. Con số còn lại vẫn nói ra («+3 thanh») — giấu đi là để người ta tưởng chỉ có bốn.
 */
import React from 'react';
import { useT } from '../lib/i18n';
import { tomTatCong } from '../lib/danCong';
import type { EditClipboard } from '../lib/editClipboard';
import { cn } from './ui/cn';

const TOI_DA = 4;

/** `+0.3` / `−12` — dấu trừ thật (U+2212) như ô số của thanh bipolar; tối đa hai chữ số lẻ. */
function dinhDang(delta: number): string {
  const v = Math.round(Math.abs(delta) * 100) / 100;
  return `${delta > 0 ? '+' : '−'}${v}`;
}

/** Tên trường khi panel dựng nhãn bằng biểu thức: `calibration.red_hue` → `red hue`. */
function tenTho(path: string): string {
  return path.slice(path.lastIndexOf('.') + 1).replace(/_/g, ' ');
}

export function DongTomTatCong({ clip, className }: { clip: EditClipboard; className?: string }) {
  const t = useT();
  const tt = React.useMemo(() => tomTatCong(clip), [clip]);
  if (tt.cong.length === 0 && tt.gan === 0) {
    return <p className={cn('text-caption text-ink-soft', className)}>{t('Nothing to add — every copied slider is at its default.')}</p>;
  }
  const dau = tt.cong.slice(0, TOI_DA).map((d) => `${d.nhan ? t(d.nhan) : tenTho(d.path)} ${dinhDang(d.delta)}`);
  const con = tt.cong.length - dau.length;
  if (con > 0) dau.push(t('+{n} sliders', { n: con }));
  if (tt.gan > 0) dau.push(tt.gan === 1 ? t('1 setting set') : t('{n} settings set', { n: tt.gan }));
  return (
    <p className={cn('text-caption tabular-nums text-ink-soft', className)} title={dau.join(' · ')}>
      {dau.join(' · ')}
    </p>
  );
}
