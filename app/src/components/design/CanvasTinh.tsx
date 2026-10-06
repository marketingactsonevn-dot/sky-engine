/**
 * BẢN DỰNG TĨNH — thumbnail Filmstrip (trang trắng 40×52, lớp design trên ô ảnh).
 *
 * `StaticCanvas` của Fabric, không chuột, không chrome; cùng bảy lớp đối tượng và cùng `dongBoDoc`
 * với khung xem — thumbnail là CHÍNH bản vẽ thu nhỏ, không phải một bộ vẽ rút gọn thứ hai (luật
 * Filmstrip.tsx đã ghi cho bản cũ). Ảnh nguồn/bitmap cọ về muộn thì `chuanBiTatCa` gọi vẽ lại.
 */
import React from 'react';

import type { DesignDoc } from '../../lib/design';
import { chuanBiTatCa, dongBoDoc, taoTrangThai, xoaTrangThai, type TrangThaiDongBo } from './dongBo';
import { taoHoLop } from './doiTuong';
import type { FabricMod } from './napFabric';

export function CanvasTinh({ F, drawW, drawH, doc }: { F: FabricMod; drawW: number; drawH: number; doc: DesignDoc }) {
  const hostRef = React.useRef<HTMLDivElement>(null);
  const scRef = React.useRef<InstanceType<FabricMod['StaticCanvas']> | null>(null);
  const ttRef = React.useRef<TrangThaiDongBo>(taoTrangThai());
  const lop = React.useMemo(() => taoHoLop(F), [F]);

  React.useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const el = document.createElement('canvas');
    host.appendChild(el);
    const sc = new F.StaticCanvas(el, { enableRetinaScaling: true, renderOnAddRemove: false, width: 1, height: 1 });
    scRef.current = sc;
    const tt = taoTrangThai();
    ttRef.current = tt;
    return () => {
      scRef.current = null;
      xoaTrangThai(tt);
      void sc.dispose().catch(() => undefined);
      /* AN TOÀN Ở ĐÂY VÌ HOST NÀY RỖNG VỀ PHÍA REACT — `<div ref={hostRef} />` không có một con
         nào do React dựng, nên quét sạch chỉ chạm đúng canvas của Fabric. NGÀY NÀO THÊM CON
         (một nhãn, một lớp phủ) thì phải đổi sang cách gỡ đích danh của `CanvasSky` (xem khối
         dài ở lượt dọn bên đó): `replaceChildren()` bốc luôn node của React, React không cắm
         lại, và đó đúng là cách cọ tab Thiết kế đã chết một lần. */
      host.replaceChildren();
    };
  }, [F]);

  React.useLayoutEffect(() => {
    const sc = scRef.current;
    if (!sc || drawW <= 0 || drawH <= 0) return;
    sc.setDimensions({ width: drawW, height: drawH });
    const tt = ttRef.current;
    dongBoDoc(lop, sc, doc, { w: drawW, h: drawH }, 1, tt, { editable: false });
    sc.requestRenderAll();
    let song = true;
    void chuanBiTatCa(tt).then(() => {
      if (song && scRef.current === sc) sc.requestRenderAll();
    });
    return () => {
      song = false;
    };
  }, [F, lop, doc, drawW, drawH]);

  return <div ref={hostRef} className="absolute inset-0" style={{ pointerEvents: 'none' }} />;
}
