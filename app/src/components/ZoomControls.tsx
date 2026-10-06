/**
 * THE ZOOM CLUSTER — `<ZoomCluster>`, ghim ở góc TRÊN-PHẢI của khung ảnh.
 * (Đại ca chốt 02/08 chiều: GIỮ cụm này — có nút cho người không nhớ phím tắt.)
 *
 * VÌ SAO NÓ Ở GÓC VÀ XẾP DỌC. Khung ảnh là thứ người retouch nhìn suốt phiên làm việc; bất cứ
 * control nào trôi vào giữa khung là che đúng chỗ họ đang soi. Prototype đặt zoom ở góc trên-phải
 * và chế độ xem ở góc dưới-trái — hai góc chéo nhau, không góc nào đè lên mặt người trong ảnh
 * (ảnh chân dung fit theo chiều cao nên nó chiếm dải GIỮA khung, hai mép trái/phải là nền dot).
 * Xếp dọc chứ không ngang vì cột 32px ăn vào mép phải của ảnh ít hơn hàng 140px.
 *
 * NÓ NỔI, NÊN NÓ MANG `shadow-raised`. Đây là bậc bóng thứ ba trong `index.css`, và định nghĩa của
 * nó nói đúng trường hợp này: "floating or moving — dialogs, popovers, the floating controls at the
 * canvas corners". Bản thân các nút bên trong vẫn PHẲNG (luật: nút không có bóng) — cái nổi là
 * TẤM NỀN chứa chúng, không phải từng nút.
 *
 * ============================================================================================
 * ZOOM KHÔNG GỌI `/preview` — `docs/BAY-RETOUCH.md` §I-4
 * ============================================================================================
 * `maxSize` là một phần khoá cache phiên của engine (`key = (path, max_size)`), đo được 741 ms cho
 * request đầu tiên sau khi đổi 1600 → 1200, và nó chiếm thêm một ô trong 4 ô LRU. Nên zoom là
 * `transform: scale()` thuần DOM, 0 request. File này vì thế chỉ phát ra bốn callback — nó không
 * biết `lib/api.ts` tồn tại, và không được biết.
 *
 * BẢNG BẬC ZOOM SỐNG Ở ĐÂY, KHÔNG PHẢI Ở BA CHỖ. `useKeyboardShortcuts()` (phím `+` / `-`, §7),
 * `<ZoomSegmented>` trong filmstrip và cụm nút này phải nhảy đúng cùng một bậc, nếu không bấm `+`
 * và bấm nút cộng cho ra hai con số khác nhau — một lỗi không ai báo cáo nhưng ai cũng thấy sai.
 * Ba hàm dưới đây là nguồn duy nhất; import chúng thay vì gõ lại mảng.
 */
/* SỔ NEO «§»: «§N»/«§N.M» trơ trong file này trỏ vào bản mô tả màn hình cũ (xoá 02/08, không còn
   bản đọc lại); sổ mục của nó — tấm bản đồ duy nhất còn lại — ở đầu `src/App.tsx`. */

import React from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { Button, Divider, IconButton } from './ui';
import { cn } from './ui/cn';
import { useT } from '../lib/i18n';

/**
 * Bậc zoom, lấy nguyên văn từ §7: `+` / `-` đi theo 1 · 1.5 · 2 · 3 · 4 · 6 · 8.
 *
 * `1` là FIT chứ không phải "100% pixel gốc" — xem `formatZoom` bên dưới. Bậc nhân dần (×1.5, ×1.33,
 * ×1.5 …) chứ không cộng đều: mắt đọc zoom theo tỉ lệ, nên một bước cộng cố định cho cảm giác nhảy
 * rất xa lúc gần fit và không nhúc nhích lúc đang soi 8×.
 */
export const ZOOM_STEPS: readonly number[] = [1, 1.5, 2, 3, 4, 6, 8];

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 8;

/**
 * TRẦN THẬT của một tấm ảnh cụ thể — `ZOOM_MAX`, HOẶC mức 1:1 nếu mức đó còn cao hơn.
 *
 * ĐÂY LÀ MỘT LỖI ĐO ĐƯỢC TRÊN APP THẬT, không phải một tuỳ chọn. `zoom` là bội số của FIT, nên
 * mức 1:1 phụ thuộc khổ ảnh VÀ khổ khung xem: demo_train_1 (5464×8192) trên khung xem rộng 777px
 * fit theo chiều cao cho `fitW` = 344px, tức **1:1 nằm ở 15,86×** — gần gấp đôi trần 8 ghi cứng
 * ở trên. Hệ quả: bấm «100%» trên đúng loại ảnh mà nút đó sinh ra để phục vụ (ảnh máy ảnh
 * full-frame) thì nó dừng ở 8× và KHÔNG BAO GIỜ tới được 1:1 — người dùng nhận một mức phóng
 * bằng một nửa và không có gì báo là nó chưa tới nơi.
 *
 * CÓ MỘT TRẦN THỨ HAI, và nó là nửa còn lại của cùng lỗi này: `useStore.setZoom` từng kẹp
 * `Math.min(8, …)` lần nữa ở tầng store. Hai chỗ cùng kẹp một con số ghi cứng thì sửa một chỗ
 * không đủ — xem ghi chú tại đó.
 *
 * Trần 8 vẫn đúng cho việc BƯỚC BẰNG NÚT (bảng bậc dừng ở 8, và 8× fit đã rất sâu); cái sai là
 * dùng nó làm trần cho cả mức 1:1. Truyền `null` khi chưa biết khổ ảnh thật ⇒ giữ nguyên trần cũ.
 */
export function zoomCeil(oneToOne: number | null | undefined): number {
  return oneToOne && Number.isFinite(oneToOne) ? Math.max(ZOOM_MAX, oneToOne) : ZOOM_MAX;
}

/**
 * Bậc kế tiếp lớn hơn `zoom`. Đã qua bậc cuối của bảng thì nhảy thẳng tới `ceil` — với ảnh lớn
 * đó chính là mức 1:1, tức nút `+` đưa nốt người dùng tới pixel thật thay vì đứng im ở 8×.
 */
export function zoomInFrom(zoom: number, ceil: number = ZOOM_MAX): number {
  for (const step of ZOOM_STEPS) if (step > zoom + 1e-6 && step < ceil - 1e-6) return step;
  return ceil;
}

/** Bậc kế tiếp nhỏ hơn `zoom`. Đã ở fit thì đứng yên. */
export function zoomOutFrom(zoom: number): number {
  for (let i = ZOOM_STEPS.length - 1; i >= 0; i -= 1) {
    const step = ZOOM_STEPS[i] as number;
    if (step < zoom - 1e-6) return step;
  }
  return ZOOM_MIN;
}

/**
 * Con số trên cụm nút.
 *
 * `zoom` trong store là BỘI SỐ CỦA FIT (`1 = fit`, §2.1), nên `1` hiện ra là `100%`. Đó là quy ước
 * của Lightroom/Capture One và của prototype, và nó KHÔNG có nghĩa "một pixel màn hình = một pixel
 * ảnh gốc": con số này nói về KHUNG, còn việc pixel đang nhìn có thật hay không thì badge ở góc
 * dưới-phải nói (§3.5) — nay badge đó có ba trạng thái «PROXY / đang tải / 1:1» thay vì một.
 */
export function formatZoom(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}

export interface ZoomControlsProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  /** Bội số của fit. `1` = vừa khung; trần là 8 (§7). */
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** Về `zoom = 1`. Phím tắt `F`. */
  onFit: () => void;
  /**
   * Tuỳ chọn: nhảy tới 1:1 — một pixel của khung ảnh thật = một pixel CSS (§3.5), và từ đợt này
   * vùng đang nhìn được THAY bằng pixel thật lấy từ `POST /tile` thay vì phóng to bản proxy. Có
   * truyền thì ô phần trăm thành nút bấm được; không truyền thì nó là một con số đọc, và
   * `<ZoomSegmented>` dưới filmstrip là nơi duy nhất có nút 1:1.
   */
  onActual?: () => void;
  /**
   * Trần thật cho tấm ảnh này — xem `zoomCeil`. Thiếu thì lùi về `ZOOM_MAX`, và nút `+` sẽ tắt ở
   * 8× kể cả khi 1:1 còn cao hơn (đúng hành vi cũ, cho những chỗ chưa biết khổ ảnh).
   */
  max?: number;
  /** Chưa mở ảnh nào thì cả cụm tắt — zoom vào khoảng trống không có nghĩa gì. */
  disabled?: boolean;
}

export function ZoomControls({
  zoom,
  onZoomIn,
  onZoomOut,
  onFit,
  onActual,
  max = ZOOM_MAX,
  disabled = false,
  className,
  ...rest
}: ZoomControlsProps) {
  const t = useT();
  const atMax = zoom >= max - 1e-6;
  const atMin = zoom <= ZOOM_MIN + 1e-6;
  const readout = formatZoom(zoom);

  return (
    <div
      {...rest}
      className={cn(
        // `p-1` = 4px quanh một cột nút 28px → tấm nền 36px. gap 4px, đúng lưới.
        'flex flex-col items-center gap-1 rounded-control bg-surface p-1 shadow-raised',
        className,
      )}
    >
      <IconButton
        size="sm"
        aria-label={t('Zoom in')}
        title={t('Zoom in')}
        disabled={disabled || atMax}
        onClick={onZoomIn}
      >
        <ZoomIn />
      </IconButton>

      <IconButton
        size="sm"
        aria-label={t('Zoom out')}
        title={t('Zoom out')}
        disabled={disabled || atMin}
        onClick={onZoomOut}
      >
        <ZoomOut />
      </IconButton>

      <Divider />

      {/*
        Ô phần trăm. `w-control-lg px-0` ghi đè padding ngang của <Button> để bốn ký tự `800%` nằm
        vừa một cột 40px mà không đẩy cụm rộng ra; twMerge bỏ hẳn `px-2.5` của primitive thay vì để
        hai lớp tranh nhau theo thứ tự stylesheet (xem cn.ts).
        `text-mono-sm` đã có `tabular-nums`, nên 100% → 150% không làm cụm nhích ngang.
      */}
      {onActual ? (
        <Button
          variant="ghost"
          size="sm"
          className="w-control-lg px-0 text-mono-sm"
          title={t('Actual pixels — 1:1 against the original file, rendered through the export pipeline')}
          aria-label={t('Zoom {readout}. Go to actual pixels', { readout })}
          disabled={disabled}
          onClick={onActual}
        >
          {readout}
        </Button>
      ) : (
        <span
          className="flex h-control-sm w-control-lg items-center justify-center text-mono-sm text-ink-soft"
          title={t('Zoom level. 100% is fit to window')}
        >
          {readout}
        </span>
      )}

      <IconButton
        size="sm"
        aria-label={t('Fit to window')}
        title={t('Fit to window (F)')}
        disabled={disabled || atMin}
        onClick={onFit}
      >
        <Maximize2 />
      </IconButton>
    </div>
  );
}
