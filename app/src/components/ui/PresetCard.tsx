/**
 * Ô CHỌN MẪU — «chọn MỘT trong N» bày thành lưới quét mắt được: khổ giấy, bố cục ghép, phạm vi
 * lô xuất, khuôn xuất, mẫu album.
 *
 *   <PresetGrid cols={3}>
 *     <PresetCard size="stack" glyph={<RatioGlyph w={1080} h={1350} />}
 *                 label={t('Feed portrait')} caption="1080×1350"
 *                 selected={id === 'feed'} onClick={() => chon('feed')} />
 *   </PresetGrid>
 *   <PresetCard size="photo" radio glyph={<ImageIcon />} label={t('Current photo')} value={1}
 *               selected onClick={…}><img … /></PresetCard>   ← ô phạm vi của hộp Xuất
 *   <PresetTile label={t('Grid 2×2')} selected onClick={…}><LayoutThumb … /></PresetTile>
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ (05/09, FEEDBACK vòng 2 mục 2 — «họ hộp thoại vẫn đặc, vụn, khó cho người không rành»)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Đo trước khi sửa: BA cách vẽ «một lựa chọn trong lưới» ở ba hộp — `SizePresetChip` (thẻ dọc 72px,
 * hình chữ nhật 24px + nhãn + số đo, viền trong suốt/nền chìm), ô bố cục vuông của Collage (nền
 * chìm, viền brand khi chọn), thẻ `role="radio"` của hộp Xuất (viền hairline, nền surface, viền
 * brand-line + tint khi chọn). Ba khuôn, ba trạng thái «đang chọn», ba cách đặt icon. Ảnh Đại ca
 * khoanh: thẻ khổ «cao 130 px với icon rỗng — oversized cards, empty space».
 *
 * Một primitive, ba dáng, MỘT trạng thái chọn:
 *
 *   `md`     40px, một dòng: [glyph 16] nhãn ……… [giá trị] [✓]   — thẻ phạm vi, chip khuôn
 *   `sm`     32px, một dòng, tự co theo chữ (`w-auto` ở người gọi) — hàng chip «Một file mỗi ảnh»
 *   `stack`  48px, HAI dòng: [hình tỉ lệ 32] nhãn / số đo mono    — khổ giấy trong cột hẹp
 *   `card`  104px, DỌC: hình tỉ lệ 44px / nhãn / số đo, canh giữa — thư viện khổ trong lưới rộng
 *   `rail`   56px, HAI dòng: [icon 20] nhãn / mô tả văn xuôi      — rãnh phân loại (cột trái)
 *   `photo`  82px, DỌC: sân ảnh 40 (ảnh · badge số · đĩa ✓) / nhãn — ô phạm vi lô của hộp Xuất
 *   `PresetTile` 56px vuông chỉ có hình · `labelBelow` = 100px có tên TRONG ô — bố cục ghép
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * CÂN LẠI 06/09 VÒNG 6 — «VỎ NHỎ, NỘI DUNG TO»
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca, xem bản 2.7 đang chạy, ra HAI lệnh ngược chiều nhau trong cùng một câu: tiêu đề hộp và
 * nút chính «TO quá, thu nhỏ lại», còn rãnh phân loại · ô mẫu khổ · danh sách khổ thì «design TO
 * RÕ giống demo mẫu». Đó là đúng một câu của feedback vòng 5 nói lại lần nữa: «dùng diện tích cho
 * nội dung có ích — preview/thumbnail đủ nhận diện; tránh control lớn nhưng preview nhỏ».
 *
 * Vòng 5 sửa THANG CHỮ ĐẢO BẬC (đúng bệnh) nhưng dồn hết vốn vào VỎ — một token tiêu đề 20px mới
 * — và để hình nhận diện ở 26px/14px, tức phần thẻ mà mắt dùng để CHỌN vẫn nhỏ y như cũ. Vòng 6
 * đảo tỉ trọng ấy: `text-heading` 20 → 18 (index.css), hình tỉ lệ 26 → 40 trong thẻ và 14 → 28
 * trong hàng, icon rãnh 16 → 20 kèm một dòng mô tả. Không bậc chữ nào bị lật ngược: bậc 2
 * (`DialogHeading` 15/600) vẫn nổi hơn bậc 3 (nhãn ô mẫu 13/500) như vòng 5 đã chốt.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * DÁNG `card` VÀ THANG CHỮ MỚI (06/09 vòng 5)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca, về hộp «Tài liệu mới» bản 2.6: «preset là các hàng RỘNG với biểu tượng NHỎ… chọn
 * grid/card tận dụng diện tích chứ không chỉ đổi bo góc». Đúng: `stack` là một HÀNG — hình 16px
 * đứng trước nhãn, và khi hàng ấy rộng 160px thì 16px hình cạnh 120px chữ đọc ra là «một dòng
 * danh sách có chấm đầu dòng», không phải «một khổ giấy». `card` xoay trục: hình lên trên, to
 * 26px, chữ canh giữa dưới nó — một tấm thẻ mà mắt nhận ra TỈ LỆ trước khi đọc TÊN, đúng việc
 * người dùng đang làm ở đó. `stack` KHÔNG bị gỡ: nó vẫn đúng cho một cột hẹp 240px («Ghép ảnh
 * mới» bày sáu khổ theo chiều dọc), nơi một lưới thẻ chỉ được một cột.
 *
 * BA BẬC CHỮ TRONG Ô, đồng bộ với `DialogParts` (§Q12): nhãn = bậc 3 `text-body-md text-ink`
 * (13/500 — trước là `text-body` 13/400, quá gần với văn xuôi); số đo = bậc 5 `text-mono-sm
 * text-ink-mute` (trước `text-ink-soft` — cùng mực với tiêu đề nhóm cũ, nên số đo và đầu mục
 * cạnh tranh nhau đúng như Đại ca chỉ ở hộp Ghép ảnh). Chỉ đổi VAI, không thêm token nào.
 *
 * TRẠNG THÁI CHỌN LÀ HAI TÍN HIỆU, KHÔNG PHẢI MỘT: viền `brand-line` + nền `brand-tint` (cùng cặp
 * với thẻ «Fast copy / Exact frame» của hộp Xuất video — mẫu thị giác Đại ca chọn) VÀ một dấu ✓
 * `text-brand` ở mép phải. Màu một mình không bao giờ là tín hiệu (§MAU); dấu ✓ là thứ mắt bắt
 * được trước khi đọc chữ, nên «cái đang chọn thấy ngay» kể cả trong lưới 13 ô. Lúc nghỉ: viền
 * `hairline` + nền `surface` — không phải nền chìm: một lưới 13 ô nền chìm trên thân `canvas` là
 * 13 cái hố, còn 13 ô `surface` là 13 tấm thẻ nhẹ, đúng nghĩa «ô mẫu».
 *
 * HÌNH TỈ LỆ (`RatioGlyph`) — vòng 5 rút về 16px với lý do «14px trả lời y hệt 24px». Vòng 6 BÁC
 * lý do ấy bằng chính ảnh mẫu Đại ca gửi: ở đó hình chiếm ~40% chiều cao thẻ, không phải một chấm
 * cạnh chữ, và Đại ca đọc bản 2.7 ra đúng thế («hình tỉ lệ hiện quá nhỏ so với thẻ»). Câu «trả
 * lời y hệt» chỉ đúng khi câu hỏi là «đứng hay ngang»; trong một LƯỚI 13 ô thì câu hỏi thật là
 * «ô nào giống thứ tôi cần» — đó là một phép SO SÁNH giữa các hình, và so sánh cần diện tích.
 * Ba sân của `RatioGlyph` ở khối riêng cuối file.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * DÁNG `photo` — «LÔ NÀY LÀ NHỮNG TẤM NÀO» TRẢ LỜI BẰNG MỘT TẤM ẢNH (08/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * LỆNH 06/09 VÒNG 5, nguyên văn: «phần chọn ảnh vẫn CHỦ YẾU LÀ NÚT CHỮ/SỐ… cần nhận diện trực
 * quan tốt hơn theo demo: thumbnail đại diện từ ảnh THẬT khi có, số lượng và trạng thái chọn rõ.
 * Trạng thái không có ảnh phải TRUNG THỰC.» Bản 2.6 là ba `md` — một HÀNG 40px «nhãn ……… số»; đo
 * trên Chrome thật (bản ANH, cột thẻ trái 424px) mỗi ô còn 128px, sau lề 24 + số + khe thì nhãn
 * còn ~70px ⇒ «Current photo» in ra «Current ph…». Vừa không có ảnh, vừa cụt cả chữ.
 *
 * VÌ SAO KHÔNG DÙNG THẲNG `card` HAY `PresetTile labelBelow` — cả hai đều KHÔNG đặt được một tấm
 * ảnh vào, và đắt hơn 18–22px MỖI Ô (số của vòng 6, đã cập nhật):
 *   `card` 104px  bày glyph 44px + nhãn + số đo — sân 44px không phải chỗ đặt ảnh, và thêm một
 *                 dòng số nữa là tràn khỏi `h-26`.
 *   `PresetTile labelBelow` 100px  có ô chữ đúng HAI dòng (đúng cho 19 bố cục ghép tên dài ngắn
 *                 khác nhau) — ở đây cả ba nhãn đều một dòng, nên 32px ô chữ là 16px trống × 3 ô.
 *
 * ĐÂY LÀ MỘT DÁNG CỦA HỆ, KHÔNG PHẢI MỘT Ô DỰNG TẠI CHỖ. Từ 05/09 tới 08/09 khối này sống trong
 * `ExportDialog.tsx` và phải MƯỢN hai hằng `LOP_MAU_CHON`/`LOP_MAU_NGHI` xuất ra ngoài `ui/` —
 * đúng cái cửa mà một ô mẫu thứ hai sẽ chui qua. Khối được bê vào đây nguyên vẹn từng class (bản
 * cài phải cao ĐÚNG 82px mỗi ô như trước; số đo đổi là lượt bê sai, không phải hệ sai), rồi ĐÓNG
 * cửa ấy: hai hằng rời barrel `ui/index.ts`, và luật T12 của `check:tokens` cấm mọi file ngoài
 * `components/ui/` chạm tới chúng. Thiếu dáng thì THÊM DÁNG, đừng chép trạng thái ra ngoài.
 *
 * BA TRẠNG THÁI, KHÔNG TRẠNG THÁI NÀO ĐƯỢC VẼ GIẢ (luật «không nút giả» của 2.6, giữ từng chữ):
 *   có ảnh + có thumb  →  chính tấm ảnh (`children`), `object-cover`, phủ kín sân.
 *   có ảnh, chưa thumb →  sân chìm + `glyph` mờ. KHÔNG khung giả, không ô caro giả vờ là ảnh.
 *   0 ảnh              →  ô TẮT (`disabled`), `title` của người gọi nói vì sao.
 *
 * KHÔNG `t()` bên trong (hợp đồng chung của mọi primitive): `label`/`caption`/`title`/`removeLabel`
 * đến đã dịch. `caption` mono vì nó luôn là số đo.
 *
 * NÚT XOÁ (`onRemove`) là ANH EM của thẻ chứ không phải con: HTML cấm `<button>` lồng `<button>`
 * (React in console đỏ, cú bấm × sẽ nổi bọt thành cú chọn — bài R-03 của `SettingRow`). Có
 * `onRemove` thì thẻ được bọc trong một `<span class="relative">` và dấu × neo góc trên-phải.
 */
import React from 'react';
import { Check } from 'lucide-react';
import { cn } from './cn';

/** Viền + nền + mực của ô ĐANG CHỌN — một cặp cho cả họ (thẻ, chip, ô vuông). */
export const LOP_MAU_CHON = 'border-brand-line bg-brand-tint text-ink';
/** …và của ô ĐANG NGHỈ. Hover nâng nền lên `sunken` — cùng phản hồi với nút secondary. */
export const LOP_MAU_NGHI = 'border-hairline bg-surface text-ink-soft hover:bg-sunken hover:text-ink';

export type PresetCardSize = 'sm' | 'md' | 'stack' | 'card' | 'rail' | 'photo';

/* `value` của <button> (chuỗi form) bị Omit: ở đây `value` là CON SỐ hiển thị ở mép phải. */
export interface PresetCardProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'title' | 'value'> {
  /** Nhãn đã dịch. Một dòng, cắt ba chấm khi hẹp (tooltip = chính nhãn). */
  label: string;
  /** Số đo / dòng phụ, mono. `stack`: dòng hai · `sm`/`md`: sau nhãn, mờ. */
  caption?: string;
  /**
   * DÒNG MÔ TẢ VĂN XUÔI dưới nhãn — CHỈ dáng `rail` («Feed · story · banner» dưới «Mạng xã hội»).
   * Khác `caption` ở VAI chứ không ở chỗ đứng: `caption` là SỐ ĐO nên mang token mono (§Q1), còn
   * đây là một câu nên mang `text-caption`. Vòng 5 đã bỏ dòng này của ảnh mẫu vì lúc ấy mục rãnh
   * là `md` một dòng và chỗ duy nhất còn trống là `caption` mono — mượn token sai vai. Vòng 6 mở
   * đúng vai của nó thay vì mượn.
   */
  note?: string;
  /** Icon 16px hoặc `<RatioGlyph>`, đứng trước nhãn. Ẩn với trình đọc màn hình. */
  glyph?: React.ReactNode;
  /** Con số ở mép phải (đếm ảnh của một phạm vi) — `text-title tabular-nums`. */
  value?: React.ReactNode;
  selected: boolean;
  size?: PresetCardSize;
  /** `role="radio"` + `aria-checked` (một trong N trong `radiogroup`) thay cho `aria-pressed`. */
  radio?: boolean;
  /** Tooltip. Mặc định = `label` khi nhãn có thể bị cắt; truyền chuỗi rỗng để tắt. */
  title?: string;
  /**
   * Dấu ✓ khi chọn (mặc định có). TẮT chỉ ở ô đã có `value` làm mỏ neo mà đứng trong cột hẹp
   * (ba thẻ phạm vi 128px của hộp Xuất: nhãn «Ảnh đang mở» 81px + số + ✓ không đủ chỗ) — viền +
   * nền tint vẫn là cặp tín hiệu chung, con số đậm `text-ink` là tín hiệu thứ hai ở đó.
   */
  tick?: boolean;
  /** Có thì mọc dấu × góc trên-phải (khổ tự lưu, khuôn tên đã lưu). `removeLabel` bắt buộc đi kèm. */
  onRemove?: () => void;
  removeLabel?: string;
  /**
   * RUỘT SÂN ẢNH — CHỈ dáng `photo`. Có ảnh thật thì truyền đúng một
   * `<img className="absolute inset-0 size-full object-cover">`; chưa có thì `null` và sân chìm
   * + `glyph` mờ tự lộ ra («không vẽ ô giả», luật của hộp Xuất 2.6).
   *
   * CỜ «ẢNH VỠ» (`onError`) LÀ VIỆC CỦA NGƯỜI GỌI, không phải của primitive: chỉ người gọi biết
   * objectURL của mình vừa bị thu hồi hay chưa. Phải rút `children` ra khỏi `...rest` TƯỜNG MINH
   * — để nguyên thì nó rơi vào `...rest` rồi bị chính JSX children của `<button>` đè, tức ảnh
   * biến mất mà `tsc` vẫn xanh và không một cảnh báo nào (bẫy này đã đo, xem UX-16c).
   */
  children?: React.ReactNode;
}

/* `stack` lề ngang 8px (không 10) và `relative`: trong lưới 3 cột của hộp `lg` mỗi ô chỉ rộng
   ~133px — nhãn còn 93px sau glyph + lề; hai pixel mỗi bên là phần chênh giữa «Bìa Facebook»
   đọc được và «Bìa Faceb…». Dấu ✓ của `stack` neo GÓC DƯỚI-PHẢI (cạnh dòng số đo, vốn ngắn)
   thay vì đứng trong hàng flex, để không ăn 22px của dòng nhãn. */
const CO: Record<PresetCardSize, string> = {
  sm: 'h-control-md gap-2 px-2.5',
  md: 'h-control-lg gap-2 px-3',
  stack: 'relative min-h-12 gap-2 px-2 py-1.5',
  /* `card` — xem khối «THẺ DỌC» ở đầu file. `flex-col` + `justify-center` để hình và chữ nằm
     giữa ô khi lưới kéo các ô cùng một hàng cao bằng nhau. 96 → 104 ở vòng 6: sân hình tỉ lệ lên
     44px, và 44 + khe 6 + nhãn 20 + số đo 16 = 86 cần 104 với lề dọc 8. Thẻ cao thêm 8px KHÔNG
     kéo hộp cao thêm — cột thư viện của hộp Tài liệu mới có trần `max-h-104` và tự cuộn. */
  card: 'relative h-26 flex-col justify-center gap-1.5 px-2 py-2',
  /* `rail` — MỘT MỤC RÃNH PHÂN LOẠI: [icon 20] nhãn / mô tả. Thêm 06/09 v6, xem khối ở đầu file. */
  rail: 'relative min-h-14 gap-2.5 px-3 py-2',
  /* `photo` — Ô PHẠM VI CÓ ẢNH THẬT. Sân ảnh 40 + khe 6 + nhãn 20 + lề dọc 16 =
     82px: RẺ HƠN `card` 104 (+22) và `PresetTile labelBelow` 100 (+18) — con số quyết chỗ này
     vì hộp Xuất phải nằm dưới trần thân 490px ở cửa sổ 1024×700 (§Q13).
     `items-stretch` là BẮT BUỘC, không phải trang trí: lớp nền dùng chung dán `items-center`
     trước `CO[size]`, mà ở `flex-col` thì `items-center` bóp nhãn về giữa và giết `truncate` —
     nhãn «Ảnh đang mở» trong ô 131px sẽ tràn thay vì cắt ba chấm. */
  photo: 'relative min-w-0 flex-col items-stretch gap-1.5 p-2',
};

export const PresetCard = React.forwardRef<HTMLButtonElement, PresetCardProps>(function PresetCard(
  {
    label, caption, note, glyph, value, selected, size = 'md', radio = false, title, tick = true,
    onRemove, removeLabel, children, className, disabled, ...rest
  },
  ref,
) {
  const trangThai = radio ? { role: 'radio', 'aria-checked': selected } : { 'aria-pressed': selected };
  const the = (
    <button
      ref={ref}
      type="button"
      disabled={disabled}
      title={title === undefined ? label : title || undefined}
      {...trangThai}
      {...rest}
      className={cn(
        'flex w-full min-w-0 items-center rounded-control border text-left transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-50',
        CO[size],
        selected ? LOP_MAU_CHON : LOP_MAU_NGHI,
        className,
      )}
    >
      {/* `photo` bỏ qua khối này: ở dáng ấy `glyph` không đứng cạnh chữ mà là BIỂU TƯỢNG DỰ PHÒNG
          nằm chìm trong sân ảnh — xem nhánh `photo` ngay dưới. */}
      {glyph !== undefined && size !== 'photo' ? (
        <span
          className={cn(
            'inline-flex shrink-0 items-center',
            /* Icon lucide theo dáng. `rail` 20px (không 16): ở ảnh mẫu icon của rãnh là thứ mắt
               bắt trước tên, và 16px cạnh một khối chữ hai dòng đọc ra là một chấm đầu dòng. */
            size === 'card' ? '[&>svg]:size-6' : size === 'rail' ? '[&>svg]:size-5' : '[&>svg]:size-4',
            selected && 'text-brand',
          )}
          aria-hidden="true"
        >
          {glyph}
        </span>
      ) : null}
      {size === 'photo' ? (
        <>
          {/* SÂN ẢNH — nền chìm là thứ nói «đây là chỗ của một tấm ảnh» kể cả khi chưa có tấm nào
              (cùng lý lẽ với sân `bg-sunken` của `DialogPreview`).
              SÂN 40px, không 48: 40 + khe 6 + nhãn 20 + lề 16 = 82px, con số vừa đúng để hộp Xuất
              còn dưới trần thân 490px ở cửa sổ 1024×700. Ở bề ngang 131px một tấm ảnh cao 40px
              vẫn nhận ra được là ảnh gì. */}
          <span className="relative flex h-10 items-center justify-center overflow-hidden rounded-nub bg-sunken">
            {glyph !== undefined ? (
              <span className="text-ink-mute [&>svg]:size-4" aria-hidden="true">{glyph}</span>
            ) : null}
            {children}
            {/* SỐ ĐẾM ĐÈ GÓC — đè lên ảnh chứ không ăn một dòng riêng: dòng riêng là +16px × ba ô,
                và ở đây con số THUỘC VỀ tấm ảnh («bao nhiêu tấm như thế này»). Nền mờ đục để đọc
                được trên cả ảnh sáng lẫn ảnh tối. */}
            {value !== undefined ? (
              <span className="absolute right-1 bottom-1 rounded-nub bg-canvas/85 px-1 text-mono tabular-nums text-ink">
                {value}
              </span>
            ) : null}
            {/* ✓ TRÊN ĐĨA BRAND, góc trên-trái: dấu ✓ mực brand trần biến mất trên một tấm ảnh
                xanh. Đây là tín hiệu thứ HAI bên cạnh viền + nền tint (§MAU: màu một mình
                không bao giờ đủ). */}
            {selected && tick ? (
              <span className="absolute top-1 left-1 flex size-4 items-center justify-center rounded-full bg-brand text-on-brand">
                <Check className="size-3" aria-hidden="true" />
              </span>
            ) : null}
          </span>
          <span className="truncate text-body-md text-ink">{label}</span>
        </>
      ) : size === 'card' ? (
        /* Chữ CANH GIỮA dưới hình — cả ô là một đơn vị thị giác, không phải một hàng có icon. */
        <span className="flex w-full min-w-0 flex-col items-center">
          <span className="w-full truncate text-center text-body-md text-ink">{label}</span>
          {caption !== undefined ? (
            <span className="w-full truncate text-center text-mono-sm text-ink-mute">{caption}</span>
          ) : null}
        </span>
      ) : size === 'stack' ? (
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-body-md text-ink">{label}</span>
          {caption !== undefined ? (
            <span className="truncate text-mono-sm text-ink-mute">{caption}</span>
          ) : null}
        </span>
      ) : size === 'rail' ? (
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-body-md text-ink">{label}</span>
          {/* DÒNG MÔ TẢ CHỈ Ở NGƯỠNG RÃNH ĐỨNG (`@min-[820px]`, ngưỡng của cả họ hộp thoại —
              `DialogParts`). Dưới ngưỡng ấy rãnh nằm NGANG thành bốn ô ~120px: một câu văn xuôi
              trong 120px là một câu bị cắt ba chấm, tức chữ có mà không đọc được. Tên + icon vẫn
              đủ trả lời «nhóm nào», và mô tả quay lại ngay khi rãnh có bề ngang của nó. */}
          {note !== undefined ? (
            <span className="hidden truncate text-caption text-ink-soft @min-[820px]:block">
              {note}
            </span>
          ) : null}
        </span>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate text-body-md text-ink">{label}</span>
          {caption !== undefined ? (
            <span className="shrink-0 text-mono-sm text-ink-mute">{caption}</span>
          ) : null}
        </>
      )}
      {/* `photo` KHÔNG đi qua đuôi này: con số và dấu ✓ của nó nằm ĐÈ TRONG sân ảnh (nhánh trên),
          nên `!== 'photo'` chứ không phải `=== `. Gõ ngược một dấu ở đây là bốn hộp còn lại
          (Tài liệu mới · Ghép ảnh · Album · Xuất album) mất con số ở mép phải cùng lúc. */}
      {value !== undefined && size !== 'photo' ? (
        <span className="shrink-0 text-title tabular-nums text-ink">{value}</span>
      ) : null}
      {/* Dấu ✓ chỉ mọc khi chọn — nó là tín hiệu thứ hai bên cạnh viền/nền (đầu file). Ở `stack`
          nó neo góc dưới-phải (xem `CO`) để dòng nhãn giữ trọn bề ngang. */}
      {selected && tick && size !== 'photo' ? (
        <Check
          className={cn(
            'size-3.5 shrink-0 text-brand',
            size === 'stack' && 'absolute right-2 bottom-2',
            /* `card`: GÓC TRÊN-PHẢI. Dưới đáy là dòng số đo canh giữa, một dấu ✓ ở đó đọc ra là
               một ký tự của chính dòng ấy. */
            size === 'card' && 'absolute top-1.5 right-1.5',
          )}
          aria-hidden="true"
        />
      ) : null}
    </button>
  );
  if (!onRemove) return the;
  return (
    <span className="relative block min-w-0">
      {the}
      <button
        type="button"
        aria-label={removeLabel}
        title={removeLabel}
        onClick={onRemove}
        /* `pr-4` cho thẻ: dấu × ngồi đè lên vùng đó. Ở góc trên-phải, ngoài đường đi của dấu ✓
           (✓ căn giữa theo chiều cao, × neo mép trên) nên hai dấu không chồng lên nhau. */
        className="absolute top-0 right-0 flex size-5 items-center justify-center rounded-control text-caption text-ink-soft hover:text-danger"
      >
        ×
      </button>
    </span>
  );
});

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   HÌNH TỈ LỆ — «đứng, ngang hay vuông?» bằng một hình chữ nhật đúng tỉ lệ. BA SÂN, chốt 06/09 v6.
   ══════════════════════════════════════════════════════════════════════════════════════════════
   Cạnh ngắn kẹp sàn 4px: banner 3:1 hay khổ 10:1 tự gõ vẫn ra một vệt nhìn thấy, không phải một
   sợi tóc. Viền `currentColor` nên nó đổi màu theo thẻ (brand khi chọn) mà không cần prop.

   ┌──────┬─────────┬───────────┬──────────────────────────────────────────────────────────────┐
   │ size │ sân     │ cạnh dài  │ dùng ở                                                       │
   ├──────┼─────────┼───────────┼──────────────────────────────────────────────────────────────┤
   │ sm   │ 16 (4)  │ 14        │ hàng một dòng (`md`/`sm`) — hình đứng cạnh chữ 13px          │
   │ md   │ 32 (8)  │ 28        │ `stack` — danh sách khổ dọc của hộp Ghép ảnh mới             │
   │ lg   │ 44 (11) │ 40        │ `card` — ô mẫu khổ trong lưới của hộp Tài liệu mới           │
   └──────┴─────────┴───────────┴──────────────────────────────────────────────────────────────┘

   VÌ SAO PHÓNG (vòng 6, lệnh Đại ca «mấy chỗ này tôi muốn design TO RÕ giống demo mẫu» — chỉ vào
   ô mẫu khổ và danh sách khổ của Ghép ảnh mới). Đo trên ảnh mẫu: hình tỉ lệ chiếm ~40% CHIỀU CAO
   của thẻ (54px trong thẻ 135px) và ~71% chiều cao của một hàng danh sách (44px trong hàng 62px).
   Đo bản 2.7: 26/96 = 27% trong thẻ, và 14/48 = 29% trong hàng — tức đúng cái Đại ca gọi «hình tỉ
   lệ bên trái tên gần như không thấy». Nay 40/104 = 38% và 28/48 = 58%. Đây là vế «dùng diện tích
   cho nội dung có ích» của feedback vòng 5: control nhỏ lại, preview nhận diện to lên.

   HÀNG DANH SÁCH KHÔNG CAO THÊM MỘT PIXEL: sân 32 vẫn thấp hơn cột chữ của `stack` (nhãn 20 + số
   đo 16 = 36), nên `min-h-12` quyết chiều cao như cũ. Chỗ 28px ấy vốn là khoảng trắng. */
export type RatioGlyphSize = 'sm' | 'md' | 'lg';

const SAN_TI_LE: Record<RatioGlyphSize, { san: string; canh: number }> = {
  sm: { san: 'size-4', canh: 14 },
  md: { san: 'size-8', canh: 28 },
  lg: { san: 'size-11', canh: 40 },
};

export function RatioGlyph({
  w, h, size = 'sm', className,
}: { w: number; h: number; size?: RatioGlyphSize; className?: string }): React.ReactElement {
  const { san, canh: LONG } = SAN_TI_LE[size];
  const ratio = w > 0 && h > 0 ? w / h : 1;
  const rw = ratio >= 1 ? LONG : Math.max(4, Math.round(LONG * ratio));
  const rh = ratio >= 1 ? Math.max(4, Math.round(LONG / ratio)) : LONG;
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center', san, className)}
      aria-hidden="true"
    >
      <span className="rounded-nub border border-current" style={{ width: rw, height: rh }} />
    </span>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   TỈ LỆ RÚT GỌN THÀNH CHỮ — «4:5», «16:9», «1:1» (06/09)
   ══════════════════════════════════════════════════════════════════════════════════════════════
   Anh em CHỮ của `RatioGlyph`: cái kia trả lời «đứng hay ngang» bằng một hình 16px, cái này trả
   lời «đứng bao nhiêu» bằng hai con số. Cả hai hộp tạo mới đều cần nó (xem trước của «Tài liệu
   mới», bảng số của «Ghép ảnh mới»), nên nó ở ĐÂY chứ không chép hai lần.

   Ảnh mẫu 06/09 in «9:16 (Portrait)» dưới khổ 1080×1350 — mà 1080×1350 là 4:5. Một con số bịa
   trong một bản mock; ở đây nó được TÍNH bằng ước chung lớn nhất.

   TRẦN 40: khổ tự gõ 941×1672 rút gọn ra «941:1672» — đúng số học, vô dụng với mắt. Quá trần thì
   nói bằng một số thập phân («1,8:1»). Dấu PHẨY thập phân vì cả app dùng dấu phẩy cho phần lẻ.
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
const TRAN_TI_LE = 40;

export function tiLeRutGon(w: number, h: number): string {
  if (!(w > 0) || !(h > 0)) return '—';
  const ucln = (a: number, b: number): number => (b === 0 ? a : ucln(b, a % b));
  const d = ucln(Math.round(w), Math.round(h)) || 1;
  const a = Math.round(w) / d;
  const b = Math.round(h) / d;
  if (a <= TRAN_TI_LE && b <= TRAN_TI_LE) return `${a}:${b}`;
  const r = w / h;
  const so = (x: number) => (Math.round(x * 10) / 10).toString().replace('.', ',');
  return r >= 1 ? `${so(r)}:1` : `1:${so(1 / r)}`;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   Ô VUÔNG CHỈ CÓ HÌNH — bố cục ghép ảnh, ảnh mẫu. 56px: đủ cho một mini-map 9 ô còn đọc được khe,
   và 9 ô + một nhãn nhóm 56px vừa đúng bề ngang thân hộp `lg` (640) với khe 6px.
   Tên đi vào `aria-label` + `title` vì trong ô không có chữ — người dùng phím Tab và người rê
   chuột đều đọc được «Lưới 2×2 · 4 ô».
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
export interface PresetTileProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'title'> {
  /** Tên đã dịch — thành `aria-label`; `title` mặc định cũng là nó. */
  label: string;
  title?: string;
  selected: boolean;
  radio?: boolean;
  /**
   * IN TÊN NGAY DƯỚI HÌNH, TRONG CÙNG MỘT Ô (06/09 vòng 4, chỉnh lại vòng 5).
   *
   * VÌ SAO CÓ. Mười chín mini-map bố cục nhìn giống nhau đến mức phải rê chuột từng cái mới biết
   * «Ba ô (1+2)» khác «Ba ô (2+1)» ở đâu — `aria-label` + `title` đủ cho trình đọc màn hình và
   * người kiên nhẫn, không đủ cho người quét mắt.
   *
   * VÌ SAO ĐỔI Ở VÒNG 5. Bản vòng 4 để chữ NGOÀI nút, trong một `<span>` bọc, để giữ nguyên luật
   * «ô mẫu vuông 56px». Đại ca đo bằng mắt và bác đúng chỗ: «thumbnail layout đứng tách với nhãn
   * nhiều dòng khiến grid rời rạc, khó quét» — vì tên một dòng («Ba ô ngang») và tên hai dòng
   * («Hai ô cạnh nhau») làm MỖI HÀNG một chiều cao, và viền chỉ bao cái hình nên mắt đọc ra 19
   * hình rời cộng 19 dòng chữ rời chứ không phải 19 lựa chọn.
   *
   * Nay cả ô là MỘT nút: viền bao cả hình lẫn tên, chiều cao CỐ ĐỊNH 100px cho mọi ô (hình trong
   * một sân 48px, tên trong một ô chữ 32px = đúng hai dòng `text-caption` dù tên dài một dòng hay
   * hai) ⇒ mọi hàng cao bằng nhau, lưới thẳng. Tên dài hơn hai dòng vẫn cắt ở dòng hai và `title`
   * đọc lại đủ. Trạng thái chọn vẫn là cặp `LOP_MAU_CHON` + hình đổi màu brand — không thêm tín
   * hiệu thứ ba.
   */
  labelBelow?: boolean;
}

export const PresetTile = React.forwardRef<HTMLButtonElement, PresetTileProps>(function PresetTile(
  { label, title, selected, radio = false, labelBelow = false, className, children, ...rest },
  ref,
) {
  const trangThai = radio ? { role: 'radio', 'aria-checked': selected } : { 'aria-pressed': selected };
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={title ?? label}
      {...trangThai}
      {...rest}
      className={cn(
        'flex shrink-0 rounded-control border transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-50',
        labelBelow
          ? 'h-25 w-full flex-col items-stretch gap-1 p-2'
          : 'size-14 items-center justify-center p-1.5',
        selected ? cn(LOP_MAU_CHON, 'text-brand') : LOP_MAU_NGHI,
        className,
      )}
    >
      {labelBelow ? (
        <>
          {/* Sân hình 48px CỐ ĐỊNH: mọi mini-map cao bằng nhau dù khổ canvas đang dọc hay ngang. */}
          <span className="flex h-12 min-h-0 items-center justify-center">{children}</span>
          {/* Ô CHỮ CAO ĐÚNG HAI DÒNG (`h-8` = 2 × 16px của `text-caption`) — tên một dòng vẫn
              chiếm hai dòng chỗ, nên không hàng nào thấp hơn hàng nào. `aria-hidden` vì nó lặp
              đúng `aria-label` của chính nút này. */}
          <span
            aria-hidden="true"
            className={cn(
              /* Ô chữ cao đúng hai dòng, chữ CĂN GIỮA trong ô: tên một dòng mà dính mép trên thì
                 hàng vẫn thẳng nhưng từng ô lại lệch. `line-clamp` phải ở lớp TRONG vì nó đặt
                 `display: -webkit-box`, không sống chung với `flex` của lớp ngoài. */
              'flex h-8 w-full items-center justify-center text-center text-caption',
              selected ? 'text-ink' : 'text-ink-soft',
            )}
          >
            <span className="line-clamp-2">{label}</span>
          </span>
        </>
      ) : (
        children
      )}
    </button>
  );
});

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   LƯỚI Ô MẪU — khe 8px cố định (lưới 3–4 cột; 6 cột cho ô nhỏ). Số cột là bảng tĩnh vì Tailwind
   chỉ sinh class nó đọc được trong mã nguồn.
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
export type PresetGridCols = 2 | 3 | 4 | 6 | 'auto';

export interface PresetGridProps extends React.HTMLAttributes<HTMLDivElement> {
  cols: PresetGridCols;
}

const COT: Record<PresetGridCols, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  6: 'grid-cols-6',
  /*
   * `auto` — SỐ CỘT CHẠY THEO CHỖ, BỀ NGANG THẺ THÌ KHÔNG (07/09).
   *
   * Boss, sau khi tôi nới hai hộp «Tạo mới» ra 1280: «tôi nói là làm rộng rãi chứ đâu phải làm
   * bè chiều ngang ra như vầy». Đúng, và gốc lỗi không nằm ở con số bề ngang — nó nằm ở đây: một
   * lưới `grid-cols-2` chia đều CHỖ CÓ, nên hộp rộng thêm 380px thì hai cái thẻ mỗi cái phình
   * thêm 190px. Thẻ ô mẫu chứa một glyph 48px và hai dòng chữ ngắn; phình nó ra 370px là đổ thêm
   * 300px khoảng trống vào giữa thẻ. Rộng ra mà xấu đi.
   *
   * `auto-fill` + `minmax(160px, 1fr)` lật ngược quan hệ ấy: thẻ giữ đúng khổ đã cân ở bản 896
   * (~168px), và chỗ rộng thêm biến thành MỘT CỘT NỮA. Hộp rộng ra là bày được nhiều mẫu hơn
   * trong một tầm mắt — đó mới là «rộng rãi».
   */
  auto: 'grid-cols-[repeat(auto-fill,minmax(160px,1fr))]',
};

export const PresetGrid = React.forwardRef<HTMLDivElement, PresetGridProps>(function PresetGrid(
  { cols, className, children, ...rest },
  ref,
) {
  return (
    <div ref={ref} {...rest} className={cn('grid gap-2', COT[cols], className)}>
      {children}
    </div>
  );
});
