/**
 * DẢI TIẾN ĐỘ TIỆM CẬN — cho việc mà engine KHÔNG báo được đã xong bao nhiêu phần.
 *
 * ================================================================================================
 * ĐÂY LÀ MỘT DẢI GIẢ, VÀ NÓ PHẢI ĐƯỢC NÓI THẲNG RA
 * ================================================================================================
 * Engine chạy một lời gọi CHẶN; không có tiến độ thật để hiện. Dải này chỉ chạy theo ĐỒNG HỒ,
 * tiệm cận 90 % rồi dừng ở đó cho tới khi việc thật xong: `1 − exp(−t/τ)` không bao giờ chạm 1,
 * nên dải không thể đầy trước việc. **Một dải chạm 100 % rồi đứng im tệ hơn hẳn một dải dừng ở
 * 90 %.**
 *
 * Vì sao vẫn đáng làm: phản hồi thật của người dùng là *«ban đầu tưởng nó lag ko hoạt động, phải
 * chờ 1 lúc sau nó mới tách nền xong»*. Vấn đề không phải chín giây — vấn đề là chín giây IM
 * LẶNG. Một dải chạy kèm SỐ GIÂY THẬT đếm lên trả lời đúng câu họ đang hỏi («nó có đang làm gì
 * không?»), còn một dải giả vờ chính xác đến từng phần trăm mới là nói dối. Nên ở đây có cả con
 * số giây thật, và `note` để người gọi nói rõ đây là lần đầu của mỗi ảnh.
 *
 * ================================================================================================
 * VÌ SAO MỘT COMPONENT CHỨ KHÔNG HAI (gộp 26/08)
 * ================================================================================================
 * Trước 26/08 đây là hai hàm gần trùng khít: `MatteProgress` (`panels/BackgroundPanel.tsx:88`) và
 * `CutoutProgress` (`panels/DesignPanel.tsx:411`) — cùng `useState(0)`, cùng `setInterval(…, 100)`,
 * **cùng công thức τ chép tay**, cùng cây JSX 12 dòng. Khác đúng ba thứ: hằng τ, câu chữ, và có
 * `role="status"` hay không. Cả ba nay là prop.
 *
 * `DesignPanel` có sẵn một chú thích giải thích vì sao khi ấy KHÔNG import chéo:
 * *«nó là hàm riêng gắn với matteState của ẢNH ĐANG MỞ, còn ở đây đo chuỗi việc của riêng LAYER
 * (import + matte + 2 render) — cùng một bài hiển thị, hai nguồn thời gian khác nhau.»*
 * Lý do đó **vẫn đúng và vẫn được tôn trọng**: nó nói về NGUỒN THỜI GIAN, không nói về CÁCH VẼ.
 * `since` là prop, nên mỗi bên vẫn tự quyết định đồng hồ của mình bắt đầu từ đâu — chỉ có 12 dòng
 * JSX và một công thức là thôi chép hai bản.
 *
 * `label`/`note` nhận CHUỖI ĐÃ DỊCH, không nhận khoá: tầng `components/ui/` là primitive và
 * không biết gì về i18n; người gọi gói `t(...)` như mọi chỗ khác, nên gate ngôn ngữ vẫn nhìn
 * thấy câu chữ ở đúng nơi nó được dùng.
 */
import React from 'react';
import { useNhipKhiHien } from '../../hooks/useNhipKhiHien';
import { cn } from './cn';

export interface ProgressAsymptoteProps {
  /** `Date.now()` lúc việc bắt đầu. Đổi `since` là khởi động lại đồng hồ. */
  since: number;
  /**
   * Kỳ vọng thời gian của việc, tính bằng GIÂY. Dải dùng `τ = tauSeconds × 0.55` — hệ số 0,55 giữ
   * nguyên từ hai bản cũ, nó là thứ làm dải đi được quá nửa đường trong khoảng thời gian điển
   * hình thay vì bò cả phút.
   */
  tauSeconds: number;
  /** Câu chính, ĐÃ DỊCH. Ví dụ: `t('Separating subject…')`. */
  label: string;
  /** Dòng chú nhỏ dưới dải, ĐÃ DỊCH. */
  note: string;
  /** `'status'` để trình đọc màn hình đọc lên. Bỏ trống thì dải im lặng với assistive tech. */
  role?: 'status';
  className?: string;
}

export function ProgressAsymptote({
  since,
  tauSeconds,
  label,
  note,
  role,
  className,
}: ProgressAsymptoteProps): React.ReactElement {
  const [elapsed, setElapsed] = React.useState(0);

  /* NHỊP CHỈ ĐỂ VẼ ⇒ NGỦ KHI CỬA SỔ BỊ CHE (§A-13, 12/09). Đo trước khi sửa bằng chính PIN-06:
     dải này gõ 40 nhịp/4 giây kể cả lúc cửa sổ bị che hoàn toàn — 10 lần mỗi giây để vẽ một con
     số giây không ai nhìn. Dải dùng chung cho tách nền Retouch + Thiết kế, nên nó là chỗ đắt
     nhất trong 14 chỗ. Lúc hiện lại, `useNhipKhiHien` chạy `fn` NGAY nên con số nhảy thẳng tới
     giây thật trong một nhịp — không mất gì, vì `since` là mốc tuyệt đối chứ không phải bộ đếm
     cộng dồn. */
  React.useEffect(() => setElapsed((Date.now() - since) / 1000), [since]);
  useNhipKhiHien(() => setElapsed((Date.now() - since) / 1000), true, { msHien: 100 });

  const pct = Math.min(90, 90 * (1 - Math.exp(-elapsed / (tauSeconds * 0.55))));

  return (
    <div
      className={cn('rounded-control border border-brand-line bg-brand-tint px-3 py-2.5', className)}
      role={role}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-body-md text-brand-ink">{label}</span>
        <span className="text-mono-sm text-brand-ink tabular-nums">{elapsed.toFixed(1)}s</span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-control bg-hairline">
        <div
          className="h-full rounded-control bg-brand transition-[width] duration-100 ease-linear"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1.5 text-caption text-ink-soft">{note}</p>
    </div>
  );
}
