import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useStore } from '../store/useStore';
import { exactTimelineDuration, exportableSegmentAt, giayThuocTaiNguon, segmentAtTimeline } from '../core/segmentQueries';
import { bienDoiTai } from '../core/bienDoiClip';
import { rateCuaClip } from '../core/tocDo';

/** Một lớp opacity cho cả video + canvas màu: tránh trộn hai lần khi chỉnh độ mờ. */
export function BienDoiVideo({ children, videoRef, rect, width, height }: {
  children: ReactNode;
  videoRef: RefObject<HTMLVideoElement | null>;
  rect: { x: number; y: number; width: number; height: number };
  width: number; height: number;
}) {
  const node = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const paint = () => {
      raf = 0;
      const state = useStore.getState();
      const clip = exportableSegmentAt(state.segments, state.currentTime) ?? segmentAtTimeline(state.segments, state.currentTime);
      let sec = clip ? state.currentTime - clip.timelineStart : 0;
      const video = videoRef.current;
      if (clip && state.isPlaying && video && !video.seeking && video.readyState >= 2) {
        // HM-FC-08: clip có đường tốc độ — giây RA của khung đang phát qua chiều ngược của đường (không chia hằng).
        const local = clip.tocDo?.duong
          ? giayThuocTaiNguon(clip, video.currentTime) - clip.timelineStart
          : (video.currentTime - clip.startTime) / rateCuaClip(clip);
        if (local >= 0 && local <= exactTimelineDuration(clip)) sec = local;
      }
      const b = bienDoiTai(clip?.bienDoi, sec);
      if (node.current) {
        node.current.style.transform = `translate(${(b.x - 50) * rect.width / 100}px, ${(b.y - 50) * rect.height / 100}px) rotate(${b.xoay}deg) scale(${b.co / 100})`;
        node.current.style.opacity = String(b.mo);
      }
      if (state.isPlaying && state.segments.some(s => s.bienDoi)) raf = requestAnimationFrame(paint);
    };
    const wake = () => { if (!raf) raf = requestAnimationFrame(paint); };
    const off = useStore.subscribe(wake);
    wake();
    return () => { off(); cancelAnimationFrame(raf); };
  }, [videoRef, rect]);
  return <div className="pointer-events-none absolute inset-0" style={{ backgroundColor: '#000', clipPath: `inset(${Math.max(0, rect.y)}px ${Math.max(0, width - rect.x - rect.width)}px ${Math.max(0, height - rect.y - rect.height)}px ${Math.max(0, rect.x)}px)` }}>
    <div ref={node} data-main-motion className="absolute inset-0" style={{ transformOrigin: `${rect.x + rect.width / 2}px ${rect.y + rect.height / 2}px` }}>{children}</div>
  </div>;
}
