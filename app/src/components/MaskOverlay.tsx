/**
 * LỚP BẮT NÉT CỦA CỌ TÔ HIỆU ỨNG CỤC BỘ (P0 đợt 9) — một cọ dùng chung cho MỌI nhóm.
 *
 * Bấm nút Cọ trên tiêu đề một nhóm (Group.tsx) là cầm cọ này lên cho nhóm đó; nét vẽ ra mang
 * TÊN NHÓM trong mình và rơi vào `params.local.strokes` — danh sách phẳng chung, xem
 * `engine/retouch/localmask.py`. Ngữ nghĩa phía engine: có nét TÔ THÊM thì hiệu ứng chỉ áp
 * trong vùng nét; chỉ có nét TÔ BỚT thì toàn khung trừ vùng bớt; không nét nào thì như hôm qua.
 *
 * Đây là bản RÚT GỌN của `HealOverlay.BrushTool`: cùng `useBrushStroke` (mật độ stamp, nội suy,
 * listener mức window, một-nét-một-undo), bỏ toàn bộ chuyện nguồn/Alt+bấm — cọ này không có
 * nguồn. Khác duy nhất: các nét ĐÃ VẼ của nhóm đang cầm được vẽ mờ đè lên ảnh. Cọ vá không cần
 * điều đó vì kết quả vá nhìn thấy ngay trên da; còn «vùng được sharpen» thì mắt thường không
 * chỉ ra được biên — không vẽ mờ thì người dùng không có cách nào biết mình đã tô những đâu
 * để mà tô tiếp hay tô bớt.
 */
import React from 'react';

import { BrushCursor, StrokeShape, useBrushStroke } from './SpotOverlay';
import { LopNetThuTu } from './canvas/LopNetThuTu';
import { KhungCatNet } from './canvas/useNetVe';
import { useCoMuot } from '../lib/coMuot';
import { useT } from '../lib/i18n';
import { CLEANUP_GROUP, ORDERED_MASK_GROUPS, PROTECT_GROUP } from '../lib/types';
import type { LocalMaskStroke } from '../lib/types';

/* Tím = tô thêm (không lẫn với lam vá nhanh / hổ phách vá AI / lục clone) · đỏ = tô bớt. */
const ADD_LIVE = 'rgba(139,92,246,.30)';
const ERASE_LIVE = 'rgba(239,68,68,.30)';
const ADD_DONE = 'rgba(139,92,246,.14)';
const ERASE_DONE = 'rgba(239,68,68,.14)';
/* Xanh mòng két = vùng ĐƯỢC BẢO VỆ (MASK-01). Không lẫn với tím/đỏ của cọ hiệu ứng, lam vá
   nhanh, hổ phách vá AI, lục clone. Đậm hơn `ADD_DONE` vì đây là MỘT lớp phẳng đã gộp theo thứ
   tự (`LopNetThuTu`), không phải nhiều nét mờ chồng lên nhau tự đậm dần. */
const PROTECT_TINT = 'rgba(13,148,136,.34)';
/* Đỏ = tóc con sẽ bị vá — ĐÚNG màu lớp `stray` của `/hair/masks` (`hairrestore.LAYER_COLOR`:
   #ef4444). Cố ý trùng: người dùng bật lớp mask tóc con lên rồi tô thêm vào đó, hai vệt phải
   đọc ra là MỘT thứ. Alpha .30 nhạt hơn lớp engine (.86) để vẫn phân biệt được «máy tìm ra» và
   «tôi vừa tô», mà không phải bịa ra một màu thứ hai cho cùng một nghĩa. (HAIR-01, 18/09.) */
const CLEANUP_TINT = 'rgba(239,68,68,.30)';
/* Vệt của nét ĐANG KÉO khi tô BỚT trên lớp tóc con. KHÔNG dùng lại đỏ nhạt của cọ hiệu ứng:
   trên lớp này ĐỎ đã mang nghĩa «chỗ này sẽ bị vá», nên một vệt đỏ nữa nói ngược hẳn việc người
   dùng đang làm («giữ sợi này lại»). Và mạng lưới ĐỎ mà nét bớt đang khoét thường KHÔNG do
   người dùng tô (nó là mask detector, do lớp `/hair/masks` vẽ) nên `LopNetThuTu` không khoét
   được lỗ nào để nhìn — vệt này là thứ DUY NHẤT cho thấy cọ đang ăn. Xám trung tính: không lẫn
   với đỏ (tóc con), xanh mòng két (bảo vệ), tím (cọ hiệu ứng), lam/hổ phách/lục (ba cọ vá). */
const CLEANUP_ERASE_LIVE = 'rgba(226,232,240,.45)';

export interface MaskOverlayProps {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
  /** Nhóm đang cầm cọ — chốt vào TỪNG nét lúc nhả tay. Lớp này chỉ được gắn khi khác null. */
  group: string;
  /** Bán kính cọ, tỉ lệ cạnh dài. */
  radius: number;
  /** Chế độ TÔ BỚT — nét vẽ ra mang `erase: true`. */
  erase: boolean;
  strokes: LocalMaskStroke[];
  onChange: (next: LocalMaskStroke[]) => void;
  /** Phím `[` / `]` đổi cỡ cọ — store clamp, lớp này chỉ nhân/chia. */
  onRadiusChange?: (r: number) => void;
}

export function MaskOverlay({
  left, top, drawW, drawH, group, radius, erase, strokes, onChange, onRadiusChange,
}: MaskOverlayProps) {
  const t = useT();
  /* Đọc qua ref vì `onCommit` chạy từ listener mức window đăng ký lúc bấm xuống — closure của
     nó giữ bản CŨ. Cùng bài với `HealOverlay` và với `liveRef` bên trong hook. */
  const live = React.useRef({ strokes, onChange, group, radius, erase, onRadiusChange, drawW, drawH });
  live.current = { strokes, onChange, group, radius, erase, onRadiusChange, drawW, drawH };
  /* HM-RT-30 — dây làm mượt của CỌ NÀY (số ở `lib/coMuot.ts`, thanh ở `Group.BrushBar`); 0 = như cũ. */
  const lamMuot = useCoMuot('retouch.matNa');
  /** Bán kính lúc BẤM chuột phải — kéo tính từ đó. */
  const rLuc = React.useRef<number | null>(null);

  /* GIỮ ALT = TÔ BỚT — cùng quy ước «Alt đảo cọ↔tẩy» của cọ vẽ Design, không bịa quy ước mới.
     Chế độ của MỘT nét chốt lúc BẤM XUỐNG (nhả Alt giữa nét không đổi nét đang vẽ dở). */
  const [altHeld, setAltHeld] = React.useState(false);
  const strokeErase = React.useRef(false);

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltHeld(true);
      if (e.key === '[' || e.key === ']') {
        /* Đang gõ trong ô nhập thì `[`/`]` là ký tự, không phải lệnh — cùng cửa chặn của `?`. */
        const el = e.target as HTMLElement | null;
        if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
        const { radius: r, onRadiusChange: fire } = live.current;
        fire?.(e.key === '[' ? r / 1.2 : r * 1.2);
      }
    };
    const up = (e: KeyboardEvent) => { if (e.key === 'Alt') setAltHeld(false); };
    const drop = () => setAltHeld(false);   // ⌘Tab rời app giữa lúc giữ Alt — không kẹt chế độ bớt
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', drop);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', drop);
    };
  }, []);

  const brush = useBrushStroke({
    drawW,
    drawH,
    radius,
    layout: 'xy',
    lamMuot,
    /* CHUỘT PHẢI KÉO NGANG đổi cỡ (HM-RT-30) — đi qua ĐÚNG cửa `onRadiusChange` của phím `[` `]`
       (store kẹp), mép vòng cọ theo tay: 1 px kéo = 1 px bán kính. Cọ này không có độ mềm nên Shift
       không đổi gì thêm. Không có cửa đổi cỡ thì chuột phải y như cũ. */
    keoPhai: onRadiusChange
      ? {
        batDau: () => { rLuc.current = live.current.radius; },
        keo: (dx: number) => {
          const r0 = rLuc.current;
          const { onRadiusChange: fire, drawW: w, drawH: h } = live.current;
          if (r0 === null || !fire) return;
          const canh = Math.max(1, w, h);
          fire((r0 * canh + dx) / canh);
        },
        ketThuc: () => { rLuc.current = null; },
      }
      : undefined,
    /* Chế độ của MỘT nét chốt tại đây, trong đường con trỏ DÙNG CHUNG — không dựng thêm một
       handler `pointerdown` thứ hai bên ngoài hook (bài học bug «cọ giật ở rìa» 04/09: mỗi
       handler riêng là một hệ toạ độ riêng). Xem `canvas/useNetVe.ts`. */
    truocKhiVe: React.useCallback((_d: unknown, e: React.PointerEvent<SVGSVGElement>) => {
      strokeErase.current = live.current.erase !== e.altKey;
    }, []),
    onCommit: React.useCallback((points: number[]) => {
      if (points.length < 2) return;
      const { strokes: cur, onChange: fire, group: g, radius: r } = live.current;
      /* MỘT nét = MỘT phần tử = MỘT bước undo. `group`/`radius`/chế độ CHỐT vào nét tại đây:
         đổi nhóm hay nhả Alt sau đó không được phép sửa lại việc đã làm. */
      fire([...cur, { group: g, radius: r, points, enabled: true, erase: strokeErase.current }]);
    }, []),
  });

  /* Màu nét/con trỏ nói đúng chế độ SẼ vẽ: đang kéo thì theo nét đã chốt, đang rê thì theo Alt. */
  const showErase = brush.stroke.length >= 2 ? strokeErase.current : erase !== altHeld;

  /* Chỉ nét của NHÓM ĐANG CẦM — nét của nhóm khác hiện lên đây là người dùng tưởng nhầm vùng
     sharpen của mình gồm cả vùng vừa tô cho noise. */
  const done = strokes.filter((s) => s.enabled && s.group === group);
  const longEdge = Math.max(drawW, drawH);
  /* Nhóm CÓ THỨ TỰ (cọ Bảo vệ…): vẽ vùng RỐT CUỘC được tô, không vẽ từng nét mờ — xem
     `canvas/LopNetThuTu`. Nét đang kéo đi cùng vào lớp ấy để nét bớt khoét lỗ thật ngay lúc vẽ. */
  const ordered = ORDERED_MASK_GROUPS.has(group);
  const laBaoVe = group === PROTECT_GROUP;
  const laTocCon = group === CLEANUP_GROUP;

  return (
    <svg
      ref={brush.svgRef}
      className="absolute z-10 cursor-none"
      {...brush.props}
      style={{ ...brush.props.style, left: `${left}px`, top: `${top}px`, width: `${drawW}px`, height: `${drawH}px` }}
      role="application"
      /* Cùng khuôn với HealOverlay: khoá tiếng Anh, bản Việt ở `i18n.retouch.ts` (12/09). */
      aria-label={laBaoVe
        ? (showErase
          ? t('Brush over a protected area to unprotect it — release Alt to protect again')
          : t('Brush over the area skin cleanup must not touch — hold Alt to unprotect, [ ] resize the brush'))
        : laTocCon
          ? (showErase
            ? t('Brush over a strand to take it back out of the stray-hair mask — release Alt to add again')
            : t('Brush over a stray hair the detector missed — hold Alt to take one back out, [ ] resize the brush'))
        : showErase
          ? t('Brush over the area to take this group\u2019s effect AWAY — release Alt to paint it back on')
          : t('Brush over the area to apply this group\u2019s effect — hold Alt to erase, [ ] resize the brush')}
    >
      {/* NỘI DUNG bị cắt trong lòng ảnh, VÒNG CỌ thì không — xem `KhungCatNet`. */}
      <KhungCatNet W={drawW} H={drawH}>
      {/* Vùng ĐÃ tô, vẽ mờ — xem khối ghi chú đầu file vì sao cọ này cần còn cọ vá thì không. */}
      {ordered ? (
        <LopNetThuTu
          drawW={drawW}
          drawH={drawH}
          strokes={done}
          live={brush.stroke.length >= 2 ? { points: brush.stroke, rPx: brush.rPx, erase: showErase } : null}
          tint={laTocCon ? CLEANUP_TINT : PROTECT_TINT}
        />
      ) : (
        <g pointerEvents="none">
          {done.map((s, i) => (
            <StrokeShape
              key={i}
              stroke={s.points}
              step={2}
              drawW={drawW}
              drawH={drawH}
              rPx={s.radius * longEdge}
              color={s.erase ? ERASE_DONE : ADD_DONE}
            />
          ))}
        </g>
      )}

      {/* Nhóm có thứ tự: nét THÊM đang kéo đã nằm trong lớp trên; nét BỚT vẫn vẽ thêm một vệt
          đỏ nhạt — bớt ở chỗ chưa tô gì thì lỗ khoét vô hình, người dùng phải thấy cọ đang ăn. */}
      {!ordered || showErase ? (
        <StrokeShape
          stroke={brush.stroke}
          step={2}
          drawW={drawW}
          drawH={drawH}
          rPx={brush.rPx}
          color={showErase
            ? (laTocCon ? CLEANUP_ERASE_LIVE : ordered ? ERASE_DONE : ERASE_LIVE)
            : ADD_LIVE}
        />
      ) : null}
      </KhungCatNet>

      {brush.cursor && <BrushCursor x={brush.cursor.x} y={brush.cursor.y} rPx={brush.rPx} dau={brush.cursor.dau} />}
    </svg>
  );
}
