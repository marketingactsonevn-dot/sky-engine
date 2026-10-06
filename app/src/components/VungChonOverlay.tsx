/**
 * LỚP PHỦ «VÙNG SẼ XOÁ» CỦA TAB AI (05/09 — FEEDBACK §1.4). CHỈ ĐỌC, KHÔNG BẮT CHUỘT.
 *
 * VÌ SAO CẦN MỘT LỚP RIÊNG khi `MaskOverlay` đã vẽ nét: lớp ấy chỉ được gắn khi ĐANG CẦM CỌ
 * (`maskGroup` khác null), và nó là mặt bấm — gắn nó chỉ để nhìn là cướp chuột của khung xem.
 * Còn việc của lớp này là trả lời một câu mà §1.4 hỏi: *«chọn một vật thể phải hiện rõ vùng
 * của nó trên canvas»* — nghĩa là phải hiện cả khi tay không cầm cọ, và phải là ĐÚNG thứ sẽ đi
 * sang engine.
 *
 * MỘT PHÉP TÍNH, KHÔNG PHẢI HAI: vùng phủ = `gotMatNa(sổ nét, khổ ảnh)` — chính biểu thức mà
 * `chayXoa` dùng để dựng mặt nạ gửi đi. Vẽ sổ nét thô rồi «trừ tô bớt bằng mắt» là một phép
 * tính thứ hai, và hai phép tính là hai câu trả lời sớm muộn khác nhau.
 *
 * MÀU: `--color-brand` cho vùng đang chọn (xanh = màu của lựa chọn, đúng `ListRow selected`),
 * phủ ở opacity NHÓM (`<g opacity>`) chứ không ở từng nét — nét máy sinh chồng mép nhau, và
 * alpha từng nét thì chỗ chồng đậm gấp đôi thành vằn ngang. Hộp đang rê chuột trong danh sách
 * vẽ nét đứt cùng màu: «đây là chỗ nó SẼ phủ nếu bấm».
 *
 * Khi ĐANG cầm cọ, `MaskOverlay` đã vẽ nét (tím) — lớp này bỏ phần phủ, chỉ giữ khung hộp, để
 * không có hai lớp màu chồng lên cùng một mặt nạ.
 */
import React from 'react';

import { StrokeShape } from './SpotOverlay';
import { KhungCatNet } from './canvas/useNetVe';
import {
  gotMatNa, idVatThe, useAiEraseStrokes, useHopDo, useHoverVatThe, useVatTheChon, type KhoKhung,
} from '../lib/aiErase';

export interface VungChonOverlayProps {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
  /** Khổ THẬT của ảnh — `gotMatNa` gọt theo pixel thật, cùng số `chayXoa` dùng. */
  kho: KhoKhung;
  /** Ảnh đang mở — danh sách dò khoá theo ảnh. */
  anh: string | null;
  /** Đang cầm cọ: `MaskOverlay` đã vẽ nét, lớp này chỉ vẽ khung hộp. */
  dangCamCo: boolean;
  /**
   * PHẦN NHÌN THẤY của hộp, px trong hệ lớp phủ (RT-03, 06/09). Vắng = trọn hộp.
   *
   * Lớp này vẽ trong hệ ảnh GỐC (`aiErase` giữ nét và hộp vật thể theo pixel thật của file),
   * nên khi ảnh đã cắt thì `Viewer` trao cho nó hộp bằng CẢ khung gốc — chỉ hộp cắt mới nằm
   * trên màn. Không có cửa này thì vùng-sẽ-xoá vẽ tràn ra vùng xám quanh ảnh.
   *
   * Bốn lớp phủ CỌ không cần cửa này: chúng nhận hộp đúng bằng ảnh đang hiện và nét đã được
   * `Viewer` đổi hệ sẵn. Xem khối phép chiếu trong `Viewer.tsx`.
   */
  cat?: { x: number; y: number; w: number; h: number } | null;
}

export function VungChonOverlay({
  left, top, drawW, drawH, kho, anh, dangCamCo, cat = null,
}: VungChonOverlayProps) {
  const net = useAiEraseStrokes();
  const vatThe = useVatTheChon();
  const hover = useHoverVatThe();
  const hop = useHopDo(anh);

  /* Cha trao một object MỚI ở mỗi lượt render, nên mảng phụ thuộc buộc phải kê `kho.w`/`kho.h`
     trong khi thân memo lại đọc cả `kho` — nói một đằng đọc một nẻo. Giữ một bản CỦA MÌNH, ổn
     định theo đúng hai con số ấy, rồi memo phụ thuộc vào chính cái nó đọc. */
  const khoOn = React.useMemo(() => ({ w: kho.w, h: kho.h }), [kho.w, kho.h]);
  const vung = React.useMemo(
    () => (dangCamCo ? [] : gotMatNa(net, khoOn).filter((s) => s.enabled && !s.erase)),
    [net, khoOn, dangCamCo],
  );
  const longEdge = Math.max(drawW, drawH);
  const hopHover = hover !== null ? (hop?.find((b) => idVatThe(b) === hover) ?? null) : null;
  const daChon = new Set(vatThe.map((v) => v.id));

  if (vung.length === 0 && vatThe.length === 0 && hopHover === null) return null;

  return (
    <svg
      className="pointer-events-none absolute z-10"
      style={{ left: `${left}px`, top: `${top}px`, width: `${drawW}px`, height: `${drawH}px` }}
      aria-hidden="true"
    >
      <KhungCatNet
        W={cat ? cat.w : drawW}
        H={cat ? cat.h : drawH}
        x={cat ? cat.x : 0}
        y={cat ? cat.y : 0}
      >
        {/* Vùng SẼ XOÁ — đúng mặt nạ gửi đi. */}
        <g opacity={0.32} fill="var(--color-brand)" stroke="var(--color-brand)">
          {vung.map((s, i) => (
            <StrokeShape
              key={i}
              stroke={s.points}
              step={2}
              drawW={drawW}
              drawH={drawH}
              rPx={s.radius * longEdge}
              color="var(--color-brand)"
            />
          ))}
        </g>
        {/* Khung hộp của vật thể ĐANG CHỌN — viền mảnh, để mắt còn thấy mép vật dưới lớp phủ. */}
        {vatThe.map((v) => {
          const [x, y, w, h] = v.hop.hopTyLe;
          return (
            <rect
              key={v.id}
              x={x * drawW}
              y={y * drawH}
              width={w * drawW}
              height={h * drawH}
              rx={3}
              fill="none"
              stroke="var(--color-brand)"
              strokeWidth={1.5}
              opacity={0.9}
            />
          );
        })}
        {/* Hộp đang rê chuột trong danh sách — nét đứt + tint nhạt: «bấm là phủ chỗ này». */}
        {hopHover !== null && !daChon.has(hover ?? '') ? (
          <rect
            x={hopHover.hopTyLe[0] * drawW}
            y={hopHover.hopTyLe[1] * drawH}
            width={hopHover.hopTyLe[2] * drawW}
            height={hopHover.hopTyLe[3] * drawH}
            rx={3}
            fill="var(--color-brand)"
            fillOpacity={0.12}
            stroke="var(--color-brand)"
            strokeWidth={2}
            strokeDasharray="6 4"
          />
        ) : hopHover !== null ? (
          <rect
            x={hopHover.hopTyLe[0] * drawW}
            y={hopHover.hopTyLe[1] * drawH}
            width={hopHover.hopTyLe[2] * drawW}
            height={hopHover.hopTyLe[3] * drawH}
            rx={3}
            fill="none"
            stroke="var(--color-brand)"
            strokeWidth={2.5}
          />
        ) : null}
      </KhungCatNet>
    </svg>
  );
}
