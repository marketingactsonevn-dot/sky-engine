/**
 * MỘT HÀNH ĐỘNG PHỤ CỦA HEADER — VIẾT MỘT LẦN, VẼ ĐƯỢC HAI HÌNH DẠNG  (mũi B4, 28/08)
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY — BUG B-4: Ở CỬA SỔ HẸP, NÚT XUẤT BỊ ĐẨY RA NGOÀI MÀN HÌNH
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * Đo trên trình duyệt thật (vite dev, cỡ chữ 16px, giao diện tiếng Việt, engine sống):
 * header của Retouch cần **1227 px** mới đủ chỗ. Ở 1024×720 và 1100×700 thì cụm hành động —
 * `shrink-0`, đứng cuối hàng flex — TRÀN ra ngoài mép phải và nút **XUẤT** nằm trọn ngoài cửa
 * sổ (đo được: hộp của nó ở 1121…1203 px trong một cửa sổ rộng 1024). Không có thanh cuộn
 * ngang nào để với tới nó: `documentElement.scrollWidth` vẫn đúng bằng `innerWidth`, tức app
 * IM LẶNG nuốt mất hành động cuối cùng của cả một phiên làm việc.
 *
 * Cách chữa KHÔNG PHẢI là cắt bớt nút. Header hẹp thì cụm phụ **gom vào một nút «…»**, còn hai
 * thứ không bao giờ được rơi ra ngoài — **bộ chuyển workspace** và **nút hành động chính
 * (XUẤT)** — giữ nguyên chỗ. Mọi hành động vẫn tới được, chỉ đổi hình dạng.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * MỘT NGUỒN, HAI HÌNH DẠNG — VÀ ĐÓ LÀ ĐIỂM CHÍNH CỦA FILE NÀY
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * Cách làm hỏng chuyện này là viết cụm nút HAI LẦN: một bản JSX cho thanh rộng, một bản JSX cho
 * menu «…». Hai bản ấy lệch nhau trong đúng một lần sửa — thêm tooltip cho bản này mà quên bản
 * kia, đổi handler một bên. Nên ở đây một hành động là MỘT DỮ LIỆU (`MucHeader`), và có hai hàm
 * vẽ nó:
 *
 *   `<NutMuc>`          → nút tròn trên thanh   (đúng DOM mà `IconButton` vẫn sinh ra từ trước)
 *   `<HeaderOverflow>`  → một dòng trong menu «…» (icon + CHÍNH nhãn khả truy cập ấy)
 *
 * `label` gánh hai việc, cố ý: trên thanh nó là `aria-label` (một icon không phải một cái tên),
 * trong menu nó là chữ người đọc. Nhờ vậy menu không cần một bộ chữ thứ hai để dịch, và không
 * có cửa nào cho «nút nói một đằng, menu nói một nẻo».
 *
 * ⚠ KHÔNG dùng file này cho hành động CHÍNH (XUẤT / TẢI TẤT CẢ / BẮT ĐẦU RENDER) và KHÔNG dùng
 *   cho bộ chuyển workspace. Đó là hai thứ khuôn co ngang thề không bao giờ giấu đi; gate
 *   `check:header:hep` chấm đúng lời thề ấy.
 */
import React from 'react';
import { MoreHorizontal } from 'lucide-react';
import { IconButton, PopoverAnchor } from './ui';
import type { IconButtonSize, IconButtonVariant } from './ui';
import { cn } from './ui/cn';

/** Lối tô sáng của một nút đang BẬT — một chuỗi, dùng chung cả hai hình dạng. */
const LOP_BAT = 'border-brand-line bg-brand-tint text-brand';

/* ══ CỜ «THANH HEADER ĐANG HẸP» SỐNG Ở ĐÂY, KHÔNG Ở `Header.tsx` (04/09, mũi RESPONSIVE) ═══
   Trước 04/09 context này khai trong `Header.tsx`. Nhưng `HeaderViewControls` (ba nút cách-nhìn
   của Cut/Download/MiniMax) nay cũng phải đọc nó để tự gom vào «…», mà `Header.tsx` đã import
   `mucCachNhin` TỪ file ấy — đọc ngược lại là một vòng import giá trị. File này không import
   Header lẫn HeaderViewControls, và cả hai đều import nó, nên cờ đặt ở đây là hết vòng.
   `Header.tsx` vẫn RE-EXPORT `useHeaderHep` — `App.tsx`/`BuoiChupBar.tsx` không đổi dòng nào. */
export const HeaderHepContext = React.createContext(false);

/** «Thanh header đang hẹp» — đọc được từ BẤT KỲ node nào vẽ trong header. */
export function useHeaderHep(): boolean {
  return React.useContext(HeaderHepContext);
}

/**
 * MỤC MÀ CỤM ACTIONS CỦA WORKSPACE MUỐN GOM CHUNG VÀO «…» CÙNG BA NÚT CÁCH-NHÌN.
 *
 * Cut cắm mở/lưu dự án (`truoc`) và thư-mục-ra (`sau`) — đúng vị trí chúng đứng quanh ba nút
 * cách-nhìn trên thanh rộng, để menu «…» bày cùng thứ tự với thanh. `<HeaderViewControls>` đọc
 * context này khi hẹp và vẽ ĐÚNG MỘT nút «…» cho cả cụm; `App.tsx` (nơi tạo element view
 * controls) không phải biết gì — context đi theo VỊ TRÍ trong cây, không theo nơi tạo element.
 */
export interface MucGom {
  truoc: MucHeader[];
  sau: MucHeader[];
}
export const MucGomContext = React.createContext<MucGom | null>(null);

export interface MucHeader {
  /** Khoá React, và cũng là tên mà gate gọi mục này. Không hiện ra cho người dùng. */
  key: string;
  /** Icon (hoặc hai chữ cái, như nút VI/EN) — vào ruột nút tròn, và vào ô icon của dòng menu. */
  icon: React.ReactNode;
  /**
   * Tên khả truy cập. `aria-label` trên thanh, CHỮ TRONG MENU khi đã gom.
   * Viết như một câu ra lệnh («Thêm ảnh», «Mở Control Center») vì nó phải đọc được ở cả hai chỗ.
   */
  label: string;
  /** Tooltip — chỗ duy nhất đủ dài để nói phím tắt. Ở cả hai hình dạng. */
  title: string;
  onClick?: () => void;
  variant?: IconButtonVariant;
  /** Nút đang BẬT (lưới khuôn mặt). Cùng một lối tô sáng ở nút tròn lẫn ở dòng menu. */
  active?: boolean;
  /** Class riêng của mục (nút ngôn ngữ mang `text-label tracking-caps`). */
  className?: string;
  /** Mờ ở cả hai hình dạng (lưu dự án khi chưa có dự án). Tooltip vẫn nói vì sao. */
  disabled?: boolean;
}

/**
 * MỘT MỤC, VẼ THÀNH NÚT TRÒN TRÊN THANH.
 *
 * Sinh ra ĐÚNG cái DOM mà các nút này vẫn có từ trước khi có file này — cùng `IconButton`, cùng
 * `variant="secondary"` mặc định, cùng `aria-label`/`title`. Đây là điều kiện để đổi sang khuôn
 * dữ liệu mà không một gate nào (chúng tra nút bằng `aria-label`) phải sửa một ký tự.
 */
export function NutMuc({ muc }: { muc: MucHeader }) {
  return (
    <IconButton
      variant={muc.variant ?? 'secondary'}
      aria-label={muc.label}
      title={muc.title}
      onClick={muc.onClick}
      disabled={muc.disabled}
      className={cn(muc.active ? LOP_BAT : undefined, muc.className)}
    >
      {muc.icon}
    </IconButton>
  );
}

export interface HeaderOverflowProps {
  muc: MucHeader[];
  /** Tên khả truy cập + tooltip của chính nút «…». Người gọi dịch, file này không giữ chữ. */
  nhan: string;
  /* Bốn tuỳ chọn cho chỗ gọi THỨ HAI (26/09): khay hành động của thẻ Thư viện MiniMax — nút `sm`
     lối `ghost` như bốn nút cạnh nó, tooltip/màu đỏ khi lượt «Tiếp cảnh» gần nhất hỏng. Vắng mặt
     = đúng DOM của header như trước (gate `check:header:hep` không đổi một ký tự). */
  size?: IconButtonSize;
  variant?: IconButtonVariant;
  title?: string;
  className?: string;
}

/**
 * NÚT «…» + MENU CÁC MỤC ĐÃ GOM.
 *
 * Dùng lại `<PopoverAnchor>` (bắt Escape, bắt cú bấm ra ngoài) chứ không dựng cơ chế thứ hai —
 * cùng cái hộp mà bảng lịch sử, hộp hỏi-lại và dải buổi chụp đang dùng. `z-50` trên vỏ vì
 * `Shell` xếp header và thân là hai khối TĨNH cạnh nhau: một hộp không z-index bị thân vẽ đè.
 *
 * BẤM MỘT MỤC LÀ ĐÓNG MENU. Nút ngôn ngữ và nút lưới mặt đổi chính chữ/trạng thái đang bày
 * trong menu, nên để menu mở tiếp là bày một danh sách vừa tự viết lại dưới ngón tay người dùng.
 */
export function HeaderOverflow({ muc, nhan, size, variant = 'secondary', title, className }: HeaderOverflowProps) {
  const [mo, setMo] = React.useState(false);
  const dong = React.useCallback(() => setMo(false), []);

  return (
    <PopoverAnchor
      className="z-50"
      onDismiss={dong}
      popover={
        mo ? (
          <div className="flex flex-col">
            {muc.map((m) => (
              <button
                key={m.key}
                type="button"
                title={m.title}
                aria-pressed={m.active === undefined ? undefined : m.active}
                disabled={m.disabled}
                onClick={() => {
                  setMo(false);
                  m.onClick?.();
                }}
                className={cn(
                  'flex items-center gap-2 rounded-control px-2 py-1.5 text-left text-body-md hover:bg-sunken',
                  m.active ? 'text-brand' : 'text-ink',
                  m.disabled && 'cursor-not-allowed opacity-50 hover:bg-transparent',
                )}
              >
                <span
                  className={cn(
                    'grid size-4 shrink-0 place-items-center [&_svg]:size-4',
                    m.active ? 'text-brand' : 'text-ink-soft',
                  )}
                >
                  {m.icon}
                </span>
                <span className="min-w-0 truncate">{m.label}</span>
              </button>
            ))}
          </div>
        ) : null
      }
    >
      <IconButton
        variant={variant}
        size={size}
        aria-label={nhan}
        title={title ?? nhan}
        aria-haspopup="menu"
        aria-expanded={mo}
        onClick={() => setMo((v) => !v)}
        className={cn(mo ? LOP_BAT : undefined, className)}
      >
        <MoreHorizontal />
      </IconButton>
    </PopoverAnchor>
  );
}
