/**
 * LỚP BẮT CHUỘT CỦA ỐNG HÚT CÂN BẰNG TRẮNG — HM-RT-01.
 *
 * ==========================================================================================
 * VÌ SAO CÓ LỚP NÀY, VÀ VÌ SAO KHÔNG DÙNG `EyeDropper` CỦA TRÌNH DUYỆT
 * ==========================================================================================
 * `ColorPickerPopover.tsx` đã ghi rõ: API `EyeDropper` không bảo đảm có trong WebView của Tauri,
 * và lấy màu từ ảnh «là việc của một công cụ trên canvas». Thêm nữa, thứ ống hút WB cần KHÔNG phải
 * màu pixel ĐANG HIỆN (đã qua Exposure/Curves/LUT…) mà màu NGUỒN ở tuyến tính — chỉ engine có. Nên
 * lớp này chỉ làm đúng một việc: nhận MỘT cú bấm, trả toạ độ 0..1 của khung đang hiện. `Viewer`
 * chiếu điểm ấy về ảnh gốc bằng `khungNet.veDiem` (một nguồn phép chiếu cho mọi lớp phủ), vỏ app
 * gửi `POST /wb/pick` và ghi hai thanh Nhiệt/Sắc.
 *
 * ĐƯỜNG CON TRỎ LÀ `useNetVe` — không dựng handler thứ hai. Nó đã chữa sáu lỗi toạ độ (R1–R6: hộp
 * chụp một lần, `--ui-zoom`, listener mức window vì WebKit nuốt capture…); một lớp bấm-một-lần tự
 * đọc `clientX − rect.left` sẽ vấp lại đúng R6 ở máy Boss chạy thang giao diện 0,8–0,9.
 *
 * Chấm ở lúc NHẢ tay, không lúc bấm xuống: vòng ô đi theo con trỏ suốt lúc giữ, nên người dùng kéo
 * tinh chỉnh được trước khi chốt — Photoshop làm ống hút đúng như thế.
 */
import React from 'react';

import { useT } from '../lib/i18n';
import { useNetVe, type DiemNet } from './canvas/useNetVe';

export interface WbPickOverlayProps {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
  /** Bán kính ô, tỉ lệ CẠNH DÀI của khung ĐANG HIỆN (Viewer đã nhân `kR`). */
  radius: number;
  /** Đang chờ engine trả lời lần chấm trước — vòng ô vẽ nét đứt. */
  busy?: boolean;
  /** Điểm chốt, 0..1 của khung ĐANG HIỆN. */
  onPick: (p: { x: number; y: number }) => void;
}

/** Vòng ô lấy mẫu + bốn vạch chữ thập ngoài vòng — hai nét tối/sáng, thấy được trên váy trắng lẫn
 *  phông đen. Vạch nằm NGOÀI vòng để không che đúng vùng đang được đo. Ống hút Levels (HM-RT-11,
 *  `TatOverlay` với `conTro="cham"`) vẽ cùng con trỏ này — một hình cho mọi ống hút. */
export function OngHutCursor({ x, y, rPx, busy }: { x: number; y: number; rPx: number; busy: boolean }) {
  const g = rPx + 3;
  const d = rPx + 9;
  const vach = `M${x - d} ${y}H${x - g}M${x + g} ${y}H${x + d}M${x} ${y - d}V${y - g}M${x} ${y + g}V${y + d}`;
  const dash = busy ? '3 3' : undefined;
  return (
    <g pointerEvents="none">
      <path d={vach} stroke="rgba(0,0,0,.55)" strokeWidth={2.5} fill="none" />
      <circle cx={x} cy={y} r={rPx + 0.75} fill="none" stroke="rgba(0,0,0,.55)" strokeWidth={2.5} />
      <path d={vach} stroke="#fff" strokeWidth={1.25} fill="none" />
      <circle cx={x} cy={y} r={rPx} fill="none" stroke="#fff" strokeWidth={1.25} strokeDasharray={dash} />
    </g>
  );
}

export function WbPickOverlay({ left, top, drawW, drawH, radius, busy = false, onPick }: WbPickOverlayProps) {
  const t = useT();
  /* `onPick` đọc qua ref: `ketThuc` được gọi từ listener mức window đăng ký lúc bấm xuống, nên
     closure của nó giữ bản prop CŨ — đúng lý do `live` bên `SpotOverlay`. */
  const live = React.useRef(onPick);
  live.current = onPick;
  const diem = React.useRef<{ x: number; y: number } | null>(null);

  const dat = React.useCallback((d: DiemNet) => {
    /* Chuẩn hoá bằng khổ ĐÓNG BĂNG của cú bấm (`d.W/d.H`), không bằng prop sống — xem `DiemNet`.
       Ra ngoài ảnh lúc nhả thì huỷ: một cú kéo ra mép không phải là «chấm vào mép». */
    diem.current = d.trongAnh && d.W > 0 && d.H > 0 ? { x: d.x / d.W, y: d.y / d.H } : null;
  }, []);

  const net = useNetVe({
    drawW,
    drawH,
    batDau: React.useCallback((d: DiemNet) => {
      dat(d);
      return diem.current !== null;
    }, [dat]),
    keo: dat,
    ketThuc: React.useCallback(() => {
      const p = diem.current;
      diem.current = null;
      if (p) live.current(p);
    }, []),
  });

  const rPx = Math.max(3, radius * Math.max(drawW, drawH));
  const c = net.conTro;
  return (
    <svg
      ref={net.svgRef}
      className="absolute z-10 cursor-none"
      {...net.props}
      style={{ ...net.props.style, left: `${left}px`, top: `${top}px`, width: `${drawW}px`, height: `${drawH}px` }}
      role="application"
      aria-label={t('Click a neutral grey or white area to set the white balance')}
      aria-busy={busy}
      data-ong-hut-wb=""
    >
      {c ? <OngHutCursor x={c.x} y={c.y} rPx={rPx} busy={busy} /> : null}
    </svg>
  );
}
