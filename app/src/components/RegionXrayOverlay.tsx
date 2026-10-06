/**
 * SOI VÙNG — heatmap vùng một thanh bóp mặt nắm + mũi tên hướng kéo, đè lên ảnh xem trước.
 *
 * Cùng khuôn định vị với `FaceOverlay`: một hộp absolute đúng {left, top, drawW, drawH} của
 * Viewer, toạ độ chuẩn hoá 0..1 nhân thẳng drawW/drawH, nét cố định pixel màn hình nhờ
 * `vector-effect: non-scaling-stroke`. Khác `FaceOverlay` ở nguồn dữ liệu: mỗi (thanh, giá trị)
 * là MỘT lượt hỏi `/reshape/region`, nên file này phải tự lo cache + debounce + huỷ fetch —
 * hover là thao tác rê qua rê lại, và trong lúc kéo thì value đổi TỪNG FRAME.
 *
 * Ba luật sống còn của phần fetch:
 *   · ĐỨNG YÊN ~250ms mới hỏi — mỗi lần khoá cache đổi là effect dựng lại và timer cũ bị dọn,
 *     nên cả cú kéo dài chỉ tốn đúng một request lúc tay dừng;
 *   · cache LRU ≤ 24 mục theo (path, thanh, value, crop, nonce) — rê lại thanh vừa soi là hiện
 *     ngay, không hỏi lại;
 *   · lỗi fetch (engine cũ chưa có endpoint) thì IM LẶNG không vẽ — console.warn đúng MỘT lần
 *     cho cả phiên, vì lớp soi hỏng không được làm phiền việc chỉnh ảnh.
 */
import React from 'react';

import { reshapeRegion } from '../lib/api';
import type { RegionXrayResult } from '../lib/api';
import { useT } from '../lib/i18n';
import { cropSignature, toPlainParams } from '../lib/types';
import type { Photo } from '../lib/types';

export interface RegionXrayBox {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
}

export interface RegionXrayOverlayProps {
  /** Ảnh đang mở — cần path, params (giá trị thanh hiện tại) để hỏi engine. */
  photo: Photo;
  /** Các thanh đang hover, key ĐÃ cắt prefix ("jaw_l") — hàng pair đẩy cả hai. */
  activeKeys: string[];
  /** Hộp hình học của Viewer — cùng bộ số mà FaceOverlay dùng. */
  box: RegionXrayBox;
  /** `previewNonce` của store — vào cả khoá cache lẫn `maxSize` để trúng cache phiên engine. */
  nonce: number;
}

/** Đứng yên bấy nhiêu ms mới hỏi engine — trong lúc kéo value đổi mỗi frame, không được dội. */
const DEBOUNCE_MS = 250;

/** Thanh đang nghỉ ở 0 thì soi ở −60: vùng và hướng của một cú kéo «thấy được», không phải im lìm. */
const IDLE_PROBE_VALUE = -60;

/** Chiều dài mũi tên DÀI NHẤT trên màn hình — Δ thật chỉ vài % IPD, vẽ thô sẽ không thấy gì. */
const ARROW_MAX_PX = 28;

/** Mũi tên yếu hơn 20% mũi mạnh nhất thì bỏ — vẽ hết là một búi rối. */
const ARROW_MIN_RATIO = 0.2;

const ARROW_COLOR = '#f59e0b';

/* ── Cache LRU ở mức module — sống qua mount/unmount, rê lại thanh cũ là hiện ngay ──────────── */

const CACHE_MAX = 24;
const cache = new Map<string, RegionXrayResult>();

function cacheGet(key: string): RegionXrayResult | undefined {
  const hit = cache.get(key);
  if (hit) {
    // Map giữ thứ tự chèn — xoá rồi chèn lại là đẩy mục này về cuối hàng chờ bị loại.
    cache.delete(key);
    cache.set(key, hit);
  }
  return hit;
}

function cachePut(key: string, value: RegionXrayResult): void {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

/** Nói MỘT lần cho cả phiên là đủ — engine cũ thì mọi lượt hỏi đều hỏng y hệt nhau. */
let warnedOnce = false;

/** Giá trị soi của một thanh: giá trị đang đặt nếu ≠ 0, ngược lại một cú kéo thử −60. */
function probeValue(photo: Photo, key: string): number {
  const v = (photo.params.reshape as unknown as Record<string, number>)[key];
  return typeof v === 'number' && v !== 0 ? v : IDLE_PROBE_VALUE;
}

export function RegionXrayOverlay({ photo, activeKeys, box, nonce }: RegionXrayOverlayProps) {
  const t = useT();
  /* useId trả chuỗi có dấu «:» — không hợp lệ trong `url(#…)` của marker, nên lọc sạch. */
  const markerId = `rxray-${React.useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  /* Kết quả ĐANG HIỆN, theo key thanh. Tách khỏi cache: cache nhớ mọi (thanh, value) từng hỏi,
     còn đây chỉ là những thanh đang hover. */
  const [shown, setShown] = React.useState<Record<string, RegionXrayResult>>({});

  const cropSig = cropSignature(photo.params) ?? '';
  const jobs = activeKeys.map((key) => {
    const value = probeValue(photo, key);
    return { key, value, cacheKey: `${photo.path}|${key}|${value}|${cropSig}|${nonce}` };
  });
  /* Chữ ký của CẢ BỘ đang hover — effect dưới chỉ chạy lại khi nó đổi, tức là đúng những lúc
     có gì đó đáng hỏi lại: đổi thanh, đổi value, đổi crop, đổi ảnh, đổi nonce. */
  const sig = jobs.map((j) => j.cacheKey).join('||');

  /* Ref để timer 250ms đọc params MỚI NHẤT lúc nổ, không phải bản đóng băng lúc đặt timer. */
  const photoRef = React.useRef(photo);
  photoRef.current = photo;

  React.useEffect(() => {
    // Chạm LRU NGOÀI hàm updater — updater phải thuần, StrictMode gọi nó hai lần.
    const hits = new Map(
      jobs.flatMap((j) => {
        const hit = cacheGet(j.cacheKey);
        return hit ? [[j.key, hit] as const] : [];
      }),
    );
    setShown((prev) => {
      const next: Record<string, RegionXrayResult> = {};
      for (const j of jobs) {
        const hit = hits.get(j.key);
        if (hit) next[j.key] = hit;
        // Đang chờ bản mới thì giữ bản cũ của CHÍNH thanh đó — vùng gần như không đổi theo
        // value, và để heatmap nháy tắt-bật suốt cú kéo là tra tấn mắt.
        else if (prev[j.key]) next[j.key] = prev[j.key];
      }
      return next;
    });
    const misses = jobs.filter((j) => !hits.has(j.key));
    if (!misses.length) return;

    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      const p = photoRef.current;
      const params = toPlainParams(p.params);
      for (const j of misses) {
        void reshapeRegion(p.path, params, j.key, j.value, nonce, ctrl.signal)
          .then((res) => {
            cachePut(j.cacheKey, res);
            if (!ctrl.signal.aborted) setShown((prev) => ({ ...prev, [j.key]: res }));
          })
          .catch((err: unknown) => {
            if (err instanceof DOMException && err.name === 'AbortError') return;
            if (!warnedOnce) {
              warnedOnce = true;
              console.warn('Soi vùng: engine không trả /reshape/region — tắt vẽ trong im lặng.', err);
            }
          });
      }
    }, DEBOUNCE_MS);
    // Đổi ảnh / đổi thanh / unmount: dọn timer VÀ huỷ request đang bay.
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
    // `sig` đã gói trọn mọi đầu vào của lượt hỏi (jobs suy thẳng từ nó); phần còn lại đọc qua ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const entries = activeKeys
    .map((key) => ({ key, res: shown[key] }))
    .filter((e): e is { key: string; res: RegionXrayResult } => !!e.res);
  /* faces === 0: không có mặt thì không có gì để soi — im lặng như FaceOverlay. */
  const live = entries.filter((e) => e.res.faces > 0 && e.res.count > 0);
  const dead = entries.some((e) => e.res.faces > 0 && e.res.count === 0);
  if (!live.length && !dead) return null;

  const w = Math.max(box.drawW, 1);
  const h = Math.max(box.drawH, 1);

  return (
    <div
      className="pointer-events-none absolute"
      style={{ left: box.left, top: box.top, width: box.drawW, height: box.drawH }}
      aria-hidden
    >
      {/* Hai thanh cùng lúc (hàng pair) = hai heatmap chồng nhau — alpha engine đã tô dịu sẵn. */}
      {live.map((e) => (
        <img
          key={e.key}
          src={`data:image/png;base64,${e.res.png}`}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full"
          style={{ objectFit: 'fill' }}
        />
      ))}
      {live.length ? (
        <svg className="absolute inset-0" viewBox={`0 0 ${w} ${h}`} width={w} height={h}>
          <defs>
            {/* `userSpaceOnUse`: đầu mũi tên đo bằng pixel màn hình, không phình theo nét. */}
            <marker
              id={markerId}
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="7"
              markerHeight="7"
              markerUnits="userSpaceOnUse"
              orient="auto-start-reverse"
            >
              <path d="M0 0L8 4L0 8z" fill={ARROW_COLOR} />
            </marker>
          </defs>
          {live.flatMap((e) => {
            /* Δ thật rất nhỏ (~vài % IPD): chuẩn hoá theo mũi MẠNH NHẤT của từng bộ rồi nhân
               ~28px màn hình — giữ ĐÚNG HƯỚNG và tương quan mạnh/yếu, chỉ phóng chiều dài. */
            const vecs = e.res.arrows.map((a) => {
              const vx = a.dx * w;
              const vy = a.dy * h;
              return { x: a.x * w, y: a.y * h, vx, vy, mag: Math.hypot(vx, vy) };
            });
            const max = vecs.reduce((m, v) => Math.max(m, v.mag), 0);
            if (max <= 0) return [];
            return vecs
              .filter((v) => v.mag >= max * ARROW_MIN_RATIO)
              .map((v, i) => (
                <line
                  key={`${e.key}-${i}`}
                  x1={v.x}
                  y1={v.y}
                  x2={v.x + (v.vx / v.mag) * ((v.mag / max) * ARROW_MAX_PX)}
                  y2={v.y + (v.vy / v.mag) * ((v.mag / max) * ARROW_MAX_PX)}
                  stroke={ARROW_COLOR}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  markerEnd={`url(#${markerId})`}
                />
              ));
          })}
        </svg>
      ) : null}
      {/* Thanh chết trên mặt này — nói thẳng, đừng để người dùng tưởng chế độ soi hỏng. */}
      {dead ? (
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-control bg-surface/85 px-2 py-0.5 text-caption text-ink-soft shadow-resting backdrop-blur-sm">
          {t('This slider has no effect on this face')}
        </span>
      ) : null}
    </div>
  );
}
