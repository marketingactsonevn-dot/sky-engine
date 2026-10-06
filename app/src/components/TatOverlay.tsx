/**
 * LỚP BẮT CHUỘT CỦA «KÉO TRỰC TIẾP TRÊN ẢNH» (TAT) — HM-RT-09.
 *
 * Cùng khuôn `WbPickOverlay` (HM-RT-01): ĐƯỜNG CON TRỎ LÀ `useNetVe` — không handler thứ hai (R1–R6 đã chữa ở
 * đó, kể cả `--ui-zoom`); lớp này không biết gì về HSL hay đường cong, chỉ chuyển bốn việc cho vỏ app:
 *
 *   · RÊ   — `tay.re(điểm | null)`: điểm 0..1 trên ảnh CHƯA BIẾN ĐỔI (Viewer chiếu bằng `khungNet.veDiem`, một
 *            nguồn phép chiếu cho mọi lớp phủ), `null` khi con trỏ rời ảnh. Đọc theo nhịp khung hình của vòng cọ
 *            (`useNetVe.conTro`, ≤ 60 lần/giây) — vỏ app còn dồn tiếp xuống ≤ 20 lượt hỏi engine.
 *   · NHẤN — `tay.nhan(điểm, phím)`: phím bổ trợ CHỤP lúc nhấn (⌘/Ctrl = Hue, ⌥ = Luminance) — một cử chỉ một
 *            trường, đổi phím giữa chừng không đổi trường.
 *   · KÉO  — `tay.keo(dx, dy)`: độ dời px BỐ CỤC từ điểm nhấn, đo bằng hình học ĐÃ ĐÓNG BĂNG của cú nhấn
 *            (`DiemNet.xThat/yThat`) — ra ngoài mép ảnh vẫn kéo tiếp được.
 *   · NHẢ  — `tay.nha()`: luôn đúng một lần (kể cả `pointercancel`, component chết giữa cử chỉ).
 *
 * Con trỏ: vòng nhỏ + hai mũi tên lên/xuống — nói «kéo dọc» ngay tại chỗ, hai nét tối/sáng như vòng ống hút.
 */
import React from 'react';

import { useT } from '../lib/i18n';
import { useNetVe, type DiemNet } from './canvas/useNetVe';
import { OngHutCursor } from './WbPickOverlay';

/** Phím bổ trợ lúc nhấn. */
export interface TatPhim {
  hue: boolean;
  lum: boolean;
}

/** Bốn tay cầm mà vỏ app trao xuống (`store/tat.ts` `TAT_TAY`). Điểm = 0..1 ảnh chưa biến đổi. */
export interface TatTay {
  re(p: { x: number; y: number } | null): void;
  nhan(p: { x: number; y: number }, phim: TatPhim): void;
  keo(dx: number, dy: number): void;
  nha(): void;
}

export interface TatOverlayProps {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
  /** Chiếu điểm 0..1 của khung ĐANG HIỆN về ảnh chưa biến đổi (Viewer lo — `veDiem`). */
  chieu: (p: { x: number; y: number }) => { x: number; y: number };
  tay: TatTay;
  /** Nhãn cho bộ đọc màn hình — nhóm nào đang cầm. */
  nhan: string;
  /** Hình con trỏ: «keo» = vòng + hai mũi tên (kéo dọc, HSL/Curves) · «cham» = vòng ô + chữ thập của ống hút
   *  (ống hút Levels, HM-RT-11 — bấm, không kéo). Vắng = «keo». */
  conTro?: 'keo' | 'cham';
}

function TatCursor({ x, y }: { x: number; y: number }) {
  const r = 5;
  const muiTen = `M${x - 4} ${y - r - 5}L${x} ${y - r - 9}L${x + 4} ${y - r - 5}M${x - 4} ${y + r + 5}L${x} ${y + r + 9}L${x + 4} ${y + r + 5}`;
  return (
    <g pointerEvents="none">
      <path d={muiTen} stroke="rgba(0,0,0,.55)" strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x} cy={y} r={r + 0.75} fill="none" stroke="rgba(0,0,0,.55)" strokeWidth={2.5} />
      <path d={muiTen} stroke="#fff" strokeWidth={1.25} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x} cy={y} r={r} fill="none" stroke="#fff" strokeWidth={1.25} />
    </g>
  );
}

export function TatOverlay({ left, top, drawW, drawH, chieu, tay, nhan, conTro = 'keo' }: TatOverlayProps) {
  const t = useT();
  /* Tay cầm và phép chiếu đọc qua ref: listener mức window của `useNetVe` giữ closure của lúc nhấn. */
  const live = React.useRef({ tay, chieu });
  live.current = { tay, chieu };
  const goc = React.useRef<{ x: number; y: number } | null>(null);

  const net = useNetVe({
    drawW,
    drawH,
    batDau: React.useCallback((d: DiemNet, e: React.PointerEvent<SVGSVGElement>) => {
      if (!d.trongAnh || !(d.W > 0) || !(d.H > 0)) return false;
      goc.current = { x: d.xThat, y: d.yThat };
      live.current.tay.nhan(live.current.chieu({ x: d.x / d.W, y: d.y / d.H }),
        { hue: e.metaKey || e.ctrlKey, lum: e.altKey });
      return true;
    }, []),
    keo: React.useCallback((d: DiemNet) => {
      const g = goc.current;
      if (g) live.current.tay.keo(d.xThat - g.x, d.yThat - g.y);
    }, []),
    ketThuc: React.useCallback(() => {
      goc.current = null;
      live.current.tay.nha();
    }, []),
  });

  /* RÊ — theo vòng cọ (đã theo nhịp khung hình). Đang giữ chuột thì im: cử chỉ đã khoá ở điểm nhấn. */
  const c = net.conTro;
  const dangVe = net.dangVe;
  React.useEffect(() => {
    if (dangVe) return;
    if (!c || !(drawW > 0) || !(drawH > 0)) {
      live.current.tay.re(null);
      return;
    }
    const x = c.x / drawW;
    const y = c.y / drawH;
    live.current.tay.re(x >= 0 && x <= 1 && y >= 0 && y <= 1 ? live.current.chieu({ x, y }) : null);
  }, [c, dangVe, drawW, drawH]);
  /* Lớp gỡ (nhả công cụ, đổi tab) ⇒ chấm tắt. */
  React.useEffect(() => () => live.current.tay.re(null), []);

  return (
    <svg
      ref={net.svgRef}
      className="absolute z-10 cursor-none"
      {...net.props}
      style={{ ...net.props.style, left: `${left}px`, top: `${top}px`, width: `${drawW}px`, height: `${drawH}px` }}
      role="application"
      aria-label={t(nhan)}
      data-tat=""
    >
      {c ? (conTro === 'cham' ? <OngHutCursor x={c.x} y={c.y} rPx={4} busy={false} /> : <TatCursor x={c.x} y={c.y} />) : null}
    </svg>
  );
}
