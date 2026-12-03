/**
 * CHẤM VẬT TRÊN KHUNG XEM (HM-AI-15 ≡ HM-FC-29) — lớp nhận cú bấm khi clip ĐANG CHỌN mang mặt nạ «Vật» và đang ở
 * chế độ chấm (`store/tachNguoi.ts` › `dangCham`), clip nằm dưới đầu phát.
 *
 *   · bấm ⇒ điểm DƯƠNG (vật) · ⌥-bấm ⇒ điểm ÂM (không phải vật) · bấm trúng một điểm ⇒ xoá nó (`chamDiemVat`);
 *   · điểm luôn ghi ở MỐC LƯỚI 10/s gần đầu phát (`giayLuoiVat`) — đúng khung engine sẽ nhắc; bấm ở khung khác là
 *     chấm lại từ khung ấy;
 *   · mỗi cú chấm là MỘT bước undo, ghi gợi ý mới VÀ gỡ chuỗi cũ cùng lúc (luật chuỗi ↔ gợi ý của `core/matNaVat.ts`);
 *   · sau mỗi cú chấm, hỏi engine MẶT NẠ CỦA CHÍNH KHUNG ẤY (`POST /mat-na-vat/khung`, ~0,7 s lần đầu, ~15 ms lần
 *     sau) và phủ nó lên khung (màu thương hiệu, nửa trong) — người dựng thấy mình đã chọn đúng vật TRƯỚC khi bấm
 *     «Bám theo» (vài phút). Engine dùng cùng khung/nhúng/luật cho mẫu đầu của lượt bám.
 *
 * Toạ độ: `rect` là CHÍNH `frameRect` mà canvas tô tấm che theo; mọi số ghi xuống là tỉ lệ 0…1 của khung media.
 * DOM chứ không canvas — cùng lẽ `TayNamMatNaTuDo`: gate jsdom bấm được, và nó KHÔNG BAO GIỜ vào file ra.
 */
import React from 'react';

import { useT } from '../../lib/i18n';
import type { MatNa } from '../core/matNa';
import { chamDiemVat, digestGoiYVat, giayLuoiVat } from '../core/matNaVat';
import type { HopVe } from '../core/matNaTuDo';
import { xemKhungVatQuaEngine, type KetQuaXemKhungVat } from '../engine/maskTracking';
import { duongNguonCua } from '../services/kenBurns';
import { useStore } from '../store/useStore';
import type { VideoSegment } from '../types';

/** Bấm cách một điểm trong chừng này px (sân khấu) là «xoá điểm ấy». */
const VUNG_BAM_DIEM = 10;
/** Chờ chừng này sau cú chấm cuối rồi mới hỏi engine (chấm liền tay ba điểm = một lượt encoder, không ba). */
const CHO_XEM_MS = 120;

export function ChamDiemVat({
  clip,
  matNa,
  rect,
  stagePoint,
  giayNguon,
  xemKhung = xemKhungVatQuaEngine,
}: {
  clip: VideoSegment;
  matNa: MatNa;
  rect: HopVe;
  stagePoint: (clientX: number, clientY: number) => { x: number; y: number } | null;
  /** Giây NGUỒN dưới đầu phát (`giayNguonTaiThuoc`). */
  giayNguon: number;
  xemKhung?: typeof xemKhungVatQuaEngine;
}): React.ReactElement | null {
  const t = useT();
  const setSegmentMatNa = useStore((s) => s.setSegmentMatNa);
  const beginHistoryTransaction = useStore((s) => s.beginHistoryTransaction);
  const endHistoryTransaction = useStore((s) => s.endHistoryTransaction);
  const goiY = matNa.goiY;
  const giayDay = giayLuoiVat(clip.startTime, giayNguon);
  const cungKhung = !!goiY && Math.abs(goiY.giay - giayDay) < 1e-3;
  const khoaXem = goiY && cungKhung ? digestGoiYVat(goiY) : '';
  const [xem, datXem] = React.useState<{ khoa: string; kq: KetQuaXemKhungVat | null }>({ khoa: '', kq: null });

  React.useEffect(() => {
    if (!khoaXem || !goiY) return;
    const path = duongNguonCua(clip);
    if (!path) return;
    let song = true;
    const hen = setTimeout(() => {
      void xemKhung(path, clip.startTime, goiY).then((kq) => {
        if (song) datXem({ khoa: khoaXem, kq });
      });
    }, CHO_XEM_MS);
    return () => {
      song = false;
      clearTimeout(hen);
    };
    // `goiY` đổi ⇔ `khoaXem` đổi — khoá là chuỗi ký tự, không đổi danh tính mỗi lần vẽ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [khoaXem, clip.id, clip.startTime, xemKhung]);

  if (rect.width <= 0 || rect.height <= 0) return null;

  const cham = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const p = stagePoint(e.clientX, e.clientY);
    if (!p) return;
    const x = (p.x - rect.x) / rect.width;
    const y = (p.y - rect.y) / rect.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    const banKinh = VUNG_BAM_DIEM / Math.max(1, Math.min(rect.width, rect.height));
    const moi = chamDiemVat(goiY, giayDay, x, y, e.altKey, banKinh);
    if (moi === goiY || (!moi && !goiY)) return;
    const { chuoi: _chuoi, goiY: _goiY, ...khung } = matNa;
    /* Giao dịch riêng cho MỖI cú chấm: `setSegmentMatNa` gộp mọi lượt ghi cùng thẻ trong 900 ms (dành cho kéo
       thanh trượt) — ba cú chấm liền tay mà thành một bước ⌘Z là mất cả ba điểm một lúc. */
    beginHistoryTransaction('Clip mask');
    setSegmentMatNa(clip.id, moi ? { ...khung, goiY: moi } : khung);
    endHistoryTransaction();
  };

  const xemDung = xem.khoa === khoaXem ? xem.kq : null;
  const dangXem = !!khoaXem && xem.khoa !== khoaXem;
  return (
    <div
      data-cham-diem-vat={clip.id}
      role="application"
      aria-label={t('Pick the object: click to add a point, Option-click for what is not the object')}
      onPointerDown={cham}
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute z-20"
      style={{ left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px`, cursor: 'crosshair' }}
    >
      {xemDung?.ok ? (
        <div
          data-cham-diem-vat-xem
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-brand opacity-50"
          style={{
            maskImage: `url("${xemDung.anh}")`,
            WebkitMaskImage: `url("${xemDung.anh}")`,
            maskSize: '100% 100%',
            WebkitMaskSize: '100% 100%',
          }}
        />
      ) : null}
      {goiY?.diem.map(([dx, dy], i) => (
        <div
          key={`${i}:${dx}:${dy}`}
          data-diem-vat={i}
          data-nhan={goiY.nhan[i]}
          aria-hidden
          className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-flat ${
            goiY.nhan[i] ? 'border-surface bg-brand' : 'border-surface bg-danger'
          } ${cungKhung ? '' : 'opacity-40'}`}
          style={{ left: `${dx * 100}%`, top: `${dy * 100}%`, width: '12px', height: '12px' }}
        />
      ))}
      {dangXem || (xemDung && !xemDung.ok) || (goiY && !cungKhung) ? (
        <p
          data-cham-diem-vat-loi={xemDung && !xemDung.ok ? '1' : undefined}
          role="status"
          className="pointer-events-none absolute bottom-2 left-1/2 max-w-[90%] -translate-x-1/2 rounded-control bg-surface px-2 py-1 text-caption text-ink-soft shadow-flat"
        >
          {goiY && !cungKhung
            ? t('The points are on the frame at {time} — clicking here starts over on this frame.', {
                time: `${(Math.round((goiY.giay - clip.startTime) * 10) / 10).toFixed(1)} s`,
              })
            : dangXem
              ? t('Finding the object in this frame…')
              : t('Could not preview the object: {error}', {
                  error: xemDung && !xemDung.ok ? xemDung.chiTiet || xemDung.lyDo : '',
                })}
        </p>
      ) : null}
    </div>
  );
}
