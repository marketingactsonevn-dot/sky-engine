/**
 * LỚP DÁN «DÒ TÓC & LÔNG MI» (05/09, feedback R2 §3.1) — ba mặt nạ engine THẬT SỰ dùng, đè lên
 * ảnh xem trước: khối tóc (hổ phách) · lông mi (tím hồng) · tóc con / tóc bay (đỏ).
 *
 * CÙNG KHUÔN `RegionXrayOverlay` và cùng lý do cho từng luật: engine tô màu sẵn (một PNG RGBA
 * khổ ảnh đã render — hai bên không thể quy đổi màu khác nhau), hộp hình học của Viewer, nằm
 * ngoài `scale()`; đứng yên ~250 ms mới hỏi; cache LRU theo (ảnh, crop, nonce, bộ lớp); lỗi
 * fetch thì im lặng, `console.warn` đúng một lần cho cả phiên.
 *
 * KHÁC «Soi vùng» ở một điều: kết quả (số đo từng lớp) được GHI VÀO `useTocLongMiStore` để nhóm
 * «Tóc & lông mi» ở panel Chân dung hiện «Tóc 23 % · Mi 0,04 % · 4 sợi» — một lượt hỏi, hai người
 * đọc. Panel không bao giờ tự gọi engine.
 *
 * VÌ SAO MỘT LƯỢT HỎI CHO CẢ BA LỚP chứ không mỗi lớp một request: ba mặt nạ dựng từ CÙNG một
 * phiên ảnh (segmenter chạy một lần, memo), và lần đầu tốn ~1,3–2,8 s vì matte mi + nhánh tóc bay
 * — tách ba request là trả phí dựng phiên ba lần trên cùng worker đơn của engine.
 */
import React from 'react';

import { hairMasks } from '../lib/api';
import type { HairLayerId, HairMasksResult } from '../lib/api';
import { cropSignature, maskStrokeSignature, toPlainParams } from '../lib/types';
import type { Photo } from '../lib/types';
import { useTocLongMiStore } from '../store/useTocLongMiStore';

export interface TocLongMiBox {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
}

export interface TocLongMiOverlayProps {
  /** Ảnh đang mở — cần path + params (hình học crop) để hỏi engine. */
  photo: Photo;
  /** Hộp hình học của Viewer — cùng bộ số mà FaceOverlay dùng. */
  box: TocLongMiBox;
  /** `previewNonce` của store — vào cả khoá cache lẫn `maxSize` để trúng cache phiên engine. */
  nonce: number;
}

/** Đứng yên bấy nhiêu ms mới hỏi — kéo crop/xoay đổi hình học từng frame, không được dội. */
const DEBOUNCE_MS = 250;
/** Thứ tự cố định để khoá cache và payload không đổi theo thứ tự bấm công tắc. */
const THU_TU: readonly HairLayerId[] = ['hair', 'lash', 'stray', 'guard'];

const CACHE_MAX = 16;
const cache = new Map<string, HairMasksResult>();

function cacheGet(key: string): HairMasksResult | undefined {
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
  }
  return hit;
}

function cachePut(key: string, value: HairMasksResult): void {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

let warnedOnce = false;

export function TocLongMiOverlay({ photo, box, nonce }: TocLongMiOverlayProps) {
  const lop = useTocLongMiStore((s) => s.lop);
  const datKetQua = useTocLongMiStore((s) => s.datKetQua);
  const datDangDo = useTocLongMiStore((s) => s.datDangDo);
  const datLoi = useTocLongMiStore((s) => s.datLoi);

  const layers = THU_TU.filter((l) => lop[l]);
  const cropSig = cropSignature(photo.params) ?? '';
  /* Nét cọ sửa mask tóc con / vùng bảo vệ vào KHOÁ vì chúng vào KẾT QUẢ (lớp `stray` là mask đã
     sửa từ 18/09) — xem `maskStrokeSignature`. Chỉ tính khi lớp `stray` đang bật: bật mỗi lớp
     `hair` thì một nét cọ không được phép đánh rơi cache của lượt hỏi 1,3–2,8 s ấy. */
  const netSig = lop.stray ? maskStrokeSignature(photo.params) : '';
  const cacheKey = `${photo.path}|${cropSig}|${nonce}|${layers.join(',')}|${netSig}`;

  const [shown, setShown] = React.useState<HairMasksResult | null>(null);

  const photoRef = React.useRef(photo);
  photoRef.current = photo;

  React.useEffect(() => {
    if (!layers.length) {
      setShown(null);
      return undefined;
    }
    const hit = cacheGet(cacheKey);
    if (hit) {
      setShown(hit);
      datKetQua(hit);
      datLoi(null);
      return undefined;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      const p = photoRef.current;
      datDangDo(true);
      void hairMasks(p.path, toPlainParams(p.params), nonce, layers, ctrl.signal)
        .then((res) => {
          cachePut(cacheKey, res);
          if (ctrl.signal.aborted) return;
          setShown(res);
          datKetQua(res);
          datLoi(null);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          if (!ctrl.signal.aborted) datLoi(err instanceof Error ? err.message : String(err));
          if (!warnedOnce) {
            warnedOnce = true;
            console.warn('Dò tóc & lông mi: engine không trả /hair/masks — tắt vẽ trong im lặng.', err);
          }
        })
        .finally(() => {
          if (!ctrl.signal.aborted) datDangDo(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
      datDangDo(false);
    };
    // `cacheKey` gói trọn mọi đầu vào của lượt hỏi (ảnh · crop · nonce · bộ lớp).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  if (!layers.length || !shown || shown.faces === 0) return null;

  return (
    <div
      className="pointer-events-none absolute"
      style={{ left: box.left, top: box.top, width: box.drawW, height: box.drawH }}
      aria-hidden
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
