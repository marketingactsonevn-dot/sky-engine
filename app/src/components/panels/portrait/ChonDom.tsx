/**
 * HÀNG «SPOT MARKERS» của nhóm «Blemish Removal» (SPOT-01, 18/09) — file RIÊNG, mount bằng MỘT
 * hàng `custom` trong `PortraitPanel` (cùng bài `TocLongMi`).
 *
 * HAI THỨ KHÁC LOẠI TRÊN MỘT HÀNG, cố ý tách rõ:
 *   · NÚT «Spot markers» — công cụ SOI: bật là `ChonDomOverlay` vẽ dấu lên ảnh. Trạng thái phiên
 *     (`useChonDomStore`), không vào params / preset / undo.
 *   · CON SỐ + nút «Remove all again» — đọc/ghi `params.blemish.spots_off`, thứ DUY NHẤT của tính
 *     năng này nằm trong recipe. Nó đi theo ẢNH (không theo preset, không theo «Đặt lại tab» —
 *     xem `SECTION_SCOPE.portrait`), nên hàng này tự mang nút trả về mặc định của riêng nó.
 *
 * Nút tắt khi «Freckles & Acne» = 0: lúc ấy engine không xoá đốm nào, dấu «sẽ bị xoá» là nói dối
 * — cùng luật với hai thanh con Acne/Freckles của chính nhóm này. Đốm đã giữ thì vẫn nằm nguyên
 * trong recipe và có hiệu lực lại ngay khi kéo thanh lên.
 *
 * CHỮ: tên nút · con số · nút hành động. Lời giảng nằm ở `title` (gate `check:chu`).
 */
import React from 'react';

import type { PanelContext } from '../Group';
import { cn } from '../../ui/cn';
import { bangDom, tachLoaiTru } from '../../../lib/chonDom';
import { useT } from '../../../lib/i18n';
import { batLopDau, xoaHetLoaiTru } from '../../../store/chonDomChot';
import { useChonDomStore } from '../../../store/useChonDomStore';
import { useStore } from '../../../store/useStore';

export function HangChonDom({ ctx, disabled }: { ctx: PanelContext; disabled: boolean }) {
  const t = useT();
  const bat = useChonDomStore((s) => s.bat);

  /* BẢN TRẢ VỀ PHẢI THUỘC VỀ ĐÚNG ẢNH ĐANG MỞ — store giữ sẵn `anh` cho đúng việc này.
     Lớp dấu trên khung xem tự gác bằng `shown.key === cacheKey`, còn HÀNG NÀY thì không, mà nó
     sống lâu hơn lớp dấu: panel Chân dung vẫn hiện khi chế độ xem là before/split/ab, khi đang
     cắt, khi ảnh là canvas — những lúc `ChonDomOverlay` KHÔNG mount nên không ai hỏi lại và
     không ai dọn. Không gác thì sau cú đổi ảnh, hàng này ghép ứng viên của ảnh CŨ với loại trừ
     của ảnh MỚI: mọi loại trừ của ảnh mới rơi «mồ côi» và hàng báo «n cần xem lại» — báo động
     giả trên một ảnh chẳng có gì sai. `dangDo`/`loi` gác cùng một cửa, cùng một lý do. */
  const path = useStore((s) => (s.photoId ? s.photos[s.photoId]?.path ?? null : null));
  const cungAnh = useChonDomStore((s) => s.anh !== null && s.anh === path);
  const ketQua = useChonDomStore((s) => s.ketQua);
  const dangDo = useChonDomStore((s) => s.dangDo);
  const loi = useChonDomStore((s) => s.loi);
  const kq = cungAnh ? ketQua : null;
  const dangDoAnhNay = cungAnh && dangDo;
  const loiAnhNay = cungAnh ? loi : null;

  const amount = Number(ctx.get('blemish.blemish_amount')) || 0;
  const flat = ctx.get('blemish.spots_off') as unknown as readonly number[];
  const acne = Number(ctx.get('blemish.acne_weight')) || 0;
  const freckle = Number(ctx.get('blemish.freckle_weight')) || 0;
  const moles = ctx.get('blemish.remove_moles') === true;
  const cam = disabled || amount <= 0;

  /* Thanh về 0 thì lớp dấu tắt theo — không để một lớp «sẽ bị xoá» treo trên ảnh không xoá gì. */
  React.useEffect(() => {
    if (bat && amount <= 0) batLopDau(false);
  }, [bat, amount]);

  const soGiu = tachLoaiTru(flat).length;
  const bang = React.useMemo(
    () => (kq
      ? bangDom(kq.spots, flat, { acne_weight: acne, freckle_weight: freckle, remove_moles: moles },
        kq.w, kq.h)
      : null),
    [kq, flat, acne, freckle, moles],
  );
  const soXoa = bang ? bang.trangThai.filter((x) => x === 'remove').length : 0;
  const soXemLai = bang ? bang.moCoi.length : 0;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          aria-pressed={bat}
          disabled={cam}
          title={cam && !disabled
            ? t('Raise Freckles & Acne above 0 first — with the slider at 0 nothing is removed, so there is nothing to pick.')
            : t('Show every spot the detector found. Click a marker to keep that one spot; click again to remove it as before. A spot you keep stays kept when you change the strength, switch photos, reload or export.')}
          onClick={() => batLopDau(!bat)}
          className={cn(
            'inline-flex h-7 items-center gap-1.5 rounded-control border px-2.5 text-caption transition-colors',
            bat ? 'border-brand/60 bg-brand/15 text-ink' : 'border-hairline bg-surface text-ink-soft hover:text-ink',
            cam && 'cursor-not-allowed opacity-50',
          )}
        >
          <span className="size-2 shrink-0 rounded-full border border-current" aria-hidden="true" />
          {t('Spot markers')}
        </button>
        {soGiu > 0 ? (
          <button
            type="button"
            disabled={disabled}
            title={t('Forget every spot you kept by hand on this photo — the detector’s full list is removed again. One undo step.')}
            onClick={() => xoaHetLoaiTru()}
            className="inline-flex h-7 items-center rounded-control px-2 text-caption text-ink-soft hover:text-ink"
          >
            {t('Remove all again')}
          </button>
        ) : null}
      </div>
      {bat || soGiu > 0 ? (
        <p className="text-mono text-caption text-ink-mute" aria-live="polite">
          {bat && dangDoAnhNay && !kq ? t('Measuring…')
            : bat && loiAnhNay ? t('Spot list request failed')
              : bat && kq && kq.faces === 0 ? t('No face found')
                : [
                  bat && bang ? t('{n} to remove', { n: soXoa }) : null,
                  t('{n} kept by hand', { n: soGiu }),
                  bat && soXemLai > 0 ? t('{n} to review', { n: soXemLai }) : null,
                ].filter(Boolean).join(' · ')}
        </p>
      ) : null}
    </div>
  );
}
