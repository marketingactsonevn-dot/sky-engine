/**
 * LƯỚI ĐỠ CUỐI CÙNG CỦA CẢ CÂY REACT — trước nó, MỘT lỗi render bất kỳ là ĐEN TOÀN MÀN.
 *
 * Đã tái hiện được (07/08): một exception ném ra trong lúc render làm React 19 unmount cả cây,
 * `#root` trống trơn, và người dùng mất trắng phiên làm việc mà không một chữ nào nói vì sao.
 * Lỗi vẫn nằm trong console, nhưng người dùng thật không mở console.
 *
 * LUẬT CỦA MÀN NÀY:
 *   · KHÔNG cố phục hồi state. Cây đã chết giữa một lượt render thì state trong RAM không còn
 *     đáng tin — dựng lại từ nó là mời đúng lỗi đó nổ lần hai. Reload là đường sạch: ảnh nằm
 *     trên đĩa, params quan trọng nằm ở engine/localStorage, phiên dựng lại được.
 *   · KHÔNG đi qua i18n hay bất kỳ module nào của app ngoài React. Màn này chỉ được phép dựa
 *     vào thứ KHÔNG THỂ hỏng cùng cây — một import ném lỗi lúc nạp là chính lưới đỡ thủng.
 *     Chữ vì thế viết thẳng tiếng Việt (ngôn ngữ mặc định của app), không qua `t()`.
 *   · Class component là BẮT BUỘC, không phải gu: React chưa có hook nào thay được
 *     `componentDidCatch`/`getDerivedStateFromError`.
 *   · Style bằng token của `index.css` (`bg-canvas`, `text-ink`…) — stylesheet đã nạp xong từ
 *     trước khi cây kịp hỏng, và màn lỗi cùng tông app thì đọc ra là «app còn sống, chỉ giao
 *     diện gặp lỗi», không phải một trang trắng lạ hoắc.
 */
import React from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Stack ĐẦY ĐỦ ra console — màn hình chỉ hiện một dòng message, người sửa cần cả
    // componentStack để biết lỗi nổ ở nhánh nào của cây.
    console.error('[ErrorBoundary] Giao diện gặp lỗi render:', error, info.componentStack);
    /* SỔ SỰ CỐ (mục 15) — `import()` ĐỘNG, và đó không phải để chia gói: luật đầu file cấm màn
       lỗi này phụ thuộc vào bất kỳ module nào của app, vì một import ném lỗi lúc nạp là chính
       lưới đỡ thủng. Import động + `.catch()` giữ nguyên lời hứa ấy: gọi được thì sổ có thêm
       một dòng, không gọi được thì màn lỗi vẫn hiện y như trước. Dải báo do `Header` vẽ, tức
       chỉ hiện SAU khi người dùng bấm «Tải lại giao diện» — đúng thứ tự: đọc lỗi trước, hỏi
       gửi báo cáo sau. */
    void import('../lib/telemetryRunState')
      .then((m) =>
        m.ghiNhanSuCo('ngoai-le-front', {
          loi: error.message || String(error),
          nguon: 'ErrorBoundary',
        }),
      )
      .catch(() => undefined);
  }

  override render(): React.ReactNode {
    const { error } = this.state;
    if (error === null) return this.props.children;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-canvas p-6">
        <div className="flex w-full max-w-100 flex-col gap-3 rounded-card bg-surface p-6 shadow-raised">
          <h1 className="text-title tracking-caps text-ink">GIAO DIỆN GẶP LỖI</h1>
          <p className="text-body text-ink-soft">
            Một lỗi trong giao diện làm màn hình không vẽ tiếp được. Ảnh và chỉnh sửa đã lưu vẫn
            nằm nguyên — tải lại giao diện là làm việc tiếp.
          </p>
          {/* Message NGUYÊN VĂN, chữ mono: «TypeError: x is undefined» nói được lỗi nằm đâu,
              còn một câu chung chung thì không nói gì cả. */}
          <p className="break-words rounded-control bg-sunken p-3 text-mono-sm text-ink-soft">
            {error.message || String(error)}
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-control-md rounded-control bg-brand px-4 text-label text-on-brand hover:bg-brand-hover"
            >
              TẢI LẠI GIAO DIỆN
            </button>
          </div>
        </div>
      </div>
    );
  }
}
