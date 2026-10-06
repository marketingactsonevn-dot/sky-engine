/**
 * LỚP DẤU ĐIỂM ĐO MÀU TRÊN KHUNG XEM (HM-RT-02) — vòng đánh số 1…4 đặt đúng ô vuông mà bảng
 * scope lấy trung bình; bấm để đặt (khi nút ⌖ của bảng đang lõm), kéo để dời. KHÔNG đọc pixel nào:
 * số đo nằm ở bảng scope (`Scopes.tsx`), lớp này chỉ là tay nắm của toạ độ.
 *
 * TẮT LÀ KHÔNG CÓ GÌ. Chỉ hiện khi CÓ bảng scope đang mở (`soNguoiDo > 0`) và có điểm / đang đặt ⇒
 * ngoài tab Màu, hoặc bảng đóng, cổng trả `null`: 0 phần tử, 0 listener.
 *
 * CÙNG HỘP HÌNH HỌC VỚI `SpotOverlay` (`left/top/drawW/drawH`, NGOÀI `scale()` — nét 1,5 px là
 * 1,5 px ở mọi mức phóng), toạ độ lưu theo tỉ lệ 0…1 của tấm đang hiện: đúng hệ mà bảng scope đọc
 * `afterUrl`, nên vòng trên màn và ô được đo là MỘT chỗ ở mọi mức zoom / pan. Bán kính vòng = nửa cạnh
 * ô `CO_DIEM_DO` quy ra pixel màn (sàn 6 px để còn nắm được khi thu nhỏ).
 *
 * Mọi thứ bấm được mang `data-stops-pan` — `Viewer.handlePanDown` nhường cú bấm ấy (khuôn của
 * `CropOverlay` / `ChonDomOverlay`). Esc huỷ chế độ đặt.
 */
import React from 'react';

import { useT } from '../../lib/i18n';
import { CO_DIEM_DO } from '../../lib/scope';
import { useScopeStore } from '../../store/useScopeStore';

export interface LopDiemDoMauProps {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
}

export function LopDiemDoMau(props: LopDiemDoMauProps): React.ReactElement | null {
  const coNguoiDo = useScopeStore((s) => s.soNguoiDo > 0);
  const soDiem = useScopeStore((s) => s.diem.length);
  const dangThem = useScopeStore((s) => s.dangThem);
  if (!coNguoiDo || (!soDiem && !dangThem) || props.drawW <= 0 || props.drawH <= 0) return null;
  return <LopVe {...props} dangThem={dangThem} />;
}

function LopVe({ left, top, drawW, drawH, dangThem }: LopDiemDoMauProps & { dangThem: boolean }): React.ReactElement {
  const t = useT();
  const diem = useScopeStore((s) => s.diem);
  const themDiem = useScopeStore((s) => s.themDiem);
  const doiDiem = useScopeStore((s) => s.doiDiem);
  const datDangThem = useScopeStore((s) => s.datDangThem);
  const hopRef = React.useRef<HTMLDivElement | null>(null);
  const keoRef = React.useRef<{ id: number; pointerId: number } | null>(null);
  const [dangKeo, setDangKeo] = React.useState<number | null>(null);

  /* Esc huỷ chế độ đặt — chỉ nghe khi đang đặt. */
  React.useEffect(() => {
    if (!dangThem) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') datDangThem(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dangThem, datDangThem]);

  /** Toạ độ con trỏ → tỉ lệ 0…1 của hộp. Chia theo hộp ĐO LẠI mỗi lần: đúng ở mọi `--ui-zoom`. */
  const tiLe = (e: { clientX: number; clientY: number }): [number, number] | null => {
    const hop = hopRef.current?.getBoundingClientRect();
    if (!hop || hop.width <= 0 || hop.height <= 0) return null;
    return [(e.clientX - hop.left) / hop.width, (e.clientY - hop.top) / hop.height];
  };

  const r = Math.max(6, (CO_DIEM_DO * Math.max(drawW, drawH)) / 2);

  return (
    <div
      ref={hopRef}
      data-diem-do-lop=""
      className="pointer-events-none absolute"
      style={{ left: `${left}px`, top: `${top}px`, width: `${drawW}px`, height: `${drawH}px` }}
    >
      {dangThem ? (
        <div
          data-diem-do-dat=""
          data-stops-pan=""
          role="button"
          aria-label={t('Click on the photo to place a colour sampler')}
          title={t('Click on the photo to place a colour sampler — Esc to cancel')}
          className="pointer-events-auto absolute inset-0 cursor-crosshair"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            const p = tiLe(e);
            if (p) themDiem(p[0], p[1]);
          }}
        />
      ) : null}
      {diem.map((d) => {
        const cx = d.x * drawW;
        const cy = d.y * drawH;
        return (
          <div
            key={d.id}
            data-diem-do={d.id}
            data-stops-pan=""
            role="button"
            aria-label={t('Colour sampler {n}', { n: d.id })}
            title={t('Colour sampler {n} — drag to move', { n: d.id })}
            className="pointer-events-auto absolute cursor-move touch-none select-none"
            style={{ left: `${cx - r}px`, top: `${cy - r}px`, width: `${2 * r}px`, height: `${2 * r}px` }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              keoRef.current = { id: d.id, pointerId: e.pointerId };
              setDangKeo(d.id);
            }}
            onPointerMove={(e) => {
              const k = keoRef.current;
              if (!k || k.pointerId !== e.pointerId) return;
              const p = tiLe(e);
              if (p) doiDiem(k.id, p[0], p[1]);
            }}
            onPointerUp={(e) => {
              if (keoRef.current?.pointerId !== e.pointerId) return;
              keoRef.current = null;
              setDangKeo(null);
            }}
            onPointerCancel={() => {
              keoRef.current = null;
              setDangKeo(null);
            }}
          >
            {/* Viền đôi đen/trắng — đọc được trên da sáng lẫn tóc tối, cùng cách `ChonDomOverlay` vẽ dấu. */}
            <svg className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
              <circle cx={r} cy={r} r={r} fill="none" stroke="rgba(0,0,0,.55)" strokeWidth={3} />
              <circle cx={r} cy={r} r={r} fill="none" stroke="#fff" strokeWidth={dangKeo === d.id ? 2 : 1.5} />
            </svg>
            <span
              className="absolute rounded-tick bg-ink/70 px-1 text-label-xs text-surface"
              style={{ left: `${2 * r + 2}px`, top: `${-8}px` }}
            >
              {d.id}
            </span>
          </div>
        );
      })}
    </div>
  );
}
