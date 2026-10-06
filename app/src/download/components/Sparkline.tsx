/**
 * ĐƯỜNG GẤP KHÚC NHỎ — chỉ vẽ từ MẪU THẬT (10/09, dựng lại 11/09 theo ảnh demo của Boss).
 *
 * Dùng ở ô «Tốc độ tổng» của dải tóm tắt và ở thẻ «Tốc độ Internet». < 2 mẫu thì không vẽ gì:
 * một đường từ một điểm là một đường bịa.
 *
 * ẢNH DEMO có MẢNG MỜ dưới đường, không phải mỗi nét — nên hình mới là một `polyline` (nét) cộng
 * một `polygon` khép xuống đáy tô bằng gradient của CHÍNH `currentColor` (`stop-color` không gõ
 * mã màu nào; tone đến từ lớp cha, `text-brand` hay `text-ok-ink`). `viewBox` cố định, toạ độ
 * chuẩn hoá theo max của dãy — không token nào bị gõ tay.
 *
 * `useId()` CHỨ KHÔNG PHẢI MỘT CHUỖI CỐ ĐỊNH: thẻ này mount ÍT NHẤT HAI LẦN trong cùng document
 * (ô bento + thẻ Internet speed, thẻ ấy lại có hai đường). `url(#…)` tra id ĐẦU TIÊN khớp trong
 * document — trùng id là mount sau dùng nhầm gradient của mount trước (đúng lớp bẫy `dclip-`
 * 27/08 đã ghi ở `check-design-svgid.mjs`).
 */
import { useId } from 'react';

export function Sparkline({ mau, nhan, lon = false }: { mau: number[]; nhan: string; lon?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  if (mau.length < 2) return null;
  const W = 64;
  const H = 16;
  /* CHUẨN HOÁ THEO CẢ ĐÁY LẪN ĐỈNH của chính dãy, không theo 0. Chia cho `max` (bản 10/09) làm
     một dãy PHẲNG — tốc độ ổn định, đúng ca thường gặp nhất — thành một đường sát mép trên, và
     mảng mờ dưới nó tô kín cả ô: nhìn ra một khối đặc, không ra một đường. Dãy phẳng nay nằm
     giữa ô. Cái đường này nói ĐỘNG THÁI (lên/xuống), con số bên cạnh mới nói ĐỘ LỚN. */
  const lo = Math.min(...mau);
  const hi = Math.max(...mau);
  const dai = hi - lo;
  const y = (v: number) => (dai < 1e-6 ? H / 2 : H - ((v - lo) / dai) * (H - 3) - 1.5);
  const xy = mau.map((v, i) => [(i / (mau.length - 1)) * W, y(v)] as const);
  const diem = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const mang = `0,${H} ${diem} ${W},${H}`;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={lon ? 'h-7 w-20 shrink-0 text-brand' : 'h-4 w-16 shrink-0 text-brand'}
      preserveAspectRatio="none"
      role="img"
      aria-label={nhan}
      data-download-sparkline=""
    >
      <defs>
        <linearGradient id={`mang-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.35" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon fill={`url(#mang-${uid})`} points={mang} />
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        points={diem}
      />
    </svg>
  );
}
