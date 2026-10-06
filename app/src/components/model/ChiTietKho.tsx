/**
 * «THƯ MỤC & CHI TIẾT KỸ THUẬT» — MỘT khối gập ở chân mỗi hàng model, cho CẢ BỐN workspace
 * (05/09 vòng 4, CH-01 + CH-02).
 *
 * =================================================================================================
 * VÌ SAO CÓ FILE NÀY, KHI VÒNG 3 ĐÃ GOM «một kho = MỘT thẻ»
 * =================================================================================================
 * Vòng 3 đưa thư mục và chi tiết kỹ thuật VÀO TRONG thẻ (`ModelCard footer`). Đúng hướng, nhưng
 * Đại ca test bản 2.5 vẫn nói Config Hub «vẫn rối… không cần phơi đường dẫn như hiện tại… thẻ model
 * còn nhiều tầng chữ và thông tin kỹ thuật LẶP». Đọc lại chính mã vòng 3 thì thấy ba chỗ in cùng
 * một đường dẫn cho MỘT kho:
 *
 *     dòng 3 của thẻ      …/SKY_Engine/ESRGAN     ← mặt chính, thứ Đại ca không cần
 *     summary khối gập    …/SKY_Engine/ESRGAN     ← lặp lần hai, vẫn ở mặt chính
 *     PathField bên trong /Users/Shared/…/ESRGAN  ← chỗ ĐÚNG của nó
 *
 * Và sd.cpp còn có HAI khối gập chồng nhau («Thư mục model» rồi «Chi tiết kỹ thuật»), tức hai dòng
 * chevron cho hai thứ mà người dùng đọc là một: «phần dành cho lúc cần truy».
 *
 * Nên khối này gộp cả hai làm MỘT, và **summary KHÔNG in đường dẫn** — nó chỉ nói cái gì nằm trong.
 * Đường dẫn đầy đủ, đọc và BÔI ĐEN CHÉP ĐƯỢC, nằm ở `PathField wrap` bên trong (xem `wrap` ở
 * `ui/PathField.tsx`: cắt đuôi trong một khối người ta mở ra ĐỂ đọc đường dẫn là giấu đúng thứ vừa
 * mở ra tìm).
 *
 * =================================================================================================
 * BA CHỖ, ĐÚNG THỨ TỰ ƯU TIÊN — VÀ KHÔNG CÓ CHỖ THỨ TƯ
 * =================================================================================================
 *   `thuMuc`  hàng có NÚT (Đổi… · Dời… · Mở thư mục) — thứ duy nhất trong đây bấm được;
 *   `soLieu`  sự thật chỉ-ĐỌC: kiến trúc, số file, runtime, bản dựng, tỉ lệ có sẵn;
 *   `them`    node tự do cho ca riêng (đường engine dài, một `Callout` «không thấy FFmpeg»).
 *
 * VÌ SAO `soLieu` CHỨ KHÔNG PHẢI CHỮ TỰ DO: trước đợt này mỗi kho tự chọn chỗ đặt sự thật kỹ thuật
 * của nó — `code` trên mặt thẻ (ESRGAN: «RRDBNet ONNX · ×2 + ×4»), `meta` ở dòng 3 (YOLOX: «80
 * lớp»), một `StatRow` trong khối gập (sd.cpp: «Bản dựng»). Ba nơi cho một loại sự thật là ba cách
 * trình bày sẽ lệch nhau ở lượt sửa sau. Nay chúng có đúng một địa chỉ.
 *
 * RỖNG THÌ KHÔNG MỌC (luật ⑥ của §Q10): không thư mục, không số liệu, không `them` ⇒ `null`.
 * Một dòng chevron mở ra chỗ trống tệ hơn một dòng chevron không có mặt.
 */
import * as React from 'react';
import { FolderOpen } from 'lucide-react';
import { Disclosure, StatRow } from '../ui';
import { useT } from '../../lib/i18n';

/**
 * HÀNH ĐỘNG PHỤ CỦA THẺ MODEL, GIAO XUỐNG KHỐI CHI TIẾT QUA CONTEXT (07/09 v8).
 *
 * Lệnh Boss: *«nút Delete vs Use another model cần nằm bên trong Folder & technical detail»*.
 * Đúng chỗ: cả hai đều là việc BẢO TRÌ một kho — cùng họ với «Đổi thư mục…» và «Mở thư mục»,
 * không cùng họ với «Tải về» (hành động chính, phải thấy ngay mà không cần mở gì).
 *
 * VÌ SAO CONTEXT CHỨ KHÔNG PHẢI MỘT PROP: `footer` của `ModelCard` là một node do CHỖ GỌI dựng —
 * bảy khối kho, mỗi khối tự tạo `<ChiTietKho …/>` của nó. Thẻ không với vào trong node ấy được,
 * và thêm một prop `hanhDong` thì phải sửa cả bảy chỗ gọi (rồi chỗ thứ tám sinh sau sẽ quên).
 * Context để THẺ nói và KHỐI nghe, không chỗ gọi nào phải biết.
 *
 * `null` = không có thẻ nào bọc (khối chi tiết đứng một mình) ⇒ không mọc hàng hành động.
 */
export const HanhDongKhoContext = React.createContext<React.ReactNode>(null);

export interface SoLieuKyThuat {
  /** Nhãn micro-caps bên trái, người gọi đã dịch. */
  nhan: string;
  /** Giá trị bên phải — chuỗi hoặc node (ví dụ một `<span title=…>` cho bản dựng cắt 8 ký). */
  gia: React.ReactNode;
  /** Giá trị là mã máy (kiến trúc, bản dựng, tên file) ⇒ token mono. */
  mono?: boolean;
}

export interface ChiTietKhoProps {
  /** `ModelRootRow` / `PathField` đã dựng sẵn ở nơi gọi — mỗi họ model một lệnh Rust khác nhau. */
  thuMuc?: React.ReactNode;
  soLieu?: (SoLieuKyThuat | null | false)[];
  them?: React.ReactNode;
  /** Thay chữ summary mặc định khi khối không có thư mục nào (chỉ còn số liệu). */
  summary?: React.ReactNode;
  className?: string;
}

export function ChiTietKho({ thuMuc, soLieu, them, summary, className }: ChiTietKhoProps) {
  const t = useT();
  const hanhDong = React.useContext(HanhDongKhoContext);
  const hang = (soLieu ?? []).filter((s): s is SoLieuKyThuat => !!s);
  if (!thuMuc && hang.length === 0 && !them && !hanhDong) return null;
  return (
    <Disclosure
      className={className}
      summary={summary ?? (
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <FolderOpen className="size-3.5 shrink-0" aria-hidden />
          {thuMuc ? t('Folder & technical details') : t('Technical details')}
        </span>
      )}
    >
      {/* THÂN LÀ MỘT TẤM CÓ VIỀN (06/09 v7, theo mẫu Boss gửi). Trước hôm nay nó là ba khối đứng
          trần ngay dưới dòng chevron, nên khi mở ra không có gì nói «phần này thuộc về cái thẻ
          trên» — và ở một cột bảy thẻ liên tiếp, một khối mở ra trông y hệt một thẻ mới. Viền
          1px + nền lún là hai tín hiệu rẻ nhất nói «đây là bên trong», và không thêm một bậc
          bóng nào (luật §5: ba tầng nổi, không đẻ tầng thứ tư cho một chi tiết phụ). */}
      <div className="mt-2 flex min-w-0 flex-col gap-3 rounded-control border border-hairline bg-canvas p-3">
        {thuMuc}
        {/* Bố cục do THẺ sở hữu (một hàng nút, có thể kèm danh sách bên dưới) — khối này chỉ cho
            chỗ đứng. Bọc thêm một `flex-wrap` ở đây là ép một danh sách dọc nằm ngang. */}
        {hanhDong ?? null}
        {hang.length > 0 ? (
          <div className="flex flex-col gap-1">
            {hang.map((s, i) => (
              <StatRow key={`${s.nhan}-${i}`} label={s.nhan} value={s.gia} mono={s.mono} tone="muted" />
            ))}
          </div>
        ) : null}
        {them}
      </div>
    </Disclosure>
  );
}
