/**
 * HỆ THIẾT KẾ CỦA HỌ HỘP THOẠI «TẠO MỚI / XUẤT» — bốn mảnh dùng chung cho BỐN popup
 * (Xuất video · Xuất ảnh · Tài liệu mới · Ghép ảnh mới). Chốt 06/09 vòng 5.
 *
 *   <DialogColumns wide="@min-[820px]:grid-cols-[minmax(0,168px)_minmax(0,1fr)_minmax(0,288px)]">
 *     <DialogColumn>            …rãnh phân loại…                       </DialogColumn>
 *     <DialogColumn scroll>     <DialogHeading>Mạng xã hội</DialogHeading> …lưới ô mẫu… </DialogColumn>
 *     <DialogColumn divider>    <DialogHeading step={3}>Xem trước</DialogHeading>
 *                               <DialogPreview w={1080} h={1350} value="1080 × 1350 px" detail="4:5 · Đứng" />
 *     </DialogColumn>
 *   </DialogColumns>
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ — LỆNH ĐẠI CA 06/09 VÒNG 5, VÀ NÓ THAY MỘT CÁCH HIỂU CŨ
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Nguyên văn: «Giữ nhận diện SKY Engine, nhưng ĐƯỢC ĐIỀU CHỈNH typography và size chữ khi cần để
 * tạo phân cấp hợp lý. Yêu cầu trước đây “giữ UI toàn app cho chữ và size chữ” KHÔNG được dùng để
 * bảo vệ một bố cục khó đọc hoặc giữ tiêu đề nhỏ/yếu hơn nội dung bên dưới… Bốn popup phải cùng
 * một hệ thiết kế về header, nhóm nội dung, trạng thái chọn, preview và footer.»
 *
 * BỆNH ĐO ĐƯỢC Ở BẢN 2.6 (ảnh Đại ca gửi, và đọc thẳng trong mã):
 *
 *   bậc 1  tiêu đề hộp        `text-title`        15 / 600 / ink
 *   bậc 2  tiêu đề nhóm       `text-label-xs-lc`  10 / 500 / ink-soft   ← NHỎ HƠN bậc 3
 *   bậc 3  tên lựa chọn       `text-body`         13 / 400 / ink
 *
 * Tức bậc 1 chỉ hơn bậc 3 đúng HAI pixel, còn bậc 2 thì nhỏ hơn và mờ hơn cả bậc 3. Mắt không đọc
 * ra «đây là một nhóm» — nó đọc ra một danh sách phẳng có vài chữ xám bị lạc vào giữa. Đó đúng câu
 * Đại ca chỉ: «đầu mục Social, Preview, Image size, Background nhỏ/mờ hơn nhiều lựa chọn bên dưới».
 *
 * THANG NĂM BẬC CHỐT LẠI (§1.2 + §Q12 đã ghi) — cỡ, độ đậm VÀ màu cùng đi xuống một chiều:
 *
 *   1 tiêu đề hộp          `text-heading`  18 / 600  `text-ink`        (chỉ nấc `xl`/`wide`)
 *   1b mục đích (subtitle) `text-caption`  12 / 400  `text-ink-soft`
 *   2 tiêu đề nhóm/bước    `text-title`    15 / 600  `text-ink`        ← `DialogHeading`
 *   3 tên lựa chọn         `text-body-md`  13 / 500  `text-ink`        ← `PresetCard`
 *   3b nhãn control/trường `text-label-lc` 11 / 500  `text-ink-soft`   ← `Field`, nhãn ô số
 *   4 giá trị              `text-mono`     12 / 500  `text-ink`        ← `StatRow`, dòng số đo
 *   5 số đo phụ / mô tả    `text-mono-sm`  11 / 500  `text-ink-mute`   ← `caption` của ô mẫu
 *                          `text-caption`  12 / 400  `text-ink-soft`   ← câu chỉ đường
 *
 * KHÔNG PHÓNG TO TẤT CẢ: chỉ MỘT token mới ra đời (`text-heading`, 18px, dùng ở đúng `<h2>` của
 * vỏ khi hộp ở nấc `xl`/`wide`); ba bậc dưới chỉ ĐỔI VAI trong bốn hộp này — nhóm 10 → 15, tên
 * lựa chọn 400 → 500, số đo phụ ink-soft → ink-mute. Không cỡ chữ nào của phần còn lại của app
 * bị đụng tới; §1.2 vẫn nói «tiêu đề nhóm của inspector/hub = `text-body-md`».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * KHOẢNG CÁCH — MỘT NHỊP DUY NHẤT, VÀ NÓ LÀ THỨ TÁCH NHÓM CHỨ KHÔNG PHẢI ĐƯỜNG KẺ
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *   16px (`gap-4`)  giữa hai NHÓM trong một cột, và giữa các cột.
 *    8px (`gap-2`)  giữa tiêu đề nhóm và thân nhóm, và giữa các hàng TRONG một nhóm.
 *   20px (`pl-5`)   lề sau vạch `border-l` của một cột có `divider`.
 * Hai bậc, hết. Một cột chỉ có hai khe thì «cái gì thuộc cái gì» đọc được mà không cần một hộp
 * viền nào — đúng luật §4 (mặt nổi bằng bậc tone, không bằng viền).
 *
 * NGƯỠNG CỘT CỦA CẢ HỌ: `@min-[560px]` = hai cột · `@min-[820px]` = bố cục đầy đủ. Dùng
 * `@container` chứ KHÔNG `md:` — app phóng UI bằng CSS `zoom` và media query đo viewport thật,
 * nên ở zoom 1.5 trên cửa sổ 1024 nó vẫn tưởng đang rộng 1024 trong khi hộp chỉ còn ~660px logic.
 * Hai ngưỡng này là của cả bốn hộp: một hộp tự chọn ngưỡng riêng là một hộp gãy ở một cỡ khác.
 */
import React from 'react';
import { InfoDot } from './InfoDot';
import { cn } from './cn';

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   BẬC 2 — TIÊU ĐỀ MỘT NHÓM NỘI DUNG, CÓ SỐ THỨ TỰ HOẶC KHÔNG
   ══════════════════════════════════════════════════════════════════════════════════════════════
   `text-title text-ink` (15/600), KHÔNG phải `SectionLabel` 10px mờ. Đây là thay đổi lớn nhất của
   lượt này và cũng là thứ Đại ca chỉ đích danh. Vì sao `text-title` chứ không một bậc mới nữa:
   giữa 20 (tiêu đề hộp) và 13 (tên lựa chọn) thang đã có sẵn đúng một bậc, và nó vốn mang tên
   «section headers» trong bảng token — vai này là vai gốc của nó, chỉ là bốn hộp chưa dùng.

   SỐ THỨ TỰ (`step`) chỉ dành cho hộp có ≥ 3 nhóm việc NGƯỜI DÙNG ĐI QUA THEO THỨ TỰ («1 Chọn khổ
   · 2 Chọn bố cục · 3 Xem trước»). Hộp mà các nhóm là những câu hỏi ĐỘC LẬP (Tài liệu mới: xem
   trước · kích thước · nền — sửa cái nào trước cũng được) thì KHÔNG đánh số: một con số hứa một
   thứ tự không có thật là một lời nói dối nhỏ.

   Ô số là `size-5` `bg-brand-tint` + mực `text-brand` — cùng cặp màu `LOP_MAU_CHON` đã dùng cho ô
   đang chọn, nên hộp không mọc thêm một sắc độ brand thứ hai. `aria-hidden`: thứ tự đã nằm trong
   thứ tự DOM, trình đọc màn hình không cần nghe «một» trước mỗi nhãn.
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
export interface DialogHeadingProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Số thứ tự của bước — chỉ khi hộp thật sự có một thứ tự. Bỏ trống = tiêu đề nhóm thường. */
  step?: number;
  /** Nút/giá trị đẩy sang mép phải («Lưu khổ này», một Chip đếm). */
  actions?: React.ReactNode;
  /** Câu giải thích cất sau chấm «?». Người gọi đã dịch. */
  info?: string;
  /** Nhãn a11y của chấm «?». Mặc định lấy chính chữ khi `children` là chuỗi. */
  infoLabel?: string;
}

export const DialogHeading = React.forwardRef<HTMLDivElement, DialogHeadingProps>(
  function DialogHeading({ step, actions, info, infoLabel, className, children, ...rest }, ref) {
    const nhanChoDot = infoLabel ?? (typeof children === 'string' ? children : info);
    return (
      <div
        ref={ref}
        data-hop-nhom=""
        {...rest}
        className={cn('flex min-w-0 items-center gap-2 text-title text-ink', className)}
      >
        {step !== undefined ? (
          <span
            aria-hidden="true"
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-control bg-brand-tint text-label-xs tabular-nums text-brand"
          >
            {step}
          </span>
        ) : null}
        {/* `title` chỉ khi là chuỗi: một tiêu đề bị `truncate` mà không đọc lại được là giấu chữ. */}
        <span className="min-w-0 truncate" title={typeof children === 'string' ? children : undefined}>
          {children}
        </span>
        {info !== undefined && nhanChoDot !== undefined ? (
          <InfoDot label={nhanChoDot} align="start">
            {info}
          </InfoDot>
        ) : null}
        {actions !== undefined ? (
          <span className="ml-auto flex shrink-0 items-center gap-2">{actions}</span>
        ) : null}
      </div>
    );
  },
);

/**
 * TÊN CŨ, GIỮ NGUYÊN HỢP ĐỒNG — `ExportDialog` đang gọi `<DialogStep step={1}>`; đổi tên một
 * primitive mà mũi khác đang dùng là clobber. Nó nay là `DialogHeading` có `step` bắt buộc, nên
 * hộp Xuất ảnh lên bậc chữ mới mà không phải sửa một dòng nào.
 */
export interface DialogStepProps extends Omit<DialogHeadingProps, 'step'> {
  step: number;
}

export function DialogStep(props: DialogStepProps): React.ReactElement {
  return <DialogHeading {...props} />;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   KHUNG CỘT — MỘT NHỊP CHO CẢ BỐN HỘP
   ══════════════════════════════════════════════════════════════════════════════════════════════
   `DialogColumns` sở hữu `@container`, khe 16px và HAI ngưỡng của cả họ; `wide` là lớp
   `grid-cols-[…]` của riêng từng hộp ở ngưỡng rộng nhất — tỉ lệ cột là việc của từng hộp
   («từng popup vẫn có bố cục thích hợp với công việc của nó»), nhịp thì không.

   Lớp phải VIẾT THẲNG ở nơi gọi, không ghép chuỗi: Tailwind chỉ sinh CSS cho class nó ĐỌC ĐƯỢC
   trong mã nguồn, một `@min-[820px]:${bien}` là một class không bao giờ tồn tại.

   `items-start` cố ý: cột ngắn KHÔNG bị kéo dài bằng cột dài nhất. Một cột bị kéo dài là chỗ sinh
   ra đúng cái «vùng trống lớn» mà Đại ca khoanh — muốn cột nào cao bằng hàng thì cột ấy khai
   `self-stretch`.
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
export interface DialogColumnsProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Lớp `grid-cols-[…]` áp ở ngưỡng rộng, viết thẳng tại nơi gọi. */
  wide: string;
  /** Lớp `grid-cols-*` áp ở `@min-[560px]`. Mặc định hai cột bằng nhau. */
  mid?: string;
}

/* `containerClassName` (ở đây) và `dividerAt` (ở `DialogColumn` ngay dưới) mở ra ngày 06/09 cho
   hộp Render Video, rồi XOÁ cùng ngày trong lượt dọn rác: hộp ấy cuối cùng vẫn gõ lưới tay
   (`BulkRenderModal.tsx`, khối «LƯỚI BA CỘT») vì nó có ngưỡng ba-cột riêng 1100px và hai cột số
   px cố định, nên KHÔNG lời gọi nào từng truyền hai prop này — nhánh mặc định luôn chạy. Số đo
   biện hộ cho chúng («đặt `@container` thẳng lên lưới ⇒ ba cột ra 0/843/373 px») không mất: nó
   nằm ở chính `BulkRenderModal.tsx` chỗ lớp bọc `@container`. Mũi nào đưa hộp Render Video vào
   hệ thì mở lại hai cửa này — đừng nướng ngưỡng 1100 vào đây. */
export function DialogColumns({
  wide, mid = '@min-[560px]:grid-cols-2', className, children, ...rest
}: DialogColumnsProps): React.ReactElement {
  return (
    <div className="@container">
      <div {...rest} className={cn('grid items-start gap-4', mid, wide, className)}>
        {children}
      </div>
    </div>
  );
}

export interface DialogColumnProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Vạch `border-l` + lề 20px — CHỈ mọc ở ngưỡng cột thật sự đứng cạnh nhau. */
  divider?: boolean;
  /** Cột tự cuộn trong chính nó (thư viện ô mẫu). Đi kèm một trần chiều cao ở nơi gọi. */
  scroll?: boolean;
  /** Cột cao bằng hàng (dùng cho cột có vạch, để vạch chạy hết chiều cao). */
  stretch?: boolean;
  /**
   * CỘT CHIẾM CẢ HÀNG Ở NGƯỠNG HAI CỘT (560–819px) — bắt buộc cho hộp có BA cột.
   *
   * ================================================================================================
   * LỖI NÀY LÀ GÌ, VÀ VÌ SAO NÓ CHỈ HIỆN KHI PHÓNG GIAO DIỆN (Boss báo 07/09)
   * ================================================================================================
   * `DialogColumns` khai hai ngưỡng: `@min-[820px]` (lưới riêng của từng hộp, thường BA cột) và
   * `@min-[560px]` (mặc định HAI cột). Hộp «Tài liệu mới» và «Ghép ảnh» đều đưa xuống BA cột con.
   * Ở ngưỡng giữa, ba đứa con vào một lưới hai cột: đứa thứ ba tự rơi xuống HÀNG HAI, Ô MỘT.
   *
   * Hàng một cao bằng cột cao nhất (thư viện khổ 416px / bảng bố cục), nên dưới cột đầu — vốn chỉ
   * cao chừng 90px — hở ra một khoảng trống hơn 300px, rồi phần còn lại của hộp bắt đầu bên dưới
   * nó. Đúng hai tấm ảnh Boss gửi.
   *
   * CHỈ HIỆN KHI PHÓNG vì `@container` đo bằng px CSS: Shift+Cộng đặt `zoom` lên `:root`, cùng một
   * cửa sổ vật lý cho ra một container HẸP hơn, và ở nấc phóng đủ lớn nó tụt qua 820px. Ở zoom 1
   * trên màn rộng thì hộp luôn ở nhánh ba cột, nên bọ nằm im từ 05/09 tới nay.
   *
   * `col-span-2` ở 560 rồi `col-span-1` ở 820 — hai lớp `min-width`, KHÔNG dùng `@max-[…]`: cả
   * hệ này viết theo một chiều (nhỏ → lớn), và trộn hai chiều là chỗ để một ngưỡng đè ngược lên
   * ngưỡng kia mà không ai đọc ra thứ tự.
   */
  spanMid?: boolean;
}

/* `forwardRef` vì cột CUỘN cần một ref: hộp «Tài liệu mới» đo `getBoundingClientRect()` của
   chính cột để cuộn thư viện tới đầu một nhóm. */
export const DialogColumn = React.forwardRef<HTMLDivElement, DialogColumnProps>(function DialogColumn(
  { divider = false, scroll = false, stretch = false, spanMid = false, className, children, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      {...rest}
      className={cn(
        'flex min-w-0 flex-col gap-4',
        divider && '@min-[820px]:border-l @min-[820px]:border-hairline @min-[820px]:pl-5',
        scroll && 'min-h-0 overflow-y-auto',
        stretch && 'self-stretch',
        spanMid && '@min-[560px]:col-span-2 @min-[820px]:col-span-1',
        className,
      )}
    >
      {children}
    </div>
  );
});

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   KHUNG XEM TRƯỚC — «SẼ RA TẤM GÌ», ĐỦ LỚN ĐỂ TRẢ LỜI ĐƯỢC
   ══════════════════════════════════════════════════════════════════════════════════════════════
   Đại ca, cả hai hộp: «preview trang nhỏ so với diện tích cột», «preview nhỏ, khoảng trống
   nhiều», «preview phải xem được bố cục thật». Bản 2.6: khung 72px (Tài liệu mới) và 128px (Ghép
   ảnh) đứng lọt thỏm trong một cột 240px. Nay khung đứng trong một SÂN có nền `sunken` — sân là
   thứ nói «đây là chỗ xem trước», và nó cho phép khung tô đúng màu tài liệu (kể cả trắng) mà
   không lẫn vào nền hộp.

   `md` sân 160px (cạnh dài tối đa 136) · `lg` sân 192px (cạnh dài 168). Cạnh dài tính bằng px chứ
   không bằng phần trăm: một khung theo tỉ lệ mà chỉ khai một chiều thì chiều kia do `aspect-ratio`
   quyết, và khai cả hai bằng phần trăm là hai luật đá nhau khi khổ dẹt.

   MÀU TÔ LÀ MÀU CỦA TÀI LIỆU, không phải màu giao diện: `frameStyle` viết thẳng `#fff` kể cả ở
   chế độ tối, vì `bg-surface` ở dark là xám than — nói dối về tấm canvas sắp tạo.

   DÒNG SỐ dưới khung là bậc 4 + bậc 5 trên MỘT hàng: số đo `text-mono text-ink`, phần hệ quả
   (tỉ lệ · hướng) `text-caption text-ink-mute`. Một dòng chứ không hai — cột này là cột quyết
   định chiều cao hộp.
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
export interface DialogPreviewProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Tỉ lệ THẬT của thứ sẽ tạo. Không phải số đo hiển thị. */
  w: number;
  h: number;
  size?: 'md' | 'lg';
  /** Bậc 4 — số đo, mono. */
  value?: React.ReactNode;
  /** Bậc 5 — tỉ lệ, hướng, ghi chú. Nối sau `value` bằng « · ». */
  detail?: React.ReactNode;
  /** Style tô cho chính khung (nền tài liệu). */
  frameStyle?: React.CSSProperties;
  /** Vẽ TRONG khung (mini-map bố cục). */
  children?: React.ReactNode;
}

const SAN: Record<'md' | 'lg', { san: string; canh: number }> = {
  md: { san: 'h-40', canh: 136 },
  lg: { san: 'h-48', canh: 168 },
};

export function DialogPreview({
  w, h, size = 'md', value, detail, frameStyle, className, children, ...rest
}: DialogPreviewProps): React.ReactElement {
  const { san, canh } = SAN[size];
  const ratio = w > 0 && h > 0 ? w / h : 1;
  const style: React.CSSProperties = {
    aspectRatio: `${Math.max(1, w)} / ${Math.max(1, h)}`,
    ...(ratio >= 1 ? { width: canh } : { height: canh }),
    ...frameStyle,
  };
  return (
    <div {...rest} className={cn('flex flex-col gap-2', className)}>
      <div
        data-hop-xemtruoc=""
        className={cn('flex items-center justify-center rounded-control bg-sunken p-3', san)}
        aria-hidden="true"
      >
        <div
          className="flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-nub border border-hairline shadow-flat"
          style={style}
        >
          {children}
        </div>
      </div>
      {value !== undefined ? (
        <p className="truncate text-center text-mono text-ink">
          {value}
          {detail !== undefined ? (
            <span className="text-caption text-ink-mute">{'  ·  '}{detail}</span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
