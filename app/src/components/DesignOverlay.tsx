/**
 * DESIGN OVERLAY — lớp vẽ + thao tác layer design trên ảnh. MẶT TIỀN (05/09/2026, thay khối).
 *
 * Chữ ký GIỮ NGUYÊN cho ba chỗ mount (`Viewer` · `CollageCanvas` · `Filmstrip ×2`) và gate
 * `check:retouch:cove` (`PaintSurface`): `<DesignOverlay left top drawW drawH staticDoc?>`.
 * The body is Fabric.js 7.4 (MIT) in `components/design/`; why Fabric, and the measurements
 * behind it, are in the header of `design/napFabric.ts`.
 *
 * File này chỉ còn giữ ba luật của bản cũ mà không thuộc về thư viện:
 *   · A7 — nhánh `staticDoc` không đọc selection, không chrome, không `setFrame`, chỉ hỏi «doc có
 *     layer visible không» (bỏ qua `showDesign`, `photoId`, tab);
 *   · A8 — ẩn toàn bộ khi: không `photoId` · `showDesign=false` · khung chưa cắt (`section==='crop'
 *     && cropEditing` hoặc `section==='bg' && bgSpotPick`) · doc rỗng và không phải tab Thiết kế;
 *   · A9/A6 — `editable = !staticDoc && section==='design'`; bản tương tác GHI `setFrame(w,h)` cho
 *     panel làm toán trên cùng hệ px (bản tĩnh KHÔNG ghi: nó chạy ở khổ file/thumbnail).
 *
 * Fabric nạp ĐỘNG: chưa có (hoặc jsdom không có canvas 2D) thì mặt tiền vẽ RỖNG nhưng vẫn công bố
 * khung — sáu gate jsdom chạy y nguyên mọi phép hành vi cũ.
 */
import React from 'react';

import { docOf, useDesignStore } from '../store/useDesignStore';
import { useStore } from '../store/useStore';
import { CanvasSky } from './design/CanvasSky';
import { CanvasTinh } from './design/CanvasTinh';
import { useFabric } from './design/napFabric';
import type { DesignDoc } from '../lib/design';

export { PaintSurface } from './design/MatVe';

interface DesignOverlayProps {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
  /**
   * BẢN DỰNG TĨNH (thumbnail Filmstrip) — truyền doc vào là component thôi đọc store và thôi vẽ
   * chrome: chỉ còn NỘI DUNG. Đường XUẤT không mount component này nữa (`lib/designRaster.ts` →
   * `design/xuat.ts` dựng thẳng bằng cùng bảy lớp đối tượng).
   */
  staticDoc?: DesignDoc;
}

export function DesignOverlay({ left, top, drawW, drawH, staticDoc }: DesignOverlayProps) {
  const F = useFabric();
  const photoId = useStore((s) => s.photoId);
  const section = useStore((s) => s.section);
  const cropEditing = useStore((s) => s.cropEditing);
  const bgSpotPick = useStore((s) => s.bgSpotPick);
  const docs = useDesignStore((s) => s.docs);
  const showDesign = useDesignStore((s) => s.showDesign);
  const setFrame = useDesignStore((s) => s.setFrame);

  const laTinh = !!staticDoc;
  React.useEffect(() => {
    // Bản dựng tĩnh KHÔNG được công bố khung — panel đang làm toán trên khung MÀN HÌNH.
    if (laTinh) return;
    setFrame(drawW, drawH);
  }, [laTinh, drawW, drawH, setFrame]);

  const uncroppedFrame = (section === 'crop' && cropEditing) || (section === 'bg' && bgSpotPick);
  const editable = !staticDoc && section === 'design';
  const doc = staticDoc ?? docOf(docs, photoId);

  if (staticDoc) {
    if (!doc.layers.some((l) => l.visible)) return null;
    if (!F || drawW <= 0 || drawH <= 0) return null;
    return (
      <div className="absolute" style={{ left, top, width: drawW, height: drawH, pointerEvents: 'none' }}>
        <CanvasTinh F={F} drawW={drawW} drawH={drawH} doc={doc} />
      </div>
    );
  }
  if (!photoId || !showDesign || uncroppedFrame || (!doc.layers.length && !editable)) return null;
  if (!F || drawW <= 0 || drawH <= 0) return null;
  return <CanvasSky F={F} left={left} top={top} drawW={drawW} drawH={drawH} photoId={photoId} doc={doc} editable={editable} />;
}
