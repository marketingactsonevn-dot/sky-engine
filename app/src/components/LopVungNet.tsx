/**
 * LỚP PHỦ VÙNG NÉT (HM-AI-28 (b) · HM-RT-17) — canvas 2D đè lên ảnh `after` của Viewer, tô
 * xanh lục chỗ có chi tiết nét theo công thức hai thang (`lib/vungNet.ts`). Bật ở nút «Soi vùng nét»
 * trên ô histogram (`useVungNetStore`). CÙNG KHUÔN `LopCanhBaoClip` (đọc khối ghi chú ở đó):
 *   · TẮT LÀ KHÔNG CÓ GÌ — cổng `return null`: không canvas, không `Image()`, không đọc pixel;
 *   · tính ở APP trên tấm đang hiện ⇒ thẳng hàng với cắt/xoay/zoom/pan, không đường nào tới file;
 *   · ẩn khi đang kéo màu (khung WebGL `LopLutKeo` đè lên) và khi vừa đổi ảnh (mặt nạ cũ là của ảnh khác).
 * Đọc trên tấm ĐÃ chỉnh — mịn da làm da bớt «nét», đúng thứ Boss sẽ giao; mắt/lông mi vẫn là chỗ đọc.
 */
import React from 'react';

import { docLutKeo, theoDoiLutKeo } from '../lib/lutKeo';
import { matNaVungNet } from '../lib/vungNet';
import { useVungNetStore } from '../store/useVungNetStore';

export interface LopVungNetProps {
  afterUrl: string | null;
  /** Danh tính TẤM ẢNH (không đổi khi chỉ sửa thông số). */
  beforeUrl: string | null;
  clipLeft: number;
}

export function LopVungNet({ afterUrl, beforeUrl, clipLeft }: LopVungNetProps): React.ReactElement | null {
  const bat = useVungNetStore((s) => s.bat);
  if (!afterUrl || !bat) return null;
  return <LopVe afterUrl={afterUrl} khoaAnh={beforeUrl ?? afterUrl} clipLeft={clipLeft} />;
}

function LopVe({ afterUrl, khoaAnh, clipLeft }: { afterUrl: string; khoaAnh: string; clipLeft: number }): React.ReactElement {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [veCho, setVeCho] = React.useState<string | null>(null);
  const lut = React.useSyncExternalStore(theoDoiLutKeo, docLutKeo, docLutKeo);
  const dangKeoMau = !!lut && lut.nenAfterUrl === afterUrl;

  React.useEffect(() => {
    let huy = false;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      if (huy) return;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const rong = image.naturalWidth;
      const cao = image.naturalHeight;
      if (!canvas || !ctx || !rong || !cao) {
        setVeCho(null);
        return;
      }
      const tam = document.createElement('canvas');
      tam.width = rong;
      tam.height = cao;
      const tctx = tam.getContext('2d', { willReadFrequently: true });
      let data: Uint8ClampedArray | null = null;
      try {
        tctx?.drawImage(image, 0, 0);
        data = tctx ? tctx.getImageData(0, 0, rong, cao).data : null;
      } catch {
        data = null;
      } finally {
        tam.width = 0;
        tam.height = 0;
      }
      if (!data) {
        setVeCho(null);
        return;
      }
      const t0 = performance.now();
      const { matNa, soNet } = matNaVungNet(data, rong, cao);
      canvas.width = rong;
      canvas.height = cao;
      let anh: ImageData;
      if (typeof ImageData === 'function') {
        anh = new ImageData(matNa as Uint8ClampedArray<ArrayBuffer>, rong, cao);
      } else {
        anh = ctx.createImageData(rong, cao);
        anh.data.set(matNa);
      }
      ctx.putImageData(anh, 0, 0);
      /* Móc cho gate / thước đo Chrome thật. */
      canvas.dataset.soNet = String(soNet);
      canvas.dataset.msVungNet = (performance.now() - t0).toFixed(1);
      setVeCho(khoaAnh);
    };
    image.onerror = () => {
      if (!huy) setVeCho(null);
    };
    image.src = afterUrl;
    return () => {
      huy = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [afterUrl, khoaAnh]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, []);

  const hien = veCho === khoaAnh && !dangKeoMau;
  return (
    <canvas
      ref={canvasRef}
      data-vung-net={hien ? 'hien' : 'an'}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 block h-full w-full select-none"
      style={{ clipPath: `inset(0 0 0 ${clipLeft}%)`, visibility: hien ? 'visible' : 'hidden' }}
    />
  );
}
