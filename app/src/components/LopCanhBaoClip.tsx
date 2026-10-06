/**
 * LỚP PHỦ CẢNH BÁO CHÁY / BẾT (VIEW-01) — canvas 2D đè lên ảnh `after` của Viewer,
 * tô đỏ chỗ một kênh đã chạm trần và lam chỗ cả ba kênh nằm sàn. Phép tính ở `lib/canhBaoClip.ts`.
 *
 * ==========================================================================================
 * TẮT LÀ KHÔNG CÓ GÌ — khuôn của file này
 * ==========================================================================================
 * `LopCanhBaoClip` (cái cổng) chỉ đọc ba cờ của `useCanhBaoClipStore`. Cả hai cờ tắt ⇒ `return
 * null`: không canvas, không `Image()`, không `getImageData`, không effect, không rAF, không một
 * lời gọi engine nào. Mọi thứ tốn công nằm trong `LopVe`, và `LopVe` CHỈ mount khi có cờ bật.
 * Gate `check:clip` đếm đúng những thứ ấy qua 10 lần đổi `afterUrl` và đòi bằng 0.
 *
 * ==========================================================================================
 * VÌ SAO TÍNH Ở APP, TRÊN TẤM ĐANG HIỆN — KHÔNG Ở ENGINE
 * ==========================================================================================
 * Tấm `afterUrl` đã là biểu diễn hiển thị/xuất (engine quy mọi ICC về sRGB ở `core.imread`), và
 * trình duyệt đã giải mã nó để hiện. Một lớp phủ dựng ở engine tốn một lượt render + một lượt
 * truyền cho mỗi khung, và mở ra một đường để nó lọt vào bản xuất. Ở đây: một `getImageData` +
 * một vòng lặp trên ~1,7 MP cho mỗi `afterUrl`, không có đường nào tới file.
 *
 * NẰM TRONG hộp đã `scale()` của Viewer, ngay sau ô soi 1:1 ⇒ zoom / pan / đổi ảnh thẳng hàng mà
 * không có một phép đổi hệ quy chiếu nào; cùng `clip-path` với ảnh `after` ⇒ kéo vạch chia, A/B,
 * soi ảnh gốc `\` đều cắt lớp phủ đúng như cắt ảnh. Mặt nạ mang khổ của tấm xem thử (≤ 1600 px):
 * phóng quá 100 % thì mép mặt nạ mềm hơn pixel thật của ô 1:1 — chấp nhận, đây là đèn báo.
 *
 * ==========================================================================================
 * HAI LÚC LỚP PHỦ PHẢI ẨN ĐI THAY VÌ NÓI SAI
 * ==========================================================================================
 *   · ĐANG KÉO MÀU: lớp WebGL `LopLutKeo` đang vẽ khung kéo lên trên; `afterUrl` lúc ấy là khung
 *     CŨ, mặt nạ tính từ nó là mặt nạ của một tấm ảnh người dùng không còn nhìn thấy. Ẩn cho tới
 *     khi khung nét về (mặt nạ tính lại theo `afterUrl` mới).
 *   · VỪA ĐỔI ẢNH: mặt nạ của ảnh trước không được nằm trên ảnh sau dù chỉ một khung ⇒ ẩn ngay
 *     trong cùng lượt render (so `khoaAnh` = `beforeUrl`), hiện lại khi mặt nạ mới vẽ xong.
 * Còn SỬA trên cùng một ảnh thì GIỮ mặt nạ cũ tới khi có mặt nạ mới — cùng luật «giữ khung cũ» của
 * `Histogram`: ẩn-hiện 6–13 lần mỗi giây trong lúc kéo là nhấp nháy, tệ hơn trễ một khung.
 */
import React from 'react';

import { phanLoaiClip } from '../lib/canhBaoClip';
import { docLutKeo, theoDoiLutKeo } from '../lib/lutKeo';
import { useCanhBaoClipStore } from '../store/useCanhBaoClipStore';

export interface LopCanhBaoClipProps {
  afterUrl: string | null;
  /** Danh tính TẤM ẢNH (không đổi khi chỉ sửa thông số) — để biết lúc nào mặt nạ cũ là của ảnh khác. */
  beforeUrl: string | null;
  clipLeft: number;
}

export function LopCanhBaoClip({ afterUrl, beforeUrl, clipLeft }: LopCanhBaoClipProps): React.ReactElement | null {
  const hi = useCanhBaoClipStore((s) => s.hi);
  const lo = useCanhBaoClipStore((s) => s.lo);
  const zebra = useCanhBaoClipStore((s) => s.zebra);
  if (!afterUrl || (!hi && !lo)) return null;
  return <LopVe afterUrl={afterUrl} khoaAnh={beforeUrl ?? afterUrl} clipLeft={clipLeft} hi={hi} lo={lo} zebra={zebra} />;
}

interface DiemAnh {
  url: string;
  rong: number;
  cao: number;
  data: Uint8ClampedArray;
}

/** Đọc pixel của tấm đã giải mã ở KHỔ TỰ NHIÊN. `null` = canvas nhiễm bẩn / không có 2D. */
function docDiemAnh(image: HTMLImageElement): Omit<DiemAnh, 'url'> | null {
  const rong = image.naturalWidth;
  const cao = image.naturalHeight;
  if (!rong || !cao) return null;
  const tam = document.createElement('canvas');
  tam.width = rong;
  tam.height = cao;
  const ctx = tam.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  try {
    ctx.drawImage(image, 0, 0);
    return { rong, cao, data: ctx.getImageData(0, 0, rong, cao).data };
  } catch {
    return null;
  } finally {
    /* Nhả bitmap tạm NGAY (≈ 6,8 MB ở 1600×1067) thay vì chờ GC — hàm này chạy mỗi khung nét. */
    tam.width = 0;
    tam.height = 0;
  }
}

function LopVe({
  afterUrl,
  khoaAnh,
  clipLeft,
  hi,
  lo,
  zebra,
}: {
  afterUrl: string;
  khoaAnh: string;
  clipLeft: number;
  hi: boolean;
  lo: boolean;
  zebra: boolean;
}): React.ReactElement {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  /** Pixel của `afterUrl` gần nhất — bật/tắt một bên hay đổi zebra thì chỉ phân loại lại, KHÔNG giải mã lại. */
  const diemAnhRef = React.useRef<DiemAnh | null>(null);
  /** Mặt nạ đang nằm trên canvas thuộc tấm ảnh nào. `null` = chưa vẽ được gì / vừa hỏng. */
  const [veCho, setVeCho] = React.useState<string | null>(null);
  const lut = React.useSyncExternalStore(theoDoiLutKeo, docLutKeo, docLutKeo);
  const dangKeoMau = !!lut && lut.nenAfterUrl === afterUrl;

  React.useEffect(() => {
    let huy = false;
    const ve = (p: DiemAnh): void => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) {
        setVeCho(null);
        return;
      }
      const t0 = performance.now();
      const { matNa, soHi, soLo } = phanLoaiClip(p.data, p.rong, p.cao, { hi, lo, zebra });
      if (canvas.width !== p.rong || canvas.height !== p.cao) {
        canvas.width = p.rong;
        canvas.height = p.cao;
      }
      /* `new ImageData(buffer…)` bọc thẳng mặt nạ, không chép thêm 6,8 MB; webview cũ không có
         constructor ấy thì đi đường chép. */
      let anh: ImageData;
      if (typeof ImageData === 'function') {
        anh = new ImageData(matNa as Uint8ClampedArray<ArrayBuffer>, p.rong, p.cao);
      } else {
        anh = ctx.createImageData(p.rong, p.cao);
        anh.data.set(matNa);
      }
      ctx.putImageData(anh, 0, 0);
      /* Móc cho gate và cho thước đo Chrome thật — số pixel đã tô và công của lượt này. */
      canvas.dataset.soHi = String(soHi);
      canvas.dataset.soLo = String(soLo);
      canvas.dataset.msPhanLoai = (performance.now() - t0).toFixed(1);
      canvas.dataset.soLanVe = String(Number(canvas.dataset.soLanVe ?? 0) + 1);
      setVeCho(khoaAnh);
    };

    const co = diemAnhRef.current;
    if (co && co.url === afterUrl) {
      ve(co);
      return undefined;
    }
    const image = new Image();
    /* objectURL thì miễn; URL http của engine thì phải xin CORS, không thì canvas nhiễm bẩn — cùng
       ghi chú với `Histogram`. */
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      if (huy) return;
      const t0 = performance.now();
      const p = docDiemAnh(image);
      if (!p) {
        diemAnhRef.current = null;
        setVeCho(null);
        return;
      }
      diemAnhRef.current = { url: afterUrl, ...p };
      const canvas = canvasRef.current;
      if (canvas) canvas.dataset.msDocPixel = (performance.now() - t0).toFixed(1);
      ve(diemAnhRef.current);
    };
    image.onerror = () => {
      if (huy) return;
      diemAnhRef.current = null;
      setVeCho(null);
    };
    image.src = afterUrl;
    return () => {
      huy = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [afterUrl, khoaAnh, hi, lo, zebra]);

  /* Tháo lớp (tắt cả hai cờ / rời ảnh) ⇒ nhả ~6,8 MB pixel đang giữ và bitmap của canvas. */
  React.useEffect(() => {
    /* Bắt nút NGAY LÚC MOUNT: tới lượt dọn của một lần tháo thật thì React đã gỡ `ref` về null. */
    const canvas = canvasRef.current;
    return () => {
      diemAnhRef.current = null;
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
      data-canh-bao-clip={hien ? 'hien' : 'an'}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 block h-full w-full select-none"
      style={{ clipPath: `inset(0 0 0 ${clipLeft}%)`, visibility: hien ? 'visible' : 'hidden' }}
    />
  );
}
