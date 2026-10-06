/**
 * TAY NẮM MẶT NẠ TỰ DO TRÊN KHUNG XEM (HM-FC-24) — kiểu bút Pen của Photoshop/CapCut.
 *
 * Hiện khi clip ĐANG CHỌN (bảng thuộc tính clip đang mở) mang mặt nạ `tuDo` và nằm dưới đầu phát, và
 * không lớp phủ nào đang cầm khung chọn. Cử chỉ:
 *   · kéo ĐIỂM NEO (đĩa tròn 12 px — cùng tay nắm §Q9) ⇒ dời điểm, hai tay cầm đi theo;
 *   · kéo TAY CẦM (chấm 8 px, có vạch nối về neo) ⇒ uốn đoạn; tay đối diện đối xứng theo, giữ ⌥ để
 *     tách riêng một bên (góc gãy);
 *   · bấm lên ĐƯỜNG VIỀN ⇒ chèn điểm tại đó mà không đổi hình (de Casteljau) rồi kéo được ngay;
 *   · ⌥-bấm điểm ⇒ xoá (còn tối thiểu ba điểm); bấm đôi điểm ⇒ đổi góc nhọn ↔ mượt;
 *   · Esc giữa cú kéo ⇒ huỷ cả cú kéo (cùng giao dịch lịch sử của mọi tay nắm khung xem).
 *
 * Toạ độ: `rect` là CHÍNH `frameRect` mà canvas phủ video tô tấm che theo (px của sân khấu), nên nét
 * viền ở đây và mép mặt nạ trên canvas trùng nhau. Mọi số ghi xuống store là tỉ lệ 0…1 của khung media.
 *
 * DOM chứ không canvas — cùng lẽ khung chọn lớp phủ: gate jsdom bấm được, và nó KHÔNG BAO GIỜ vào file ra.
 */
import React from 'react';
import { useStore } from '../store/useStore';
import { useT } from '../../lib/i18n';
import type { MatNa } from '../core/matNa';
import {
  chenDiemTuDo,
  diemGanNhatTrenDuong,
  doiGocTuDo,
  hopBaoTuDo,
  svgDuongTuDo,
  xoaDiemTuDo,
  type DiemTuDo,
  type HopVe,
} from '../core/matNaTuDo';
import { CO_TAY_NAM } from './overlayStage';

/** Tay cầm Bezier nhỏ hơn điểm neo để mắt tách được hai loại (Photoshop: neo vuông, tay tròn nhỏ). */
const CO_TAY_CAM = 8;
/** Bấm cách đường viền trong chừng này px (sân khấu) thì là «chèn điểm». */
const VUNG_BAM_DUONG = 6;

type Keo = { loai: 'neo'; i: number } | { loai: 'vao' | 'ra'; i: number };

export function TayNamMatNaTuDo({
  clipId,
  matNa,
  rect,
  stagePoint,
}: {
  clipId: string;
  matNa: MatNa;
  rect: HopVe;
  stagePoint: (clientX: number, clientY: number) => { x: number; y: number } | null;
}): React.ReactElement | null {
  const t = useT();
  const setSegmentMatNa = useStore((s) => s.setSegmentMatNa);
  const beginHistoryTransaction = useStore((s) => s.beginHistoryTransaction);
  const endHistoryTransaction = useStore((s) => s.endHistoryTransaction);
  const cancelHistoryTransaction = useStore((s) => s.cancelHistoryTransaction);
  const [dangKeo, datDangKeo] = React.useState(false);
  const diem = matNa.diem;
  if (!diem || rect.width <= 0 || rect.height <= 0) return null;

  const px = (p: { x: number; y: number }) => ({ x: rect.x + p.x * rect.width, y: rect.y + p.y * rect.height });
  /** Ghi dãy mới — hộp bao đi theo để đổi ngược về elip/chữ nhật không nhảy (và bản app cũ mở ra elip đúng chỗ). */
  const ghi = (moi: DiemTuDo[]) => setSegmentMatNa(clipId, { ...matNa, ...hopBaoTuDo(moi), diem: moi });

  /** Mở một cú kéo trên `keo`, dãy khởi đầu `goc` (đã có thể vừa chèn điểm). */
  const batDauKeo = (e: React.PointerEvent<Element>, keo: Keo, goc: DiemTuDo[], nhan: string, daGhi = false) => {
    const el = e.currentTarget;
    const pointerId = e.pointerId;
    try {
      el.setPointerCapture(pointerId);
    } catch {
      /* jsdom / phần tử đã gỡ */
    }
    const p0 = stagePoint(e.clientX, e.clientY);
    if (!p0) return;
    let started = daGhi;
    if (daGhi) datDangKeo(true);
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const p = stagePoint(ev.clientX, ev.clientY);
      if (!p) return;
      const dx = (p.x - p0.x) / rect.width;
      const dy = (p.y - p0.y) / rect.height;
      if (!started) {
        if (Math.hypot(p.x - p0.x, p.y - p0.y) < 2) return;
        started = true;
        datDangKeo(true);
        beginHistoryTransaction(nhan);
      }
      const moi = goc.map((d) => ({ ...d }));
      const d = moi[keo.i];
      const g = goc[keo.i];
      if (keo.loai === 'neo') {
        d.x = g.x + dx;
        d.y = g.y + dy;
      } else {
        // Toạ độ tay cầm = con trỏ − neo, trong tỉ lệ khung.
        const hx = (g[keo.loai === 'ra' ? 'raX' : 'vaoX'] ?? 0) + dx;
        const hy = (g[keo.loai === 'ra' ? 'raY' : 'vaoY'] ?? 0) + dy;
        if (keo.loai === 'ra') { d.raX = hx; d.raY = hy; } else { d.vaoX = hx; d.vaoY = hy; }
        if (!ev.altKey) {
          // Đối xứng: tay kia cùng phương, ngược chiều, GIỮ độ dài của nó (0 ⇒ lấy độ dài tay đang kéo).
          const kia = keo.loai === 'ra' ? 'vao' : 'ra';
          const kx = g[kia === 'ra' ? 'raX' : 'vaoX'] ?? 0;
          const ky = g[kia === 'ra' ? 'raY' : 'vaoY'] ?? 0;
          const daiKia = Math.hypot(kx * rect.width, ky * rect.height) || Math.hypot(hx * rect.width, hy * rect.height);
          const daiNay = Math.hypot(hx * rect.width, hy * rect.height) || 1;
          const s = -daiKia / daiNay;
          if (kia === 'ra') { d.raX = hx * s; d.raY = hy * s; } else { d.vaoX = hx * s; d.vaoY = hy * s; }
        }
      }
      ghi(moi);
    };
    const thao = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey, true);
      try {
        el.releasePointerCapture(pointerId);
      } catch {
        /* đã nhả */
      }
      datDangKeo(false);
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      thao();
      if (started) endHistoryTransaction();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.stopPropagation();
      thao();
      if (started) cancelHistoryTransaction();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey, true);
  };

  const chan = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  /** Bấm lên đường viền ⇒ chèn điểm (một bước lịch sử) rồi kéo điểm ấy luôn. */
  const bamDuong = (e: React.PointerEvent<SVGPathElement>) => {
    if (e.button !== 0) return;
    chan(e);
    const p = stagePoint(e.clientX, e.clientY);
    if (!p) return;
    const gan = diemGanNhatTrenDuong(diem, p, rect);
    if (!gan || gan.khoangCach > VUNG_BAM_DUONG * 2) return;
    beginHistoryTransaction('Clip mask');
    const moi = chenDiemTuDo(diem, gan.doan, gan.t);
    ghi(moi);
    batDauKeo(e, { loai: 'neo', i: gan.doan + 1 }, moi, 'Clip mask', true);
  };

  const bamNeo = (e: React.PointerEvent<HTMLDivElement>, i: number) => {
    if (e.button !== 0) return;
    chan(e);
    if (e.altKey) {
      if (diem.length > 3) {
        beginHistoryTransaction('Clip mask');
        ghi(xoaDiemTuDo(diem, i));
        endHistoryTransaction();
      }
      return;
    }
    batDauKeo(e, { loai: 'neo', i }, diem, 'Clip mask');
  };

  const duong = svgDuongTuDo(diem, rect);
  const vach: React.ReactElement[] = [];
  const tayCam: React.ReactElement[] = [];
  diem.forEach((d, i) => {
    const neo = px(d);
    for (const loai of ['vao', 'ra'] as const) {
      const hx = d[loai === 'ra' ? 'raX' : 'vaoX'] ?? 0;
      const hy = d[loai === 'ra' ? 'raY' : 'vaoY'] ?? 0;
      if (!hx && !hy) continue;
      const tay = px({ x: d.x + hx, y: d.y + hy });
      vach.push(<line key={`v${i}${loai}`} x1={neo.x} y1={neo.y} x2={tay.x} y2={tay.y} className="stroke-brand" strokeWidth={1} />);
      tayCam.push(
        <div
          key={`t${i}${loai}`}
          data-matna-tay={`${i}:${loai}`}
          role="presentation"
          onPointerDown={(e) => { if (e.button === 0) { chan(e); batDauKeo(e, { loai, i }, diem, 'Clip mask'); } }}
          onMouseDown={chan}
          onDoubleClick={(e) => e.stopPropagation()}
          className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-brand bg-surface"
          style={{ left: `${tay.x}px`, top: `${tay.y}px`, width: `${CO_TAY_CAM}px`, height: `${CO_TAY_CAM}px`, cursor: 'grab' }}
        />,
      );
    }
  });

  return (
    <>
      <svg
        data-matna-tudo={clipId}
        data-matna-keo={dangKeo ? '1' : undefined}
        aria-hidden
        className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible"
      >
        {/* Nét bắt bấm: trong suốt, dày — chỉ NÉT nhận chuột (`pointer-events: stroke`), thân hình để
            cú bấm rơi xuống sân khấu như thường. */}
        <path
          data-matna-duong
          d={duong}
          fill="none"
          stroke="transparent"
          strokeWidth={VUNG_BAM_DUONG * 2}
          style={{ pointerEvents: 'stroke', cursor: 'copy' }}
          onPointerDown={bamDuong}
          onMouseDown={chan}
        >
          <title>{t('Click the outline to add a point')}</title>
        </path>
        <path d={duong} fill="none" className="stroke-brand" strokeWidth={dangKeo ? 2 : 1} />
        {vach}
      </svg>
      {tayCam}
      {diem.map((d, i) => {
        const neo = px(d);
        const coTay = !!(d.vaoX || d.vaoY || d.raX || d.raY);
        return (
          <div
            key={`n${i}`}
            data-matna-diem={i}
            data-matna-muot={coTay ? '1' : undefined}
            role="presentation"
            onPointerDown={(e) => bamNeo(e, i)}
            onMouseDown={chan}
            onDoubleClick={(e) => {
              e.stopPropagation();
              beginHistoryTransaction('Clip mask');
              ghi(doiGocTuDo(diem, i));
              endHistoryTransaction();
            }}
            title={t('Drag to move · Option-click to remove · double-click for corner / smooth')}
            className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-brand bg-surface shadow-flat"
            style={{ left: `${neo.x}px`, top: `${neo.y}px`, width: `${CO_TAY_NAM}px`, height: `${CO_TAY_NAM}px`, cursor: 'move' }}
          />
        );
      })}
    </>
  );
}
