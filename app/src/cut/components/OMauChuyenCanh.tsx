/**
 * Ô XEM MẪU CHUYỂN CẢNH của bảng thuộc tính clip (HM-FC-13).
 *
 * Đứng ngay dưới bộ chọn chuyển cảnh: một đoạn video ngắn khung A → chuyển cảnh → khung B, dựng
 * bằng CHÍNH mắt `xfade` của mối nối thật (xem `engine/oMauChuyenCanh.ts`). Khung xem lớn chỉ vẽ
 * lại được chìm qua đen/trắng; hai mươi kiểu còn lại người dựng chỉ thấy ở đây trước khi render.
 *
 * BA LUẬT CỦA Ô:
 *   · Giây chồng đọc qua `chuyenCanhCuaClip` — CHÍNH phép kẹp của con dấu và argv; ô chạy đúng tốc
 *     độ của file ra. Giây nguồn của hai khung đổi qua `giayNguonTaiThuoc` (`WS-FAST-CUT.md` §3.4
 *     luật 4 — clip đổi tốc độ vẫn lấy đúng khung).
 *   · Khổ ô theo khổ NHÓM — nguồn của clip đầu nhóm, cùng luật `duToanNhomGop` chọn khổ ra.
 *   · Khung xem lớn đang PHÁT ⇒ ô đứng (pause). Một thẻ video lặp là việc giải mã không dừng; nó
 *     không được tranh máy với đúng cái người dựng đang xem.
 *
 * File export ĐÚNG MỘT giá trị runtime (§I-bis-2 — Fast Refresh).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Callout } from './ui';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import { sourceOf } from '../store/sources';
import { engine } from '../engine';
import { chuyenCanhCuaClip } from '../core/fingerprint';
import { exactTimelineDuration, giayNguonTaiThuoc } from '../core/segmentQueries';
import { O_MAU_CHUYEN_CANH, khoOMauChuyenCanh } from '../engine/oMauChuyenCanh';
import type { KieuChuyenCanh } from '../engine/types';
import type { VideoSegment } from '../types';

/** Chờ bao lâu sau lần đổi cuối mới dựng — gõ độ dài 0,5 → 0,75 không chạy hai lượt ffmpeg. */
const CHO_MS = 250;

export function OMauChuyenCanh({ clip, ke }: { clip: VideoSegment; ke: VideoSegment }) {
  const t = useT();
  const sources = useStore((s) => s.sources);
  const segments = useStore((s) => s.segments);
  const dangPhat = useStore((s) => s.isPlaying);
  const [url, datUrl] = useState<string | null>(null);
  const [dangVe, datDangVe] = useState(false);
  const [loi, datLoi] = useState<string | null>(null);
  const theVideo = useRef<HTMLVideoElement | null>(null);
  const luot = useRef(0);

  const cc = chuyenCanhCuaClip(clip, ke);
  const duongA = sourceOf(sources, clip)?.ref.path ?? null;
  const duongB = sourceOf(sources, ke)?.ref.path ?? null;

  /* Khổ nhóm = khổ nguồn của clip ĐẦU nhóm (`duToanNhomGop` › `firstVideo`). */
  const { rong, cao } = useMemo(() => {
    const dau = segments
      .filter((s) => !s.isSource && s.mergeGroupId === clip.mergeGroupId)
      .sort((a, b) => a.timelineStart - b.timelineStart)[0];
    const video = sourceOf(sources, dau ?? clip)?.probe?.video;
    return khoOMauChuyenCanh(video?.width, video?.height);
  }, [segments, sources, clip]);

  /* Khung A = khung cuối TRƯỚC khi chuyển cảnh bắt đầu; khung B = khung đầu SAU khi nó xong. Một
     khung (1/fps ô) lùi khỏi mép cuối nguồn của B: `d` kẹp bằng cả độ dài B thì mốc rơi đúng mép,
     và seek tới mép là một lệnh trích không ra khung nào. */
  const kieu = cc?.kieu ?? null;
  const giay = cc?.giay ?? 0;
  const khoa = useMemo(() => {
    if (!kieu || !(giay > 0) || !duongA || !duongB) return '';
    const atA = giayNguonTaiThuoc(clip, clip.timelineStart + exactTimelineDuration(clip) - giay);
    const atB = Math.max(ke.startTime, Math.min(giayNguonTaiThuoc(ke, ke.timelineStart + giay), ke.endTime - 1 / O_MAU_CHUYEN_CANH.fps));
    return JSON.stringify([duongA, atA, duongB, atB, kieu, giay, rong, cao]);
  }, [kieu, giay, duongA, duongB, clip, ke, rong, cao]);

  const veDuoc = typeof engine.xemThuChuyenCanh === 'function';

  /* Đổi clip ⇒ bỏ ô cũ ngay: ô của mối nối khác đứng dưới tên clip này là một lời nói sai. */
  useEffect(() => {
    datUrl(null);
    datLoi(null);
  }, [clip.id]);

  useEffect(() => {
    if (!veDuoc || !khoa) {
      datUrl(null);
      datLoi(null);
      datDangVe(false);
      return;
    }
    const [pa, atA, pb, atB, k, d, r, c] = JSON.parse(khoa) as [string, number, string, number, KieuChuyenCanh, number, number, number];
    const so = ++luot.current;
    const hen = setTimeout(async () => {
      datDangVe(true);
      datLoi(null);
      try {
        const u = await engine.xemThuChuyenCanh!({
          a: { path: pa, atSec: atA },
          b: { path: pb, atSec: atB },
          kieu: k,
          giay: d,
          rong: r,
          cao: c,
        });
        if (luot.current !== so) return; // một lượt mới đã chạy — bỏ kết quả cũ
        datUrl(u);
      } catch (e) {
        if (luot.current !== so) return;
        datLoi(e instanceof Error ? e.message : String(e));
      } finally {
        if (luot.current === so) datDangVe(false);
      }
    }, CHO_MS);
    return () => clearTimeout(hen);
  }, [veDuoc, khoa]);

  /* Khung xem lớn phát ⇒ ô đứng; dừng ⇒ ô chạy lại. */
  useEffect(() => {
    const v = theVideo.current;
    if (!v) return;
    if (dangPhat) {
      v.pause();
      return;
    }
    try {
      const hua = v.play() as Promise<void> | undefined;
      if (hua && typeof hua.catch === 'function') hua.catch(() => {});
    } catch {
      /* môi trường không phát được (jsdom) — ô vẫn hiện khung đầu */
    }
  }, [dangPhat, url]);

  if (!veDuoc || !cc) return null;

  return (
    <figure className="m-0 mt-2 flex flex-col gap-1" data-clip-transition-sample={cc.kieu}>
      <div
        className="flex w-full items-center justify-center overflow-hidden rounded-control bg-sunken"
        style={{ aspectRatio: `${rong} / ${cao}` }}
      >
        {url ?
          <video
            ref={theVideo}
            src={url}
            muted
            loop
            playsInline
            autoPlay={!dangPhat}
            aria-label={t('Transition sample')}
            data-clip-transition-sample-video
            className="h-full w-full object-contain"
          />
        : <span className="text-caption text-ink-soft">{dangVe ? t('Building the sample…') : ''}</span>}
      </div>
      <figcaption className="text-caption text-ink-soft">{t('Sample made by FFmpeg from the source frames')}</figcaption>
      {loi && (
        <Callout tone="error" size="sm" title={t('The transition sample could not be made')}>
          {loi}
        </Callout>
      )}
    </figure>
  );
}
