/**
 * LỚP VẼ MASK CÓ THỨ TỰ — một hình cho «những nét tô rồi sửa» (SHARED-C, 18/09).
 *
 * Dùng chung cho cọ Bảo vệ (MASK-01), cọ sửa mask tóc con (HAIR-01) và vùng đóng băng của
 * Liquify (RS-02). Cả ba có cùng một luật bên engine (`localmask.build_edits`): đi theo ĐÚNG
 * thứ tự nét, nét THÊM → `max`, nét BỚT → nhân `(1 − m)`, nét SAU thắng nét trước.
 *
 * VÌ SAO KHÔNG VẼ NHƯ `MaskOverlay` CŨ (hai lớp mờ tím/đỏ chồng nhau): hai lớp mờ không có thứ
 * tự. «Bảo vệ → bỏ một góc → bảo vệ lại góc ấy» hiện lên là tím đè đỏ đè tím — người dùng không
 * đọc ra được góc ấy RỐT CUỘC có được bảo vệ hay không, mà đó là câu hỏi duy nhất lớp này phải
 * trả lời. Ở đây các nét được PHÁT LẠI theo thứ tự vào một `<mask>` SVG (thêm = trắng, bớt =
 * đen), rồi MỘT màu phủ được đổ qua mask ấy: chỗ nào có màu là chỗ engine coi là ĐÃ TÔ, đúng
 * từng nét. Nét đang kéo dở được phát lại SAU CÙNG nên người dùng thấy kết quả của nét mình
 * đang vẽ ngay lúc vẽ (nét bớt khoét lỗ thật, không phải một vệt đỏ đè lên).
 *
 * Mép mềm của engine (`PROTECT_FEATHER`) CỐ Ý không vẽ: nó trải RA NGOÀI vòng cọ, còn vùng có
 * màu ở đây là vùng được giữ NGUYÊN 100% — đúng lời hứa người dùng cần nhìn thấy.
 */
import React from 'react';

import { StrokeShape } from '../SpotOverlay';

export interface NetThuTu {
  /** [x0,y0, x1,y1, …] tỉ lệ 0..1 của khung đang vẽ (đã chiếu qua `khungNet` nếu có crop). */
  points: number[];
  /** Bán kính theo tỉ lệ CẠNH DÀI khung đang vẽ. */
  radius: number;
  erase: boolean;
}

export interface LopNetThuTuProps {
  drawW: number;
  drawH: number;
  /** Các nét ĐÃ chốt, theo đúng thứ tự trong `local.strokes`. */
  strokes: readonly NetThuTu[];
  /** Nét đang kéo dở (toạ độ tỉ lệ + bán kính PIXEL) — phát lại sau cùng. */
  live?: { points: number[]; rPx: number; erase: boolean } | null;
  /** Màu phủ của vùng đã tô — một màu, kèm alpha. */
  tint: string;
}

export function LopNetThuTu({ drawW, drawH, strokes, live, tint }: LopNetThuTuProps) {
  /* `useId` cho id của `<mask>`: hai lớp cùng sống (vd. vùng đóng băng + lớp khác) không được
     giẫm id của nhau. Dấu «:» của React không hợp lệ trong `url(#…)` ở vài engine SVG. */
  const id = `net-thu-tu-${React.useId().replace(/:/g, '')}`;
  const longEdge = Math.max(drawW, drawH);
  if (!strokes.length && !(live && live.points.length >= 2)) return null;
  return (
    <g pointerEvents="none">
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={drawW} height={drawH}>
          <rect x={0} y={0} width={drawW} height={drawH} fill="#000" />
          {strokes.map((s, i) => (
            <StrokeShape
              key={i}
              stroke={s.points}
              step={2}
              drawW={drawW}
              drawH={drawH}
              rPx={s.radius * longEdge}
              color={s.erase ? '#000' : '#fff'}
            />
          ))}
          {live && live.points.length >= 2 ? (
            <StrokeShape
              stroke={live.points}
              step={2}
              drawW={drawW}
              drawH={drawH}
              rPx={live.rPx}
              color={live.erase ? '#000' : '#fff'}
            />
          ) : null}
        </mask>
      </defs>
      <rect x={0} y={0} width={drawW} height={drawH} fill={tint} mask={`url(#${id})`} />
    </g>
  );
}
