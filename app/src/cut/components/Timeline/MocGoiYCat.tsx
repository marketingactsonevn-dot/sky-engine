/**
 * MỐC GỢI Ý CẮT TRÊN THƯỚC (HM-FC-21) — vẽ trong hàng thước `data-cut-ruler`.
 *
 * Hai loại dấu, không lẫn với REC (vạch `bg-brand` xuyên cả pane) hay vạch thước (`border-hairline`):
 *   · CẮT CẢNH — vạch ngắn 2 px `bg-warn-ink` sát MÉP TRÊN thước (vạch thước thì đứng ở đáy).
 *     W02: cắt rơi GIỮA LỜI (lời của file đã biết từ «Nghe ra chữ») vẽ MỜ (`bg-warn-ink/40`,
 *     `data-moc-goi-y="cat-loi"`) — vẫn là mốc, nam châm vẫn hít, nhưng «Chẻ theo cảnh» không chẻ ở đó.
 *   · ĐOẠN ĐEN — dải 4 px `bg-ink-soft/50` sát mép trên, đúng bề ngang đoạn đen trên timeline.
 *
 * Tự đăng ký store (cùng lẽ `SnapGuide`/`Playhead`): KHÔNG đọc `currentTime`, nên phát video không
 * vẽ lại nó; chỉ vẽ lại khi clip, nguồn hoặc kết quả quét đổi. Chưa quét ⇒ `null`, không một nút DOM.
 * Mốc đi qua CHÍNH hàm `mocTrenTimeline` mà nam châm (`collectSnapEdges`) đọc — vạch trên thước và
 * chỗ hít là một con số.
 */
import React from 'react';

import type { GoiYCat } from '../../core/ranhCanh';
import { duongCuaClip, goiYKemLoi, mocGoiYTrenTimeline, useGoiYCat } from '../../store/goiYCat';
import { useStore } from '../../store/useStore';
import { giayThuocTaiNguon } from '../../core/segmentQueries';

interface Props {
  pixelsPerSecond: number;
}

export function MocGoiYCat({ pixelsPerSecond }: Props) {
  const theoDuong = useGoiYCat((s) => s.theoDuong);
  const segments = useStore((s) => s.segments);
  const sources = useStore((s) => s.sources);

  const [cat, catLoi] = React.useMemo(() => {
    if (theoDuong.size === 0) return [[], []];
    // Chỉ CẮT CẢNH: mép đen đã có dải của nó, vẽ thêm vạch ở hai đầu dải là nói một điều hai lần.
    // W02: tách cắt giữa lời ra một bộ riêng. Chưa có lời nào ⇒ `goiYKemLoi` trả chính bảng, không cắt nào
    // mang cờ ⇒ bộ thứ nhất y hệt trước W02, bộ thứ hai rỗng.
    const bang = goiYKemLoi(theoDuong, segments, sources);
    const chiCat = new Map<string, GoiYCat>();
    const chiCatLoi = new Map<string, GoiYCat>();
    for (const [d, g] of bang) {
      chiCat.set(d, { ...g, den: [], cat: g.cat.filter((c) => c.trongLoi !== true) });
      const loi = g.cat.filter((c) => c.trongLoi === true);
      if (loi.length > 0) chiCatLoi.set(d, { ...g, den: [], cat: loi });
    }
    return [mocGoiYTrenTimeline(chiCat, segments, sources), mocGoiYTrenTimeline(chiCatLoi, segments, sources)];
  }, [theoDuong, segments, sources]);

  const den = React.useMemo(() => {
    if (theoDuong.size === 0) return [];
    const ra: Array<{ tu: number; den: number }> = [];
    for (const seg of segments) {
      if (seg.isGroup) continue;
      const g = theoDuong.get(duongCuaClip(sources, seg));
      if (!g || g.den.length === 0) continue;
      for (const d of g.den) {
        const tu = Math.max(d.tu, seg.startTime);
        const het = Math.min(d.den, seg.endTime);
        if (het <= tu) continue;
        ra.push({
          tu: giayThuocTaiNguon(seg, tu),
          den: giayThuocTaiNguon(seg, het),
        });
      }
    }
    return ra;
  }, [theoDuong, segments, sources]);

  if (cat.length === 0 && catLoi.length === 0 && den.length === 0) return null;
  return (
    <>
      {den.map((d, i) => (
        <div
          key={`d${i}`}
          aria-hidden
          data-moc-goi-y="den"
          style={{ left: `${d.tu * pixelsPerSecond}px`, width: `${Math.max(1, (d.den - d.tu) * pixelsPerSecond)}px` }}
          className="pointer-events-none absolute top-0 h-1 bg-ink-soft/50"
        />
      ))}
      {cat.map((t, i) => (
        <div
          key={`c${i}`}
          aria-hidden
          data-moc-goi-y="cat"
          style={{ left: `${t * pixelsPerSecond}px` }}
          className="pointer-events-none absolute top-0 h-2.5 w-0.5 -translate-x-1/2 bg-warn-ink"
        />
      ))}
      {catLoi.map((t, i) => (
        <div
          key={`l${i}`}
          aria-hidden
          data-moc-goi-y="cat-loi"
          style={{ left: `${t * pixelsPerSecond}px` }}
          className="pointer-events-none absolute top-0 h-2.5 w-0.5 -translate-x-1/2 bg-warn-ink/40"
        />
      ))}
    </>
  );
}
