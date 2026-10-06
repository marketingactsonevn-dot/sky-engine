/**
 * CỌ RÀ — lõi dùng chung cho BA công cụ, và lớp cọ rà phông là công cụ đầu tiên trong ba.
 *
 * ==========================================================================================
 * VÌ SAO LÀ CỌ, KHÔNG PHẢI CHẤM ĐIỂM
 * ==========================================================================================
 * Bản đầu là bấm-từng-chấm và vẽ vòng tròn vĩnh viễn lên ảnh. Phản hồi nguyên văn: "nó ko ẩn
 * đi những cái ô spot đó mà luôn hiện. nó cần giống như của photoshop... dùng chuột rà lại
 * vùng cần làm chi tiết". Nên bây giờ:
 *   · Kéo chuột = một NÉT gồm nhiều chấm cách nhau ~45% bán kính (mật độ stamp kiểu Photoshop;
 *     engine đắp đĩa mềm chồng nhau thành vệt liền).
 *   · Trong lúc kéo chỉ hiện nét đang vẽ + vòng cọ theo con trỏ. Nhả chuột là nét BIẾN MẤT —
 *     kết quả hiện trên chính tấm ảnh, không để lại ký hiệu nào.
 *   · Mỗi nét commit MỘT lần → một bước undo (Cmd+Z lùi cả nét, không lùi từng chấm).
 * Phần "chỉ xoá nền, không ăn chủ thể" nằm ở engine (`background.punch_spots`: cổng bằng
 * chứng + khớp màu + bám cạnh) — lớp này chỉ thu nét vẽ, không quyết định gì về nội dung.
 *
 * ==========================================================================================
 * VÌ SAO LÕI ĐƯỢC TÁCH RA (01/08/2026) — VÀ VÌ SAO KHÔNG CHÉP LẦN THỨ BA
 * ==========================================================================================
 * Healing (`HealOverlay`) và Liquify (`LiquifyOverlay`) cần ĐÚNG cơ chế thu nét này: mật độ
 * stamp, nội suy khi con trỏ nhảy xa, listener mức window chống mất `setPointerCapture` của
 * WebKit, một-nét-một-undo. `DesignOverlay` đã CHÉP khối này một lần (xem ghi chú "BA THỨ CHÉP
 * THẲNG TỪ SpotOverlay.tsx" ở đó) và bản chép đó đã phải sửa riêng vài lần. Chép lần thứ ba và
 * thứ tư là đảm bảo bốn bản phân kỳ.
 *
 * Nên phần cơ học nằm trong `useBrushStroke`, và ba công cụ chỉ khác nhau ở HAI điều:
 *   · lưu (x, y) hay (x, y, r) cho mỗi chấm — `background.spots` là bộ ba, nét Healing và
 *     Liquify là cặp vì bán kính thuộc về CẢ NÉT chứ không thuộc từng chấm;
 *   · làm gì khi nhả chuột.
 *
 * ==========================================================================================
 * CÙNG HỘP HÌNH HỌC VỚI `CropOverlay`, VÀ CÙNG LÝ DO
 * ==========================================================================================
 * Nhận `left/top/drawW/drawH` từ Viewer và nằm NGOÀI `scale()` — nét 1.5px phải là 1.5px ở
 * mọi mức zoom. Toạ độ chấm lưu theo TỈ LỆ 0..1 của ảnh (x,y theo cạnh tương ứng, bán kính
 * theo cạnh dài — quy ước của engine); bước phông chạy trước bước hình học và preview tab
 * Phông nền không cắt/xoay nên hai hệ toạ độ trùng nhau.
 */
import React from 'react';
import { useT } from '../lib/i18n';

import {
  KhungCatNet, raiDau, useNetVe, type ConTro, type DiemNet, type KeoPhai, type NetVe,
} from './canvas/useNetVe';

/** Mật độ stamp — khoảng cách giữa hai chấm, theo bán kính cọ. Kiểu Photoshop. */
export const STAMP_SPACING = 0.45;

export interface BrushStrokeOptions {
  drawW: number;
  drawH: number;
  /** Bán kính cọ, theo tỉ lệ CẠNH DÀI ảnh. */
  radius: number;
  /**
   * `xyr` đẩy bán kính vào TỪNG chấm (định dạng `background.spots`); `xy` chỉ lưu toạ độ và để
   * bán kính ở cấp nét. Nét Healing/Liquify dùng `xy` vì đổi cỡ cọ giữa nét là chuyện không
   * xảy ra, còn lặp lại bán kính ở mỗi chấm là phình preset gấp rưỡi mà không thêm thông tin.
   */
  layout?: 'xy' | 'xyr';
  /**
   * Chạy TRƯỚC khi mở nét, với mẫu con trỏ lúc bấm xuống. Trả `false` là TỪ CHỐI nét (Healing
   * chưa chọn nguồn, Alt+bấm đặt nguồn). Đây là chỗ duy nhất người gọi được chen vào đường con
   * trỏ — không ai được dựng handler `pointerdown` thứ hai.
   */
  truocKhiVe?: (d: DiemNet, e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  /** Gọi MỘT lần khi nhả chuột, với toàn bộ chấm của nét. Nét rỗng thì không gọi. */
  onCommit: (points: number[]) => void;
  /** HM-RT-30 — chuyển thẳng xuống `useNetVe` (dây làm mượt / chuột phải kéo). Vắng = như cũ. */
  lamMuot?: number;
  keoPhai?: KeoPhai;
}

export interface BrushStroke {
  svgRef: React.RefObject<SVGSVGElement | null>;
  /** Nét đang vẽ, cùng định dạng sẽ commit. Rỗng khi không kéo. */
  stroke: number[];
  /** Con trỏ trong khung ảnh, đơn vị pixel màn — để vẽ vòng cọ (+ đầu cọ khi làm mượt). */
  cursor: ConTro | null;
  /** Bán kính cọ đã đổi ra pixel màn. */
  rPx: number;
  /** Đang giữ chuột trong một nét. */
  dangVe: boolean;
  /** Toàn bộ handler + `touch-action`/`user-select` + `data-stops-pan`. Rải nguyên cụm lên `<svg>`. */
  props: NetVe['props'];
}

/**
 * Cơ học thu nét. Không vẽ gì — người gọi tự quyết định hình dạng hiển thị.
 */
export function useBrushStroke({
  drawW, drawH, radius, layout = 'xyr', truocKhiVe, onCommit, lamMuot, keoPhai,
}: BrushStrokeOptions): BrushStroke {
  /* r lưu theo tỉ lệ CẠNH DÀI ảnh (quy ước engine) → đổi ra pixel màn cũng nhân cạnh dài. */
  const longEdge = Math.max(drawW, drawH);
  const rPx = Math.max(4, radius * longEdge);
  const step = layout === 'xyr' ? 3 : 2;

  /* Nét đang vẽ (triplet/cặp phẳng) + vị trí con trỏ cho vòng cọ. State thường là đủ: một nét
     chỉ có vài chục chấm, và React 19 tự hạ độ ưu tiên sự kiện pointer không-tin-cậy. */
  const [stroke, setStroke] = React.useState<number[]>([]);
  /* Bản nháp đồng bộ của nét — pointermove bắn nhanh hơn chu kỳ render, đọc từ state sẽ mất
     chấm; ref là nguồn sự thật trong lúc kéo, state chỉ để vẽ. */
  const draft = React.useRef<number[]>([]);
  /* Khung hình đang chờ của phép tiết chế `setStroke` — xem khối ghi chú trong `append`. */
  const rafRef = React.useRef<number | null>(null);
  /* NEO của phép rải dấu, hệ THẬT (chưa chiếu vào khung ảnh). Đây là chỗ chữa R1: bản trước lấy
     chấm ĐÃ LƯU (đã kẹp về biên) làm neo, nên rà ra ngoài rìa là mọi mẫu dồn về một điểm trên
     biên và quãng đo được ngắn hơn quãng thật. Xem `canvas/useNetVe.ts`. */
  const neo = React.useRef<{ x: number; y: number } | null>(null);

  /* Props sống cho handler mức window — closure đăng ký lúc bấm xuống nhưng radius/onCommit đổi
     theo render. Cùng lý do với `live` bên `CropOverlay`. */
  const liveRef = React.useRef({ radius, drawW, drawH, rPx, onCommit, step, truocKhiVe });
  liveRef.current = { radius, drawW, drawH, rPx, onCommit, step, truocKhiVe };

  /* KHỔ KHUNG CỦA NÉT ĐANG VẼ — chép từ `DiemNet.W/H` (hộp `useNetVe` đóng băng lúc bấm xuống),
     KHÔNG đọc `liveRef.drawW/drawH`. Cả nét phải chia cho cùng một mẫu số: khổ ảnh đổi được
     giữa nét (panel co giãn, ảnh vừa nạp xong) và bản trước chia mỗi mẫu cho một số khác nhau —
     nguyên nhân R5 của bug «cọ giật ở rìa», xem `canvas/useNetVe.ts`. */
  const khung = React.useRef({ W: 1, H: 1 });

  /** Đắp MỘT chấm đã chiếu (px khung ảnh) vào bản nháp, đổi ra tỉ lệ 0..1. */
  const datChot = React.useCallback((qx: number, qy: number) => {
    const { radius: rad, step: st } = liveRef.current;
    const { W: w, H: h } = khung.current;
    const d = draft.current;
    d.push(Math.round((qx / w) * 1e4) / 1e4, Math.round((qy / h) * 1e4) / 1e4);
    if (st === 3) d.push(rad);
  }, []);

  /*
   * Mật độ stamp 45% bán kính, và NỘI SUY khi con trỏ nhảy xa — như Photoshop. Không nội suy thì
   * một cú kéo nhanh cho ra chấm cách nhau vài lần bán kính: UI vẽ polyline nên trông liền, nhưng
   * engine đắp đĩa theo từng chấm nên cái lỗ thật bị ĐỨT QUÃNG — nét vẽ và kết quả nói hai chuyện
   * khác nhau. Phép rải nằm ở `raiDau` (dùng chung với Bóp mặt và mặt vẽ Design): bước ĐÚNG `gap`
   * pixel trong hệ THẬT rồi mới chiếu vào khung, nên hai chấm liền kề không bao giờ xa hơn `gap`
   * kể cả khi con trỏ đi vòng ngoài rìa rồi quay vào (R2).
   */
  const append = React.useCallback((d: DiemNet) => {
    const { rPx: r } = liveRef.current;
    const w = d.W;
    const h = d.H;
    if (w <= 0 || h <= 0) return;
    khung.current = { W: w, H: h };
    const truoc = draft.current.length;
    neo.current = raiDau(
      neo.current,
      { x: d.xThat, y: d.yThat },
      r * STAMP_SPACING,
      w,
      h,
      datChot,
    );
    if (draft.current.length === truoc) return;
    /*
     * TIẾT CHẾ THEO NHỊP MÀN HÌNH — bản trước gọi `setStroke` ngay trong mỗi `pointermove`.
     *
     * Trackpad và bút bắn 120–240 sự kiện/giây, còn màn hình chỉ vẽ được 60. Mỗi lần đặt state
     * là một lượt render React cho cả cây overlay, tức 2–4 lượt bị vứt đi cho mỗi khung hình
     * thật sự thấy được. Trên Chromium (bản dev) còn nuốt được; trên WKWebView của bản cài thì
     * đó là một phần của cái lag Đại ca báo — bản cài chậm mà engine đo được BẰNG NHAU (khung
     * lặp 7,5 ms so với 7,6 ms), nên chi phí nằm ở lớp vẽ chứ không ở Python.
     *
     * `draft.current` vẫn nhận ĐỦ mọi chấm ngay lập tức — nó là nguồn sự thật đi vào `onCommit`,
     * nên tiết chế ở đây KHÔNG làm mất một chấm nào của nét vẽ; nó chỉ bỏ bớt lượt VẼ LẠI.
     */
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        setStroke([...draft.current]);
      });
    }
  }, [datChot]);

  /* Huỷ khung đang chờ khi component chết giữa nét — gọi `setState` sau unmount là cảnh báo
     React, và ở đây còn là một lượt vẽ cho một cái cây không còn trên màn. */
  React.useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }, []);

  /* TOÀN BỘ cơ học con trỏ (capture, listener mức window, hộp toạ độ chụp một lần, mở gói
     `getCoalescedEvents`, khoá khung xem, `touch-action`) nằm ở `useNetVe` — dùng chung với
     Bóp mặt, Chỉnh nền và mặt vẽ Design. Xem khối ghi chú đầu file đó cho bốn nguyên nhân R1–R4
     của bug «cọ giật ở rìa». */
  const net = useNetVe({
    drawW,
    drawH,
    lamMuot,
    keoPhai,
    batDau: React.useCallback((d: DiemNet, e: React.PointerEvent<SVGSVGElement>) => {
      if (liveRef.current.truocKhiVe?.(d, e) === false) return false;
      draft.current = [];
      neo.current = null;
      append(d);
      return true;
    }, [append]),
    keo: append,
    ketThuc: React.useCallback(() => {
      /* MỘT commit cho cả nét — thành một bước undo duy nhất, và engine chỉ chạy lại một lần.
         `pointercancel`/`blur` cũng CHỐT nét thay vì vứt: hệ điều hành cướp con trỏ giữa chừng
         không phải lỗi của người dùng — công sức rà đến đâu giữ đến đó. */
      if (draft.current.length) liveRef.current.onCommit([...draft.current]);
      draft.current = [];
      neo.current = null;
      setStroke([]);
    }, []),
  });

  return { svgRef: net.svgRef, stroke, cursor: net.conTro, rPx, dangVe: net.dangVe, props: net.props };
}

/**
 * NÉT ĐANG VẼ: MỘT đường liền bo tròn hai đầu — không phải chuỗi đĩa chồng nhau. Phản hồi
 * nguyên văn: "nét brush hiển thị thành nhiều hình tròn chồng nối tiếp nhau, tạo cảm giác
 * thiếu liền mạch". Engine vẫn nhận danh sách chấm (định dạng không đổi); chỉ phần VẼ gộp
 * chúng thành polyline với `strokeWidth = 2r` + round cap/join — đúng cách Photoshop hiển thị
 * nét cọ. Nét một chấm (bấm không kéo) vẫn là một chấm tròn.
 */
export function StrokeShape({
  stroke, step, drawW, drawH, rPx, color,
}: {
  stroke: number[]; step: 2 | 3; drawW: number; drawH: number; rPx: number; color: string;
}) {
  if (stroke.length === step) {
    return <circle cx={stroke[0] * drawW} cy={stroke[1] * drawH} r={rPx} fill={color} />;
  }
  if (stroke.length <= step) return null;
  let d = '';
  for (let i = 0; i + step - 1 < stroke.length; i += step) {
    d += `${i === 0 ? 'M' : 'L'}${(stroke[i] * drawW).toFixed(1)} ${(stroke[i + 1] * drawH).toFixed(1)}`;
  }
  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={2 * rPx}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

/**
 * Vòng cọ hai nét (tối ngoài, sáng trong) — thấy được trên cả phông trắng lẫn đen. `dau` (HM-RT-30):
 * đầu cọ khi đang vẽ có làm mượt — vẽ sợi dây nối nó với con trỏ, cùng hai nét tối/sáng.
 */
export function BrushCursor({ x, y, rPx, dau }: { x: number; y: number; rPx: number; dau?: { x: number; y: number } }) {
  return (
    <g pointerEvents="none">
      {dau ? (
        <>
          <line x1={dau.x} y1={dau.y} x2={x} y2={y} stroke="rgba(0,0,0,.55)" strokeWidth={2.5} />
          <line x1={dau.x} y1={dau.y} x2={x} y2={y} stroke="#fff" strokeWidth={1} />
        </>
      ) : null}
      <circle cx={x} cy={y} r={rPx + 0.75} fill="none" stroke="rgba(0,0,0,.55)" strokeWidth={2.5} />
      <circle cx={x} cy={y} r={rPx} fill="none" stroke="#fff" strokeWidth={1.25} />
      <circle cx={x} cy={y} r={1} fill="#fff" />
    </g>
  );
}

export interface SpotOverlayProps {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
  /** Danh sách PHẲNG [x,y,r, …] — đúng định dạng `background.spots` trong cây tham số. */
  spots: number[];
  /** Bán kính cọ, theo tỉ lệ cạnh dài ảnh. */
  radius: number;
  onChange: (next: number[]) => void;
}

export function SpotOverlay({ left, top, drawW, drawH, spots, radius, onChange }: SpotOverlayProps) {
  const t = useT();
  /* `spots` phải đọc qua ref: `onCommit` được gọi từ listener mức window đăng ký lúc bấm xuống,
     nên closure của nó giữ bản `spots` CŨ. Đây đúng là lỗi `liveRef` bên trong hook đang chống,
     chỉ là ở tầng người gọi. */
  const live = React.useRef({ spots, onChange });
  live.current = { spots, onChange };

  const brush = useBrushStroke({
    drawW,
    drawH,
    radius,
    layout: 'xyr',
    onCommit: React.useCallback((pts: number[]) => {
      live.current.onChange([...live.current.spots, ...pts]);
    }, []),
  });

  return (
    <svg
      ref={brush.svgRef}
      className="absolute z-10 cursor-none"
      {...brush.props}
      style={{ ...brush.props.style, left: `${left}px`, top: `${top}px`, width: `${drawW}px`, height: `${drawH}px` }}
      role="application"
      aria-label={t('Brush over leftover background to erase it')}
    >
      {/* NỘI DUNG bị cắt trong lòng ảnh, VÒNG CỌ thì không — xem `KhungCatNet`. */}
      <KhungCatNet W={drawW} H={drawH}>
        <StrokeShape
          stroke={brush.stroke}
          step={3}
          drawW={drawW}
          drawH={drawH}
          rPx={brush.rPx}
          color="rgba(21,112,239,.30)"
        />
      </KhungCatNet>
      {brush.cursor && <BrushCursor x={brush.cursor.x} y={brush.cursor.y} rPx={brush.rPx} />}
    </svg>
  );
}
