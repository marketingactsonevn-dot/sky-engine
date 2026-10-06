/**
 * A LEFT / RIGHT PAIR WITH A LINK BUTTON — the control a face needs and a face alone.
 *
 * Một khuôn mặt không đối xứng. `params.py` vì thế tách mọi slider bóp mặt thành hai trường
 * `_l` / `_r` riêng biệt, và engine KHÔNG biết gì về chuyện khoá hai bên — chuyện đó xảy ra
 * hoàn toàn ở đây, trong UI.
 *
 * ==========================================================================================
 * VÌ SAO NÚT KHOÁ MẶC ĐỊNH BẬT, VÀ VÌ SAO CÓ MỘT TRƯỜNG HỢP NÓ PHẢI TẮT
 * ==========================================================================================
 * Chỉnh một bên má rồi chỉnh nốt bên kia bằng tay là hai thao tác cho một ý định, và người
 * retouch làm việc đó vài trăm lần một ngày. Nên khoá là mặc định.
 *
 * NGOẠI LỆ: ảnh nghiêng. Khi `analysis.roll_deg > 8`, hai nửa mặt chiếu lên mặt phẳng ảnh với
 * tỉ lệ khác nhau — kéo bằng nhau là chỉnh vừa bên này và quá tay bên kia. Người gọi truyền
 * `linked={false}` + `linkTitle` giải thích, chứ component này không tự đoán.
 *
 * ==========================================================================================
 * CỜ CHẶN ĐỆ QUY — hai dòng, và thiếu nó là treo trình duyệt
 * ==========================================================================================
 * Khoá nghĩa là "ghi L thì ghi luôn R". Nếu người gọi phản hồi giá trị R mới ngược trở lại
 * đúng trong lượt render đó (một store ghi đồng bộ, một effect mirror, một controlled input
 * chạy vòng), lệnh ghi R sẽ sinh ra một lệnh ghi L, sinh ra một lệnh ghi R… `echo` chặn đúng
 * chuyện đó: trong lúc một lượt lan truyền đang chạy, mọi lượt lan truyền mới bị bỏ qua.
 *
 * Component này KHÔNG dựng slider riêng — nó dùng `<Slider>` của `components/ui`, mỗi bên một
 * cái, với nhãn `L` / `R` do chính primitive vẽ. Cái duy nhất nó thêm vào là nút khoá ở giữa
 * và cái nhãn cụm ở trên.
 */
import React from 'react';
import { Link, Link2Off } from 'lucide-react';
import { IconButton, InfoDot, Slider } from '../ui';
import type { SliderKind } from '../ui';
import { cn } from '../ui/cn';
import { nhanTheoChu } from '../ui/capsTracking';
import { RulerStrip } from '../RulerStrip';
import { useT } from '../../lib/i18n';
import { O_LECH } from './oLech';

/** Hai nửa của một cặp. Luôn đi cùng nhau — không bao giờ có một nửa. */
export interface PairValue {
  left: number;
  right: number;
}

export interface PairSliderProps {
  /** Nhãn cụm, hiện phía trên hai thanh: "Jaw", "Smile Line", "Cheekbones". */
  label: React.ReactNode;
  /** `bipolar` cho warp, `unipolar` cho retouch. Smile Line là cặp `unipolar` DUY NHẤT. */
  kind?: SliderKind;
  value: PairValue;
  /** Chạy suốt lúc kéo. Chỉ đổi state cục bộ ở đây, đừng gọi `/preview`. */
  onChange: (next: PairValue) => void;
  /**
   * Chạy đúng một lần khi nhả chuột / nhả phím. Đây mới là chỗ gọi `/preview`. `cach = 'gan'` khi đó
   * là nhấp đúp về mặc định — một giá trị nói thẳng (HM-RT-15 pha 2b: chỉnh cùng lúc thì mọi ảnh
   * nhận đúng mặc định, không cộng phần chênh).
   */
  onCommit: (next: PairValue, cach?: 'gan') => void;
  /** HM-RT-15 pha 2b — bên nào lệch trong nhóm chỉnh cùng lúc thì ô số bên ấy hiện «—». */
  lech?: { left: boolean; right: boolean };
  /** Câu giải thích trên ô «—» (đã dịch — `cauGiaiLech`). */
  lechTitle?: string;
  linked: boolean;
  onLinkedChange: (linked: boolean) => void;
  disabled?: boolean;
  /** Câu giải thích trên nút khoá — dùng khi ảnh nghiêng khiến khoá là lựa chọn sai. */
  linkTitle?: string;
  /** Chấm ⛔ đặt trước nhãn cụm khi engine chưa đọc trường này. */
  leading?: React.ReactNode;
  /** Bài giảng của cặp — chấm «?» sau nhãn cụm (đã dịch). Xem `RowBase.info` ở Group.tsx. */
  info?: string;
  /** Double-click vào thanh → trả cả hai bên về số này. */
  defaultValue?: number;
  /** Endpoint thật của cả hai thanh. Thiếu thì Slider dùng mặc định theo `kind`. */
  min?: number;
  max?: number;
  /**
   * Vẽ hai bên bằng thanh RĂNG CƯA (`RulerStrip`) thay cho track+núm — lệnh 31/07 cho tab Makeup.
   *
   * Nút khoá, cờ chặn đệ quy và double-click-trả-cả-hai-bên KHÔNG đổi: chỉ đổi bộ áo của hai
   * thanh. Đó là lý do chế độ này sống ở ĐÂY chứ không phải một component cặp thứ hai — một bản
   * sao là một chỗ để cơ chế khoá trôi lệch.
   */
  ruler?: boolean;
}

type Side = 'left' | 'right';

export function PairSlider({
  label,
  kind = 'bipolar',
  value,
  onChange,
  onCommit,
  linked,
  onLinkedChange,
  disabled = false,
  linkTitle,
  leading,
  info,
  defaultValue = 0,
  min,
  max,
  ruler = false,
  lech,
  lechTitle,
}: PairSliderProps) {
  /* Nhãn cụm đã được `<Group>` dịch trước khi truyền vào; `t` ở đây lo chữ của RIÊNG nút khoá
     và hai aria-label trái/phải. */
  const t = useT();

  /* Cờ chặn đệ quy. Xem ghi chú đầu file — nó là thứ duy nhất đứng giữa nút khoá và một
     vòng lặp vô hạn nếu người gọi ghi ngược giá trị về đồng bộ. */
  const echo = React.useRef(false);

  const propagate = (side: Side, next: number, emit: (v: PairValue) => void) => {
    if (echo.current) return;
    echo.current = true;
    try {
      if (linked) {
        emit({ left: next, right: next });
      } else if (side === 'left') {
        emit({ left: next, right: value.right });
      } else {
        emit({ left: value.left, right: next });
      }
    } finally {
      echo.current = false;
    }
  };

  const resetBoth = () => onCommit({ left: defaultValue, right: defaultValue }, 'gan');
  /* Ô «—» của một bên: chữ `O_LECH` thay số, câu giải thích làm tooltip. */
  const lechBen = (side: Side) => (side === 'left' ? lech?.left : lech?.right) ?? false;
  const dinhDang = (side: Side) => (lechBen(side) ? () => O_LECH : undefined);

  /* Endpoint thật của thước: `RulerStrip` BẮT BUỘC có `lo`/`hi`, còn `Slider` tự suy theo `kind`.
     Suy đúng một chỗ ở đây để hai nhánh không bao giờ chạy trên hai dải khác nhau. */
  const lo = min ?? (kind === 'bipolar' ? -100 : 0);
  const hi = max ?? 100;

  /**
   * Một bên của cặp, vẽ bằng thước. `RulerStrip` không tự có nhãn lẫn ô số — nó là một dải vạch
   * thuần tuý — nên hàng nhãn `L 40` / `R 40` được vẽ ở đây, cùng token với nhãn của `Slider`.
   */
  const rulerSide = (side: Side) => {
    const v = side === 'left' ? value.left : value.right;
    return (
      /* Double-click phải trả CẢ HAI bên về mặc định, y như nhánh `Slider`. `RulerStrip` tự xử lý
         double-click của riêng nó (commit về `origin` của bên đó) và KHÔNG chặn nổi bọt, nên
         handler ở đây chạy nối tiếp và chốt nốt bên kia. */
      <div className="min-w-0 flex-1" onDoubleClick={() => !disabled && resetBoth()}>
        <div className="mb-1 flex items-baseline justify-between gap-1">
          <span className="text-label-xs text-ink-soft uppercase">
            {side === 'left' ? 'L' : 'R'}
          </span>
          <span className="text-mono text-ink-soft" title={lechBen(side) ? lechTitle : undefined} data-lech={lechBen(side) ? '' : undefined}>
            {lechBen(side) ? O_LECH : kind === 'bipolar' && v > 0 ? `+${v}` : v}
          </span>
        </div>
        <RulerStrip
          value={v}
          lo={lo}
          hi={hi}
          step={1}
          origin={defaultValue}
          disabled={disabled}
          size="sm"
          label={
            typeof label === 'string'
              ? t(side === 'left' ? '{label} left' : '{label} right', { label })
              : t(side === 'left' ? 'left' : 'right')
          }
          onStart={() => {}}
          onDrag={(next) => propagate(side, next, onChange)}
          onCommit={(next) => propagate(side, next, onCommit)}
        />
      </div>
    );
  };

  return (
    <div className={cn('w-full', disabled && 'opacity-50')}>
      {/* Nhãn cụm: `label-xs` CÂU THƯỜNG (04/09, §1), tông phụ. Nó đặt tên cho hai thanh bên dưới
          chứ không phải cho một thanh, nên nó nhỏ hơn nhãn của một slider đơn. Token theo chính
          chuỗi — cùng phép với nhãn ChoiceRow để hai loại tiêu đề con này không lệch nhau. */}
      <div className={cn('mb-1.5 flex items-center gap-1.5 text-ink-soft', nhanTheoChu(label, 'label-xs'))}>
        {leading}
        <span className="min-w-0 truncate">{label}</span>
        {info && typeof label === 'string' ? (
          <InfoDot label={label} align="start" className="-my-1">
            {info}
          </InfoDot>
        ) : null}
      </div>

      {/* `items-end`: hai thanh và nút khoá phải nằm trên cùng một đường đáy, vì mỗi thanh
          còn có một dòng nhãn cao thấp khác nhau ở trên. */}
      <div className="flex items-end gap-2">
        {ruler ? (
          rulerSide('left')
        ) : (
          <Slider
            label="L"
            kind={kind}
            value={value.left}
            min={min}
            max={max}
            format={dinhDang('left')}
            title={lechBen('left') ? lechTitle : undefined}
            data-lech={lechBen('left') ? '' : undefined}
            disabled={disabled}
            aria-label={typeof label === 'string' ? t('{label} left', { label }) : t('left')}
            onChange={(v) => propagate('left', v, onChange)}
            onCommit={(v) => propagate('left', v, onCommit)}
            onDoubleClick={resetBoth}
          />
        )}

        <IconButton
          variant="ghost"
          size="sm"
          aria-pressed={linked}
          aria-label={linked ? t('Unlink left and right') : t('Link left and right')}
          title={
            linkTitle ??
            (linked ? t('Linked — dragging one side moves both') : t('Adjust each side separately'))
          }
          disabled={disabled}
          onClick={() => onLinkedChange(!linked)}
          /* Khoá là một trạng thái BẬT, và trạng thái bật trong app này là `brand-tint` +
             `brand-ink`, y như một chip đang chọn. Nút khoá lùi 6px để đáy của nó ngang với
             đáy thanh trượt — 28px nút cạnh 16px thanh. */
          className={cn('mb-1.5 shrink-0', linked && 'bg-brand-tint text-brand-ink')}
        >
          {linked ? <Link /> : <Link2Off />}
        </IconButton>

        {ruler ? (
          rulerSide('right')
        ) : (
          <Slider
            label="R"
            kind={kind}
            value={value.right}
            min={min}
            max={max}
            format={dinhDang('right')}
            title={lechBen('right') ? lechTitle : undefined}
            data-lech={lechBen('right') ? '' : undefined}
            disabled={disabled}
            aria-label={typeof label === 'string' ? t('{label} right', { label }) : t('right')}
            onChange={(v) => propagate('right', v, onChange)}
            onCommit={(v) => propagate('right', v, onCommit)}
            onDoubleClick={resetBoth}
          />
        )}
      </div>
    </div>
  );
}
