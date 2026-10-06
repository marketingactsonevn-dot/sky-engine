/**
 * TAY NẮM CỦA LỚP CHỈNH CỤC BỘ ĐANG CHỌN (HM-RT-08 pha 1) — elip (tâm · hai bán trục · vòng mềm) hoặc gradient
 * (điểm A đầy · điểm B hết · đường giữa) vẽ trên khung xem; kéo tay nắm là sửa `params.local.layers` của ảnh.
 *
 * TẮT LÀ KHÔNG CÓ GÌ: chỉ mọc khi có lớp đang chọn (`store/localAdj.ts`), ở tab Màu, chế độ Sau, không biên tập
 * cắt — `Viewer` giữ cổng. 0 phần tử, 0 listener khi không chọn.
 *
 * HỆ TOẠ ĐỘ: lớp sống ở ảnh GỐC chưa biến đổi (như nét cọ); lớp phủ chiếu bằng CÙNG `ChieuNet` của năm cây cọ
 * (`lib/localAdj.ts` · `raMan`/`veGoc` bọc `khungNet.raDiem`/`veDiem`). Không chiếu được (Bám mắt / Bám chủ thể mà
 * ảnh có phép cắt) ⇒ `chieu` null ⇒ không vẽ (vẽ lệch là nói dối về chỗ engine sẽ chỉnh).
 *
 * MỘT CÚ KÉO = MỘT BƯỚC UNDO: mỗi mẫu con trỏ ghi `drag` từ danh sách CHỤP lúc bấm (không cộng dồn sai số), nhả
 * tay ghi `commit`. Cùng hộp hình học, NGOÀI `scale()` với các lớp phủ khác (tay nắm 12 px ở mọi mức phóng); mọi thứ
 * bấm được mang `data-stops-pan` để `Viewer` nhường cú bấm.
 */
import React from 'react';

import { useT } from '../lib/i18n';
import type { ChieuNet } from '../lib/khungNet';
import { dauTruc, keoTrucX, keoTrucY, khoGoc, raMan, vaLop, veGoc, type HopVe } from '../lib/localAdj';
import type { LocalAdjLayer } from '../lib/types';
import { useLocalAdjStore } from '../store/localAdj';
import { useStore } from '../store/useStore';

export interface LocalAdjOverlayProps {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
  /** Phép chiếu ảnh gốc ↔ khung đang hiện; null = không chiếu được ⇒ không vẽ. */
  chieu: ChieuNet | null;
  layers: readonly LocalAdjLayer[];
}

type TayNam = 'tam' | 'trucX' | 'trucY' | 'a' | 'b' | 'giua';

interface Keo {
  tay: TayNam;
  pointerId: number;
  /** Danh sách + lớp lúc bấm — mọi mẫu tính lại từ đây. */
  ds: readonly LocalAdjLayer[];
  lop: LocalAdjLayer;
  /** Điểm ảnh gốc dưới con trỏ lúc bấm. */
  u0: number;
  v0: number;
}

export function LocalAdjOverlay(props: LocalAdjOverlayProps): React.ReactElement | null {
  const chon = useLocalAdjStore((s) => s.chon);
  const lop = props.layers.find((l) => l.id === chon) ?? null;
  if (!lop || !props.chieu || props.drawW <= 0 || props.drawH <= 0) return null;
  return <LopTayNam {...props} chieu={props.chieu} lop={lop} />;
}

const VIEN = 'rgba(0,0,0,.55)';

function LopTayNam({ left, top, drawW, drawH, chieu, layers, lop }:
  LocalAdjOverlayProps & { chieu: ChieuNet; lop: LocalAdjLayer }): React.ReactElement {
  const t = useT();
  const setParam = useStore((s) => s.setParam);
  const hopRef = React.useRef<HTMLDivElement | null>(null);
  const keoRef = React.useRef<Keo | null>(null);
  const hop: HopVe = { left: 0, top: 0, drawW, drawH };
  const goc = khoGoc(chieu, drawW, drawH);

  /** Con trỏ → điểm ảnh gốc. Chia theo hộp ĐO LẠI (đúng ở mọi `--ui-zoom`): px client → px bố cục. */
  const diemGoc = (e: { clientX: number; clientY: number }): [number, number] | null => {
    const r = hopRef.current?.getBoundingClientRect();
    if (!r || r.width <= 0 || r.height <= 0) return null;
    const x = ((e.clientX - r.left) / r.width) * drawW;
    const y = ((e.clientY - r.top) / r.height) * drawH;
    return veGoc(chieu, hop, x, y);
  };

  const ghi = (k: Keo, u: number, v: number, phase: 'drag' | 'commit') => {
    const du = u - k.u0;
    const dv = v - k.v0;
    const l = k.lop;
    let patch: Partial<LocalAdjLayer>;
    switch (k.tay) {
      case 'tam':
        patch = { cx: l.cx + du, cy: l.cy + dv };
        break;
      case 'trucX':
        patch = keoTrucX(l, goc, u, v);
        break;
      case 'trucY':
        patch = keoTrucY(l, goc, u, v);
        break;
      case 'a':
        patch = { x0: l.x0 + du, y0: l.y0 + dv };
        break;
      case 'b':
        patch = { x1: l.x1 + du, y1: l.y1 + dv };
        break;
      default:
        patch = { x0: l.x0 + du, y0: l.y0 + dv, x1: l.x1 + du, y1: l.y1 + dv };
    }
    setParam('local.layers' as never, vaLop(k.ds, l.id, patch) as never, phase);
  };

  const tayNam = (tay: TayNam, x: number, y: number, nhan: string, hinh: 'tron' | 'vuong' = 'tron') => (
    <div
      key={tay}
      data-lop-tay={tay}
      data-stops-pan=""
      role="button"
      aria-label={nhan}
      title={nhan}
      className="pointer-events-auto absolute touch-none select-none"
      style={{ left: `${x - 8}px`, top: `${y - 8}px`, width: '16px', height: '16px', cursor: tay === 'tam' || tay === 'giua' ? 'move' : 'grab' }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();
        const p = diemGoc(e);
        if (!p) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        keoRef.current = { tay, pointerId: e.pointerId, ds: layers, lop, u0: p[0], v0: p[1] };
      }}
      onPointerMove={(e) => {
        const k = keoRef.current;
        if (!k || k.pointerId !== e.pointerId) return;
        const p = diemGoc(e);
        if (p) ghi(k, p[0], p[1], 'drag');
      }}
      onPointerUp={(e) => {
        const k = keoRef.current;
        if (!k || k.pointerId !== e.pointerId) return;
        keoRef.current = null;
        const p = diemGoc(e);
        if (p) ghi(k, p[0], p[1], 'commit');
      }}
      onPointerCancel={() => {
        keoRef.current = null;
      }}
    >
      <svg className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        {hinh === 'tron' ? (
          <>
            <circle cx={8} cy={8} r={5.5} fill="none" stroke={VIEN} strokeWidth={3} />
            <circle cx={8} cy={8} r={5.5} fill="rgba(255,255,255,.25)" stroke="#fff" strokeWidth={1.5} />
          </>
        ) : (
          <>
            <rect x={3} y={3} width={10} height={10} fill="none" stroke={VIEN} strokeWidth={3} />
            <rect x={3} y={3} width={10} height={10} fill="rgba(255,255,255,.25)" stroke="#fff" strokeWidth={1.5} />
          </>
        )}
      </svg>
    </div>
  );

  let hinhVe: React.ReactNode;
  let tay: React.ReactNode;
  if (lop.kind === 'radial') {
    const [cx, cy] = raMan(chieu, hop, lop.cx, lop.cy);
    const elip = (k: number, net: string) => {
      const [pa, pb] = dauTruc(lop, goc, k);
      const [ax, ay] = raMan(chieu, hop, pa[0], pa[1]);
      const [bx, by] = raMan(chieu, hop, pb[0], pb[1]);
      const rx = Math.hypot(ax - cx, ay - cy);
      const ry = Math.hypot(bx - cx, by - cy);
      const goc2 = (Math.atan2(ay - cy, ax - cx) * 180) / Math.PI;
      return (
        <g key={net} transform={`rotate(${goc2} ${cx} ${cy})`}>
          <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke={VIEN} strokeWidth={3} strokeDasharray={net} />
          <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="#fff" strokeWidth={1.25} strokeDasharray={net} />
        </g>
      );
    };
    const [pa, pb] = dauTruc(lop, goc);
    const [ax, ay] = raMan(chieu, hop, pa[0], pa[1]);
    const [bx, by] = raMan(chieu, hop, pb[0], pb[1]);
    hinhVe = (
      <>
        {elip(1, '')}
        {lop.feather > 0.5 ? elip(Math.max(0, 1 - lop.feather / 100), '4 4') : null}
      </>
    );
    tay = (
      <>
        {tayNam('tam', cx, cy, t('Move the ellipse'), 'vuong')}
        {tayNam('trucX', ax, ay, t('Resize and rotate the ellipse'))}
        {tayNam('trucY', bx, by, t('Resize the other axis of the ellipse'))}
      </>
    );
  } else {
    const [ax, ay] = raMan(chieu, hop, lop.x0, lop.y0);
    const [bx, by] = raMan(chieu, hop, lop.x1, lop.y1);
    const dx = bx - ax;
    const dy = by - ay;
    const n = Math.hypot(dx, dy) || 1;
    const nx = -dy / n;
    const ny = dx / n;
    const dai = 2 * Math.hypot(drawW, drawH);
    const duong = (x: number, y: number, net: string, key: string) => (
      <g key={key}>
        <line x1={x - nx * dai} y1={y - ny * dai} x2={x + nx * dai} y2={y + ny * dai} stroke={VIEN} strokeWidth={3} strokeDasharray={net} />
        <line x1={x - nx * dai} y1={y - ny * dai} x2={x + nx * dai} y2={y + ny * dai} stroke="#fff" strokeWidth={1.25} strokeDasharray={net} />
      </g>
    );
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    hinhVe = (
      <>
        {duong(ax, ay, '', 'a')}
        {duong(mx, my, '4 4', 'giua')}
        {duong(bx, by, '', 'b')}
        <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#fff" strokeOpacity={0.7} strokeWidth={1} />
      </>
    );
    tay = (
      <>
        {tayNam('a', ax, ay, t('Full-effect line — drag to move'))}
        {tayNam('b', bx, by, t('No-effect line — drag to move'))}
        {tayNam('giua', mx, my, t('Move the gradient'), 'vuong')}
      </>
    );
  }

  return (
    <div
      ref={hopRef}
      data-lop-chinh-cuc-bo={lop.id}
      className="pointer-events-none absolute"
      style={{ left: `${left}px`, top: `${top}px`, width: `${drawW}px`, height: `${drawH}px` }}
    >
      <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
        {hinhVe}
      </svg>
      {tay}
    </div>
  );
}
