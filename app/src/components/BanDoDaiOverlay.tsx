/**
 * LỚP PHỦ «BẢN ĐỒ DẢI TÔNG» (HM-RT-07) — mỗi mảng ảnh tô màu theo dải EV mà năm thanh cân tông đọc
 * (tím −8 · lam −6 · xám −4 · vàng −2 · đỏ 0 EV). Cho người chỉnh thấy mặt đang rơi dải nào trước khi kéo thanh.
 *
 * CÙNG KHUÔN `TocLongMiOverlay` (và cùng lý do cho từng luật): engine tô sẵn một PNG RGBA khổ ảnh đã render — hai
 * bên không thể quy đổi màu khác nhau; hộp hình học của Viewer, ngoài `scale()`; đứng yên ~250 ms mới hỏi; cache
 * LRU theo (ảnh · tham số tông toàn cục · crop · nonce); lỗi fetch thì im lặng, `console.warn` đúng một lần.
 * Bản trả về gần nhất ghi vào `useBanDoDaiStore` để nhóm «Tông cục bộ» hiện chú giải phần trăm từng dải.
 *
 * KHOÁ CACHE MANG `color` + `calibration`: bản đồ đọc ảnh SAU chuỗi tông toàn cục (phơi sáng, S/H, tương phản…)
 * — kéo Phơi sáng là mảng mặt đổi dải thật. Bảy thanh tông cục bộ cũng nằm trong `color`; chúng không đổi bản đồ
 * (bản đồ đọc ảnh TRƯỚC bước ấy) nên chỉ tốn thêm một lượt hỏi khi buông tay — chấp nhận, đổi lại một khoá đơn giản.
 */
import React from 'react';

import { toneBands } from '../lib/api';
import type { ToneBandsResult } from '../lib/api';
import { cropSignature, toPlainParams } from '../lib/types';
import type { Photo } from '../lib/types';
import { useBanDoDaiStore } from '../store/banDoDai';

export interface BanDoDaiBox {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
}

export interface BanDoDaiOverlayProps {
  photo: Photo;
  box: BanDoDaiBox;
  /** `previewNonce` của store — vào cả khoá cache lẫn `maxSize` để trúng phiên engine. */
  nonce: number;
}

const DEBOUNCE_MS = 250;
const CACHE_MAX = 12;
const cache = new Map<string, ToneBandsResult>();

function cacheGet(key: string): ToneBandsResult | undefined {
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
  }
  return hit;
}

function cachePut(key: string, value: ToneBandsResult): void {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

let warnedOnce = false;

export function BanDoDaiOverlay({ photo, box, nonce }: BanDoDaiOverlayProps) {
  const datKetQua = useBanDoDaiStore((s) => s.datKetQua);
  const cropSig = cropSignature(photo.params) ?? '';
  const tongSig = JSON.stringify([photo.params.color, photo.params.calibration]);
  const cacheKey = `${photo.path}|${cropSig}|${nonce}|${tongSig}`;

  const [shown, setShown] = React.useState<ToneBandsResult | null>(null);
  const photoRef = React.useRef(photo);
  photoRef.current = photo;

  React.useEffect(() => {
    const hit = cacheGet(cacheKey);
    if (hit) {
      setShown(hit);
      datKetQua(hit);
      return undefined;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      const p = photoRef.current;
      void toneBands(p.path, toPlainParams(p.params), nonce, ctrl.signal)
        .then((res) => {
          cachePut(cacheKey, res);
          if (ctrl.signal.aborted) return;
          setShown(res);
          datKetQua(res);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          if (!warnedOnce) {
            warnedOnce = true;
            console.warn('Bản đồ dải tông: engine không trả /tone/bands — tắt vẽ trong im lặng.', err);
          }
        });
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
    // `cacheKey` gói trọn mọi đầu vào của lượt hỏi (ảnh · crop · nonce · tông toàn cục).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  if (!shown) return null;

  return (
    <div
      className="pointer-events-none absolute"
      style={{ left: box.left, top: box.top, width: box.drawW, height: box.drawH }}
      aria-hidden
      data-ban-do-dai=""
    >
      <img
        src={`data:image/png;base64,${shown.png}`}
        alt=""
        draggable={false}
        className="absolute inset-0 h-full w-full"
        style={{ objectFit: 'fill' }}
      />
    </div>
  );
}
