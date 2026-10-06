/**
 * LỚP «XEM THỬ IN» (soft-proof, HM-RT-35 / W06) — ảnh MÔ PHỎNG khung Sau qua hồ sơ ICC của nhà in, kèm phủ màu vùng
 * ngoài gamut. CÙNG KHUÔN `BanDoDaiOverlay` (hộp hình học của Viewer, đứng yên ~250 ms mới hỏi, cache LRU theo khoá,
 * lỗi thì ghi vào store một lần) — khác đúng một chỗ: khoá mang CẢ công thức (mô phỏng đọc ảnh đã render xong), nên
 * công thức đổi mà ảnh mới chưa về thì lớp này ẨN chứ không giữ ảnh cũ — màn hình không được nói dối.
 *
 * Chỉ đọc: `toPlainParams` gửi đi như `/preview`; engine không ghi gì, bản xuất không đi qua route này. Nhãn
 * «Mô phỏng · <hồ sơ>» nằm trên lớp để không ai nhầm ảnh mô phỏng là ảnh thật.
 */
import React from 'react';

import { useT } from '../lib/i18n';
import { iccProof, type IccProofResult } from '../lib/api';
import { toPlainParams } from '../lib/types';
import type { Photo } from '../lib/types';
import { useSoftProof } from '../store/softProof';

export interface SoftProofBox {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
}

export interface SoftProofOverlayProps {
  photo: Photo;
  box: SoftProofBox;
  /** `previewNonce` — vào khoá và `maxSize` để trúng phiên engine của khung đang xem. */
  nonce: number;
}

const DEBOUNCE_MS = 250;
const CACHE_MAX = 6;
const cache = new Map<string, IccProofResult>();

function cacheGet(key: string): IccProofResult | undefined {
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
  }
  return hit;
}

function cachePut(key: string, value: IccProofResult): void {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

/** Khoá lượt mô phỏng — thuần, gate `check:retouch:album:icc` so trực tiếp. */
export function khoaXemThu(photo: Photo, nonce: number, hoSoPath: string, yDo: string, bpc: boolean): string {
  return `${photo.path}|${nonce}|${hoSoPath}|${yDo}|${bpc ? 1 : 0}|${JSON.stringify(toPlainParams(photo.params))}`;
}

export function SoftProofOverlay({ photo, box, nonce }: SoftProofOverlayProps) {
  const t = useT();
  const hoSo = useSoftProof((s) => s.hoSo);
  const yDo = useSoftProof((s) => s.yDo);
  const bpc = useSoftProof((s) => s.bpc);
  const gamut = useSoftProof((s) => s.gamut);
  const datKetQua = useSoftProof((s) => s.datKetQua);
  /* `useMemo` theo tham chiếu `photo.params`: Viewer dựng lại ở mỗi khung kéo — chuỗi hoá công thức chỉ khi nó đổi. */
  const key = React.useMemo(() => (hoSo ? khoaXemThu(photo, nonce, hoSo.path, yDo, bpc) : ''),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [photo.path, photo.params, nonce, hoSo, yDo, bpc]);

  const [shown, setShown] = React.useState<{ key: string; kq: IccProofResult } | null>(null);
  const photoRef = React.useRef(photo);
  photoRef.current = photo;

  React.useEffect(() => {
    if (!hoSo) return undefined;
    const hit = cacheGet(key);
    if (hit) {
      setShown({ key, kq: hit });
      datKetQua(hit.tiLeNgoai, null);
      return undefined;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      const p = photoRef.current;
      void iccProof(p.path, toPlainParams(p.params), nonce, { path: hoSo.path, yDo, bpc }, ctrl.signal)
        .then((res) => {
          cachePut(key, res);
          if (ctrl.signal.aborted) return;
          setShown({ key, kq: res });
          datKetQua(res.tiLeNgoai, null);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          if (ctrl.signal.aborted) return;
          datKetQua(null, err instanceof Error ? err.message : String(err));
        });
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
    // `key` gói trọn mọi đầu vào (ảnh · nonce · hồ sơ · ý đồ · bù đen · công thức).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  /* Ảnh mô phỏng của công thức CŨ không được đứng trên khung của công thức MỚI. */
  if (!hoSo || !shown || shown.key !== key) return null;
  const kq = shown.kq;

  return (
    <div
      className="pointer-events-none absolute"
      style={{ left: box.left, top: box.top, width: box.drawW, height: box.drawH }}
      aria-hidden
      data-soft-proof=""
    >
      <img src={`data:image/jpeg;base64,${kq.jpg}`} alt="" draggable={false}
        className="absolute inset-0 h-full w-full" style={{ objectFit: 'fill' }} data-soft-proof-anh="" />
      {gamut ? (
        <img src={`data:image/png;base64,${kq.gamutPng}`} alt="" draggable={false}
          className="absolute inset-0 h-full w-full" style={{ objectFit: 'fill' }} data-soft-proof-gamut="" />
      ) : null}
      <span className="absolute top-2 left-2 rounded-control bg-surface/85 px-2 py-0.5 text-caption text-ink shadow-flat"
        data-soft-proof-nhan="">
        {t('Simulation · {profile}', { profile: kq.hoSo.ten })}
      </span>
    </div>
  );
}
