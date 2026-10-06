/**
 * THANH CHỌN CÔNG CỤ CỌ — MỘT KHUÔN CHO BỐN CHỖ CẦM CỌ CỦA RETOUCH (04/09).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lệnh Đại ca (04/09, đang bấm bản dev): «cùng là chức năng chọn brush nhưng mỗi tab Retouch,
 * Background hay Design lại thiết kế một kiểu riêng; tab Reshape cũng một kiểu riêng». Đo trên
 * bốn màn trước bản này:
 *
 *   Healing     hàng 5 `IconButton` md, KHÔNG có nút bật/tắt — cầm cọ bằng cách bấm thẳng nút.
 *   Background  `Button` sm «Brush leftovers» + «Clear» cạnh nhau, không hàng công cụ.
 *   Design      `Button` sm «Draw» + HAI dòng chữ hướng dẫn thường trực + 8 nút `gap-0.5` + «+».
 *   Reshape     `Button` sm «Reshape by hand» + nút Đảo chiều cạnh nó, rồi `SegmentedControl` 7
 *               ô icon, rồi 4 thanh trượt tự vẽ (`MiniSlider`) chen nhãn/số trên một dòng 22px.
 *
 * Bốn chỗ, bốn cỡ nút, ba cách xếp, hai kiểu thanh trượt. Không cái nào sai riêng lẻ — nhưng
 * người dùng đổi tab là phải học lại «cầm cọ ở đây bấm vào đâu». File này là câu trả lời duy
 * nhất cho câu hỏi ấy, và bốn panel chỉ còn việc kể tên công cụ của mình.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHUÔN — HAI HÀNG, TRÊN LÀ HÀNH ĐỘNG, DƯỚI LÀ CÔNG CỤ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 *   ┌────────────────────────────────────────────────┬──────┐
 *   │  [icon] Reshape by hand / Reshaping… drag…      │ aside│   ← `action`: <Button size="md">
 *   ├────────────────────────────────────────────────┴──────┤     trọn dòng; `aside` (tuỳ chọn)
 *   │  (○)(○)(●)(○)(○)(○)(○)                 [trailing]      │   ← `tools`: <IconButton size="md">
 *   └───────────────────────────────────────────────────────┘     gap-1 · aria-pressed · title
 *
 *   · Nút hành động ĐỨNG TRÊN, mang `aria-pressed`, và ĐỔI CHỮ khi đang bật («Draw» → «Drawing —
 *     click to stop»). Nó là `primary` KHI ĐANG BẬT và `secondary` khi tắt — theo đúng luật màu
 *     của app (DesignPanel, khối «Thêm layer»: *màu nhấn = TRẠNG THÁI ĐANG BẬT; bôi nó lên một
 *     nút luôn-đứng-đó là dạy sai cả quy ước đọc màu*) và theo gate UX-03 (`check:uxui`: primary
 *     phải là thiểu số ≤25% mỗi màn). Bốn nút bật cọ luôn xanh trên bốn tab là bốn nút primary
 *     không nói gì về trạng thái.
 *   · Hàng công cụ là `IconButton size="md"` (32px = `h-control-md`, cỡ control MẶC ĐỊNH của
 *     bảng), `rounded-full` như mọi IconButton, khe `gap-1` (4px — bậc lưới). Nút đang cầm là
 *     `primary` + `aria-pressed="true"`; tên đầy đủ nằm ở `aria-label`, và `title` ghép
 *     «Tên (phím tắt) — câu giải thích» để tooltip là nơi DUY NHẤT của lời giải thích — không
 *     có dòng chữ hướng dẫn thường trực nào dưới thanh (luật chữ gọn, `check:chu`).
 *   · `trailing` là chỗ cho nút PHỤ của hàng công cụ — «+» thêm cọ của Design, «Đảo chiều» của
 *     Reshape — đẩy sát mép phải bằng `ml-auto`. Hàng `flex-wrap`: 8 cây bút của Design + «+»
 *     ở khổ bảng 320px rơi xuống dòng hai chứ không bị cắt. `aside` là chỗ cho thứ đứng CẠNH nút
 *     hành động — chấm «?», số nét, nút «Clear» — không phải công cụ nên không nằm hàng dưới.
 *
 * KHÔNG CÓ THANH TRƯỢT Ở ĐÂY. Cỡ cọ / Amount / Flow / Spacing là `<Slider>` của app đặt NGAY
 * DƯỚI thanh này bởi người gọi, `gap-2` giữa các thanh — cùng một primitive với 25 thanh của bảng
 * tham số, nên «Size» của Reshape và «Brush size» của Background nhìn đúng là một thứ.
 *
 * HÀNH VI Ở LẠI STORE CỦA TỪNG TAB. Thanh này không biết «bấm nút đang cầm thì buông» hay «đổi
 * sang nút khác»: nó chỉ gọi `onChange(value)` với nút vừa bấm, và người gọi quyết (Healing:
 * bấm lại là buông; Reshape/Design: luôn có một chế độ đang cầm). Một primitive tự đoán luật
 * toggle là một primitive sẽ đoán sai ở tab thứ ba.
 */
import React from 'react';

import { Button } from './Button';
import { IconButton } from './IconButton';
import { cn } from './cn';

/** Một công cụ trên hàng dưới. Mọi chuỗi ĐÃ DỊCH — primitive không gọi `t()`. */
export interface BrushTool<T extends string = string> {
  value: T;
  /** Tên đầy đủ — vào `aria-label` và mở đầu tooltip. */
  label: string;
  icon: React.ReactNode;
  /** Câu giải thích — nối sau tên bằng « — » trong tooltip. Không bao giờ hiện thường trực. */
  title?: string;
  /** Phím tắt — hiện trong tooltip dạng «Tên (phím)». */
  shortcut?: string;
  disabled?: boolean;
}

/** Nút hành động chính — hàng trên, trọn dòng. */
export interface BrushToolbarAction {
  on: boolean;
  /** Chữ khi TẮT — «Reshape by hand», «Draw». */
  label: string;
  /** Chữ khi ĐANG BẬT — «Reshaping… drag on the photo». */
  onLabel: string;
  onToggle: () => void;
  icon?: React.ReactNode;
  title?: string;
  disabled?: boolean;
}

export interface BrushToolbarProps<T extends string = string>
  extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  action?: BrushToolbarAction;
  /** Đứng cạnh nút hành động: chấm «?», số nét, nút Clear. Không phải công cụ. */
  aside?: React.ReactNode;
  tools?: readonly BrushTool<T>[];
  /** Công cụ đang cầm; `null` khi không cầm gì. */
  value?: T | null;
  /** Gọi với nút VỪA BẤM — kể cả khi nó đang được cầm. Người gọi quyết buông hay giữ. */
  onChange?: (value: T) => void;
  /** Nút phụ ở mép phải hàng công cụ («+», Đảo chiều). */
  trailing?: React.ReactNode;
  /** Mờ cả thanh — chưa có ảnh, đang xuất. */
  disabled?: boolean;
}

/** «Tên (phím) — giải thích»: một cách ghép cho mọi tooltip công cụ của app. */
export function brushToolTitle(tool: Pick<BrushTool, 'label' | 'shortcut' | 'title'>): string {
  const head = tool.shortcut ? `${tool.label} (${tool.shortcut})` : tool.label;
  return tool.title ? `${head} — ${tool.title}` : head;
}

export function BrushToolbar<T extends string = string>({
  action,
  aside,
  tools,
  value = null,
  onChange,
  trailing,
  disabled = false,
  className,
  ...rest
}: BrushToolbarProps<T>) {
  const hasTools = (tools?.length ?? 0) > 0 || trailing != null;

  return (
    <div data-brush-toolbar {...rest} className={cn('flex flex-col gap-2', className)}>
      {action ? (
        <div className="flex items-center gap-2">
          <Button
            variant={action.on ? 'primary' : 'secondary'}
            size="md"
            className="min-w-0 flex-1"
            icon={action.icon}
            disabled={disabled || action.disabled}
            aria-pressed={action.on}
            title={action.title}
            onClick={action.onToggle}
          >
            <span className="truncate">{action.on ? action.onLabel : action.label}</span>
          </Button>
          {aside ? <div className="flex shrink-0 items-center gap-1">{aside}</div> : null}
        </div>
      ) : null}

      {hasTools ? (
        <div className="flex flex-wrap items-center gap-1">
          {tools?.map((tool) => {
            const active = tool.value === value;
            return (
              <IconButton
                key={tool.value}
                size="md"
                variant={active ? 'primary' : 'secondary'}
                disabled={disabled || tool.disabled}
                aria-pressed={active}
                aria-label={tool.label}
                title={brushToolTitle(tool)}
                onClick={() => onChange?.(tool.value)}
              >
                {tool.icon}
              </IconButton>
            );
          })}
          {trailing ? <div className="ml-auto flex shrink-0 items-center gap-1">{trailing}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
