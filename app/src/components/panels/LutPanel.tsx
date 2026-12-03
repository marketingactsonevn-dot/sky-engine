/**
 * TAB LUT — kho `.cube` của app, tách khỏi tab Makeup theo lệnh B.7 (31/07).
 *
 * «LUT màu tách ra tab riêng, đặt dưới tab Reshape» — nên nó là một section thật trên Rail
 * (thứ tự E: Color · Portrait · Makeup · Reshape · **LUT** · Background · Crop · Design), không
 * còn là một tab con của Makeup và cũng không còn là nhóm "Profile" nằm lẫn trong tab Color.
 *
 * ==========================================================================================
 * MỘT TRƯỜNG DUY NHẤT: `color.lut_path`
 * ==========================================================================================
 * Cả tab này chỉ ghi vào ĐÚNG một chuỗi — đường dẫn file `.cube` — vì đó là tất cả những gì
 * engine đọc (`ColorParams.lut_path` → `grading.cube_for()` → `grading.apply_cube()`, chạy
 * CUỐI CÙNG trong chuỗi màu). Bảng chọn 42 look, nút «Show all» và hàng chọn file riêng là ba
 * đường đi tới cùng một trường, nên chúng KHÔNG THỂ lệch nhau: bấm một look thì hàng file hiện
 * đúng tên file đó, và ngược lại.
 *
 * ==========================================================================================
 * VÌ SAO 42 LOOK HIỆN SẴN, CẢ KHO NẰM SAU MỘT NÚT
 * ==========================================================================================
 * Kho (`vendor/luts`, hơn ba trăm file — số đổi theo kho) có 122 file là các nấc đẩy/kéo sáng
 * (`+`, `++`, `--`) của cùng vài dòng phim instant. Đổ hết ra là một danh sách không chọn được —
 * người dùng cuộn ba màn hình để so mười hai dòng «Polaroid PX-70» khác nhau đúng một dấu cộng.
 * Nên mặc định hiện bản tuyển (xem `CURATED_LUTS` bên `lib/lutLibrary.ts` để biết tiêu chí),
 * còn toàn kho thì xếp theo 11 nhóm và gập lại — mở ra bằng một cú bấm, không mất gì.
 *
 * ==========================================================================================
 * THANH CƯỜNG ĐỘ — ĐÃ NỐI THẬT (31/07)
 * ==========================================================================================
 * Trước bản này thanh cường độ được vẽ ra nhưng BỊ KHOÁ, kèm một dòng chữ nói thẳng là đang chờ
 * engine. Lý do hồi đó có thật: `grading.apply_cube(bgr, cube, amount)` đã nội suy đúng
 * (`bgr*(1-a) + out*a`), nhưng `color.py` gọi nó KHÔNG kèm `amount` và `ColorParams` chưa có
 * trường nào để chứa con số ấy — mà `params.from_dict()` bỏ mọi khoá lạ, nên ghi bừa một khoá
 * mới sẽ cho ra đúng thứ repo này sợ nhất: thanh kéo được, số nhảy, ảnh không đổi một pixel.
 *
 * Nay `ColorParams.lut_amount` (0..100) đã tồn tại thật ở cả hai bên và `color.py`
 * truyền nó xuống `apply_cube`, nên thanh này ghi vào một trường CÓ NGƯỜI ĐỌC. Bất biến đã đo:
 * ở 100 ảnh TRÙNG BIT với hành vi cũ (0/5.121.600 kênh lệch) — `apply_cube` thoát sớm bằng
 * `return out` khi a ≥ 1.0, không có phép nhân-cộng nào chen vào.
 *
 * Vì sao cần: bộ melanin trong `vendor/luts` được tác giả dựng trên footage log của Blackmagic;
 * áp nguyên độ lên JPEG là ăn mạnh hơn hẳn chủ đích gốc. Đây là núm pha loãng đúng chỗ —
 * và từ 31/07 khuya mặc định của app là 50 (LUT_AMOUNT_DEFAULT, lệnh B.6 của Đại ca).
 *
 * ==========================================================================================
 * THANH CƯỜNG ĐỘ LÀ THƯỚC RĂNG CƯA — VÀ VÌ SAO NÓ TỪNG ĐỌC NGƯỢC
 * ==========================================================================================
 * Lệnh 01/08 của Đại ca: «thanh slider bên tab LUT cần là dạng thanh răng cưa». Nên nó là
 * `RulerStrip` — ĐÚNG con thước của White Balance / Color Grading / Makeup, không phải bản sao.
 *
 * Trước đó thanh này bị đổi sang `Slider` chuẩn để chữa lỗi B.6 ("kéo qua lại giảm cường độ").
 * Đo lại thì lỗi ấy KHÔNG nằm ở chiều kéo: số đã đúng chiều từ đầu — kéo phải là số TĂNG và
 * `/preview` nhận đúng số đó (soi payload: kéo tới 87 thì `color.lut_amount: 87` bay đi). Cái
 * đọc ngược là DẢI TÔ, và nguyên nhân là thước ghim mốc tô = mốc nhấp-đúp (`origin`):
 *
 *   · hồi mặc định còn 100, tô = [value, 100] → dải chỉ mọc khi người dùng GIẢM;
 *   · sang mặc định 50, tô = [50, value] → dải rỗng ở đúng chỗ vừa mở tab, rồi DÀI RA cả khi
 *     tăng lẫn khi giảm. Hai chiều ngược nhau cho ra cùng một chuyển động — mắt hết đường đọc.
 *
 * Trục hai cực (Temp ±100) không dính vì mốc tô 0 cũng chính là mốc mặc định. Trục một chiều
 * 0..100 thì hai mốc đó khác nhau, nên `RulerStrip` nay nhận `fillFrom` rời khỏi `origin`:
 * tô từ 0 (đã ăn bao nhiêu LUT), nhấp đúp vẫn về 50 (mặc định). Kéo phải → dải dài ra, kéo
 * trái → ngắn lại, một nghĩa duy nhất.
 *
 * ==========================================================================================
 * MỘT CỘT CÓ ẢNH MẪU, KHÔNG CÒN HAI CỘT CHỮ (01/08)
 * ==========================================================================================
 * Bảng chọn cũ là lưới hai cột chỉ có TÊN. Nhưng "Fuji Superia 800" và "Fuji Superia X-Tra 800"
 * là hai cái tên không nói được chúng khác nhau ở đâu — người thợ phải bấm thử từng cái rồi
 * nhìn ảnh lớn, tức là 42 lần bấm để chọn một look. Nay mỗi dòng mang một ẢNH MẪU thật: cùng
 * một khuôn mặt, cùng một khung cắt, chỉ khác LUT. So sánh chuyển từ "bấm rồi nhớ" sang "liếc".
 *
 * Ảnh mẫu ĐÃ SINH SẴN ra `app/public/lut-thumbs/` (`app/scripts/gen_lut_thumbs.py`), không áp
 * LUT lúc chạy: kết quả không phụ thuộc ảnh người dùng đang mở, nên 42 lượt tra bảng 3D mỗi
 * lần mở tab là 42 lượt tính lại đúng một hằng số. Đo được: 43 file WebP 96×96 = 56,5 KB tổng.
 *
 * CƯỜNG ĐỘ ẢNH MẪU LÀ 70 (`LUT_THUMB_AMOUNT`), CƯỜNG ĐỘ KHI BẤM CHỌN LÀ 50
 * (`LUT_AMOUNT_DEFAULT`). Hai con số khác nhau một cách cố ý: trong một ô 36px thì look phải
 * đậm hơn mới đọc được, còn trên ảnh thật thì 50 mới là điểm xuất phát đúng (lệnh B.6). Đừng
 * "sửa cho khớp" — khớp chúng lại là mất một trong hai mục đích.
 *
 * Thumbnails make each row twice as tall, so a one-column list of 42 rows is taller than the screen.
 * The frame therefore has a CAPPED HEIGHT + scrolls + a bottom edge you drag to enlarge — the same
 * mechanism as the Design tab's Layer Manager (`useLayerListHeight` in
 * `components/panels/DesignLayers.tsx`), not a second one: same `localStorage`, same clamping, same
 * `role="separator"` handle, same double-click back to the default.
 *
 * ==========================================================================================
 * ẢNH MẪU TRÊN CHÍNH MẶT KHÁCH (RT-10, 22/08) — VÀ VÌ SAO BỘ DEMO VẪN CÒN NGUYÊN
 * ==========================================================================================
 * Khối ngay trên nói đúng cho tới 22/08: 311 ô là cùng một khuôn mặt demo, nung sẵn ra
 * `app/public/lut-thumbs/`. Chúng trả lời «look này khác look kia thế nào» — nhưng người dựng
 * hỏi một câu khác: «look này ăn thế nào lên DA CỦA CÔ DÂU ĐANG MỞ». Da ngăm ăn bộ melanin
 * khác hẳn da sáng, và một tấm váy trắng cháy ở look này mà không cháy ở look kia. Nay engine
 * dựng ô mẫu từ chính ảnh đang mở (`POST /lut/thumbs`, cắt quanh mặt, xem
 * `engine/retouch/lutthumbs.py`), và panel này chỉ làm ba việc: xin ĐÚNG những hàng đang lộ
 * ra, giữ blob url đúng vòng đời, và rơi về ảnh demo mỗi khi đường sống không có.
 *
 * BỘ DEMO KHÔNG BỊ XOÁ, VÀ KHÔNG PHẢI VÌ LƯỜI. Nó là đường lùi cho bốn ca có thật, mỗi ca đều
 * kết thúc bằng một bảng chọn TOÀN Ô TRỐNG nếu không có nó:
 *   · engine cũ còn chạy dưới chân app mới (không có cờ `lutThumbs` ở `/health`);
 *   · chưa mở ảnh nào — tab LUT vẫn hiện, vẫn phải đọc được;
 *   · một file `.cube` hỏng/thiếu (engine trả nó trong `missing`);
 *   · những hàng chưa cuộn tới — lưới lười thì tại một thời điểm luôn có phần chưa xin.
 * Tức bảng chọn LUÔN là bảng TRỘN. Đó là lý do ô sống nung ở CÙNG cường độ 70 với ô demo
 * (`LUT_FACE_THUMB_AMOUNT`): khác cường độ là khác độ đậm, và mắt đọc thành «look này mạnh
 * hơn» trong khi sự thật chỉ là «ô này về trước».
 *
 * RÊ CHUỘT 300 ms = XEM CẢ KHUNG. Ô 96px trả lời được «ấm hay lạnh», không trả lời được «váy
 * có cháy không». Nên hàng nào bị rê chuột quá 300 ms thì panel ghi look ấy vào `color.lut_path`
 * ở pha `'drag'` — đúng đường mà thanh trượt màu đang đi, tức khung nét ~150–200 ms, KHÔNG sinh
 * một bước undo nào. Rời chuột là trả lại giá trị cũ, cũng ở pha `'drag'`. 300 ms vì đó là
 * ngưỡng phân biệt «đang lướt qua» với «đang nhìn cái này»; ngắn hơn thì cuộn một phát là bắn
 * bảy lượt render.
 *
 * ==========================================================================================
 * XEM-THỬ KHÔNG PHẢI CHỌN (04/09) — VÌ SAO DANH SÁCH TỪNG «GIẬT GIẬT» KHI CUỘN
 * ==========================================================================================
 * Đại ca báo trên bản 2.0: «đang kéo cuộn xuống xem LUT trong list thì bị bug giật giật». Đo lại
 * bằng jsdom (`check:lut:cuon`) thì gốc KHÔNG nằm ở ảnh mẫu hay tooltip mà ở chính khối trên:
 * xem-thử ghi vào `color.lut_path` — ĐÚNG TRƯỜNG mà ba thứ khác của panel đọc để biết «dòng nào
 * đang chọn»: dấu ✓, hiệu ứng «cuộn dòng đang chọn vào khung», và «nhóm nào đang mở» của «Show
 * all». Nên mỗi cú rê-rồi-rời là HAI lần «đổi look đang chọn» dưới mắt cả ba:
 *   · rời chuột ⇒ trả lại look cũ ⇒ hiệu ứng cuộn-tới-dòng-chọn chạy ⇒ khung NHẢY NGƯỢC về dòng
 *     đã chọn (đo: scrollTop 1150 → 138) đúng lúc người dùng đang cuộn xuống;
 *   · «Show all»: rê look nhóm B ⇒ nhóm A (mở vì chứa look đã chọn) GẬP, rời chuột lại MỞ —
 *     39 dòng × 44px biến mất rồi hiện lại ngay trên khung nhìn (đo: 52 → 13 → 52 dòng);
 *   · WebKit không bắn enter/leave trong lúc cuộn, nên con trỏ nằm yên trên một dòng rồi lăn chuột
 *     là đồng hồ 300 ms vẫn điểm GIỮA LÚC cuộn: một `/preview` trọn khung + biểu đồ đọc lại pixel
 *     chạy đè lên nhịp cuộn (đo: 1 lần áp LUT trong 1 s cuộn).
 *
 * Ba cú sửa, mỗi cú một dòng lý do:
 *   1. «ĐÃ CHỌN» = giá trị TRƯỚC cú rê (`hoverBase`), không phải giá trị đang hiện. Dấu ✓, cuộn-
 *      tới-dòng-chọn và nhóm-đang-mở đều đọc `committedId`; xem-thử chỉ đổi khung ảnh + biểu đồ.
 *   2. CỜ ĐANG-CUỘN: tiếng `scroll` đầu bật cờ, 120 ms sau tiếng cuối mới tắt; trong lúc bật thì
 *      không lên đồng hồ rê, đang xem-thử thì trả lại ngay, và hiệu ứng cuộn-tới-dòng-chọn đứng
 *      ngoài. Cuộn lắng ⇒ lên đồng hồ cho dòng con trỏ đang nằm (WebKit không bắn enter lại).
 *   3. `React.memo` cho hàng + callback ổn định: một ô mẫu về (`bump`) hay một cú xem-thử chỉ vẽ
 *      lại đúng hàng đổi, không phải 311 hàng. Không ảo hoá: 311 dòng ≈ 1 250 nút DOM, dưới xa
 *      ngưỡng trình duyệt khựng, và ảo hoá phá tiêu đề nhóm gập-mở + Tab bàn phím vô cớ.
 */
import React from 'react';
import { Ban, Check, ChevronDown, ChevronRight } from 'lucide-react';

import { Button, Divider, InfoDot, ResizeGrip, Switch } from '../ui';
import { nhanTheoChu } from '../ui/capsTracking';
import { cn } from '../ui/cn';
import { RulerStrip } from '../RulerStrip';
import { useT } from '../../lib/i18n';
import {
  CURATED_LUTS, LUT_GROUPS, LUT_TOTAL, lutRoot, subscribeLutRoot,
  lutFilePath, lutGroupOf, lutIdFromPath, lutLabel,
} from '../../lib/lutLibrary';
import { LUT_THUMB_ORIGINAL, LUT_THUMB_PX, lutThumb } from '../../lib/lutThumbs';
import { LutFaceThumbStore } from '../../lib/lutFaceThumbs';
import { engineFeatures, lutThumbsSupported } from '../../lib/api';
import { HOAN_THIEN_MUON_FEATURE } from '../../lib/types';
import { useStore } from '../../store/useStore';
import type { ParamPath } from '../../lib/types';
import type { LutGroup } from '../../lib/lutLibrary';
import { GroupList, numberAt } from './Group';
import type { GroupDef, PanelContext, PanelProps } from './Group';
import { Histogram } from './Histogram';

/** Hai trường tab này ghi. Kiểu `ParamPath` để gõ sai một chữ là lỗi build, không phải một cú
 *  bấm im lặng. */
const LUT_PATH: ParamPath = 'color.lut_path';
const LUT_AMOUNT: ParamPath = 'color.lut_amount';
/** HM-RT-31 — trường thứ ba của tab: giai đoạn áp look (`'mau'` | `'cuoi'`). */
const LUT_STAGE: ParamPath = 'color.lut_stage';
/**
 * Default 50 (Boss order; it replaced the old 100): most bundled LUTs were built for log footage,
 * so full strength on a JPEG is too heavy and half strength is the better starting point.
 *
 * CÙNG con số với `TEMPLATE` bên `types.ts` (đã đổi cùng đợt). Engine `params.py` vẫn để
 * default 100 và điều đó KHÔNG sao: app luôn gửi params đầy đủ từ TEMPLATE trong mọi
 * `/preview`/`/export` (đã soi payload thật — `color.lut_amount` luôn có mặt), nên default
 * phía engine chỉ chạm tới khi dict THIẾU khoá — đường không xảy ra từ app này.
 */
const LUT_AMOUNT_DEFAULT = 50;

/**
 * Hàng chọn file `.cube` bất kỳ trên đĩa — GIỮ LẠI, không thay thế được bằng bảng chọn.
 *
 * Bảng chọn chỉ biết những gì có trong `vendor/luts`; Đại ca mua thêm một bộ LUT hay tự xuất từ
 * Lightroom thì đường vào là hàng này. `FileRow` bên `Group.tsx` tự lo phần khó: bản trình
 * duyệt không có cách nào đưa một `.cube` sang engine (route `/import` chỉ nhận ảnh), nên nó tự
 * mờ nút và nói rõ "desktop build only" thay vì mở một hộp thoại rồi không làm gì.
 *
 * Id nhóm `color.lut` — KHÔNG phải `color`: `withBypass()` chỉ hiểu tên nhóm tham số cấp một,
 * nên đặt trùng `color` là nút con-mắt của nhóm này lại tắt luôn CẢ tầng màu.
 */
const CUSTOM_GROUPS: readonly GroupDef[] = [
  {
    id: 'color.lut',
    title: 'Custom LUT',
    defaultOpen: true,
    rows: [
      {
        kind: 'file',
        /* KHÔNG đặt nhãn là "Filter": từ điển đã có `Filter → Lọc` (bộ lọc danh sách ảnh), và
           khoá tra cứu của i18n chính là câu tiếng Anh — trùng chữ là trùng luôn bản dịch. */
        label: 'LUT file',
        path: 'color.lut_path',
        default: '',
        buttonLabel: 'Choose .cube…',
        accept: { name: 'Cube LUT', extensions: ['cube'] },
      },
    ],
  },
];

/**
 * Ô ẢNH MẪU. `src === null` = LUT ngoài bản tuyển (chế độ «Show all») — vẽ ô giữ chỗ CÙNG KÍCH
 * THƯỚC chứ không bỏ trống: thiếu ô thì 269 dòng của «Show all» thụt lề khác 42 dòng bản tuyển,
 * và mắt đọc thành hai danh sách khác nhau.
 *
 * `loading="lazy"` vì khung chỉ hở ~7 dòng: mở tab mà tải cả 42 ảnh là trả tiền cho thứ chưa ai
 * nhìn. `width`/`height` khai theo kích thước THẬT của file (96) để trình duyệt biết tỉ lệ
 * trước khi ảnh về — lớp `size-9` mới là kích thước hiển thị.
 */
function LutThumb({ src }: { src: string | null }) {
  /* KHÔNG tự mờ khi `disabled`: hàng cha đã mang `opacity-50`, và mờ chồng mờ cho ra 0,3 —
     lúc chưa mở ảnh thì cả bảng chọn tối đến mức không đọc được là look gì. Đã nhìn thật. */
  /* `contain-strict`: ô là một lá cỡ CỐ ĐỊNH 36×36 — ảnh demo, blob sống hay ô giữ chỗ đều cùng
     kích thước, nên bảo trình duyệt đừng bao giờ đo lại bố cục vì ruột nó đổi (một ô mẫu về giữa
     lúc cuộn chỉ là một lần vẽ lại 36px, không phải một lần xếp lại cả kho). */
  const cls = 'size-9 shrink-0 rounded-control object-cover contain-strict';
  if (!src) return <span aria-hidden="true" className={cn(cls, 'bg-sunken')} />;
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      width={LUT_THUMB_PX}
      height={LUT_THUMB_PX}
      className={cls}
    />
  );
}

/**
 * Một dòng trong bảng LUT: ẢNH MẪU · tên · dấu ✓.
 *
 * Trước 01/08 là ô chữ trong lưới hai cột; nay một cột có ảnh (xem khối đầu file). Dấu ✓ vẫn
 * giữ nguyên vai trò: trạng thái chọn không bao giờ chỉ nằm ở màu nền.
 *
 * `ref` chuyển tiếp tới `<li>` để `LutPanel` cuộn dòng đang chọn vào khung — với khung cao cố
 * định thì look thứ 30 nằm ngoài tầm nhìn, và "mở tab ra không thấy mình đang dùng gì" là lỗi
 * mà chính việc giới hạn chiều cao đẻ ra.
 *
 * `React.memo` (04/09): hơn ba trăm hàng là chừng ấy lần dựng lại mỗi khi panel vẽ — mà panel vẽ mỗi khi MỘT
 * ô mẫu về (`bump`) hay một cú xem-thử ghi params. Memo chỉ có nghĩa khi mọi prop ổn định giữa
 * hai lần vẽ: `onPick`/`onHover` nhận `id` làm đối số thay vì đóng gói nó trong closure, để
 * `LutPanel` truyền ĐÚNG MỘT hàm cho mọi hàng.
 *
 * `h-11` = 44px CỐ ĐỊNH (nút `p-1` 4px + ô mẫu 36px) — bước dòng không được phụ thuộc vào ô mẫu
 * đã về hay chưa, vì bố cục đổi giữa lúc cuộn là thứ mắt đọc thành «giật».
 */
interface LutRowProps {
  /** id kho — `data-lut-id` để `IntersectionObserver` biết hàng nào vừa lộ ra, xem `LutPanel`. */
  id: string;
  label: string;
  title: string;
  thumb: string | null;
  selected: boolean;
  disabled: boolean;
  onPick: (id: string) => void;
  onHover: (id: string | null) => void;
}

const LutRow = React.memo(React.forwardRef<HTMLLIElement, LutRowProps>(function LutRow(
  { id, label, title, thumb, selected, disabled, onPick, onHover },
  ref,
) {
  return (
    <li
      ref={ref}
      data-lut-id={id}
      className={cn(
        'flex h-11 min-w-0 items-center rounded-control',
        selected ? 'bg-brand-tint' : 'hover:bg-sunken',
        disabled && 'pointer-events-none opacity-50',
      )}
    >
      <button
        type="button"
        disabled={disabled}
        aria-pressed={selected}
        title={title}
        onClick={() => onPick(id)}
        /* RÊ CHUỘT chứ không `onFocus`: bàn phím Tab đi qua cả kho sẽ dựng chừng ấy khung nét, và
           người đi bàn phím không hề xin xem thử — họ đang đi tìm một hàng để bấm. */
        onPointerEnter={(e) => e.pointerType === 'mouse' && onHover(id)}
        onPointerLeave={() => onHover(null)}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 p-1 text-left"
      >
        <LutThumb src={thumb} />
        <span className={cn('min-w-0 flex-1 truncate text-body-md', selected ? 'text-brand-ink' : 'text-ink-soft')}>
          {label}
        </span>
        {selected ? <Check aria-hidden="true" className="mr-1 size-4 shrink-0 text-brand-ink" /> : null}
      </button>
    </li>
  );
}));

/** Khung MỘT CỘT — mỗi dòng một ảnh mẫu, xem khối đầu file. */
function LutList({ children }: { children: React.ReactNode }) {
  return <ul className="flex flex-col gap-0.5">{children}</ul>;
}

/**
 * Chiều cao khung danh sách LUT, NHỚ QUA PHIÊN.
 *
 * SAME approach as `useLayerListHeight` in `DesignLayers.tsx` — same `localStorage`, same
 * clamping, same `try/catch` swallowing private-mode errors. It is a copy, not an import; the
 * right fix is to move the hook into `components/ui` and share it between both panels.
 *
 * Mặc định 280 chứ không phải 190 như Layer Manager: dòng ở đây cao 44px (có ảnh mẫu) chứ không
 * phải 26px, nên 190 chỉ hở bốn dòng — một danh sách 42 mục nhìn qua khe bốn dòng thì cuộn
 * nhiều hơn đọc. 280 hở đúng sáu dòng rưỡi: đủ để thấy dòng kế tiếp bị cắt (tín hiệu "còn nữa,
 * cuộn đi") mà không đẩy thanh Cường độ xuống dưới đáy màn hình.
 */
const LIST_H_KEY = 'retouch.lutListH';
const LIST_H_MIN = 120;
const LIST_H_MAX = 720;
const LIST_H_DEFAULT = 280;

function useLutListHeight(): [number, (h: number) => void] {
  const [h, setH] = React.useState(() => {
    const raw = Number.parseInt(localStorage.getItem(LIST_H_KEY) ?? '', 10);
    return Number.isFinite(raw) ? Math.min(LIST_H_MAX, Math.max(LIST_H_MIN, raw)) : LIST_H_DEFAULT;
  });
  const put = React.useCallback((next: number) => {
    const v = Math.min(LIST_H_MAX, Math.max(LIST_H_MIN, Math.round(next)));
    setH(v);
    try {
      localStorage.setItem(LIST_H_KEY, String(v));
    } catch {
      // Chế độ riêng tư chặn localStorage — mất trí nhớ chiều cao là chuyện nhỏ, đừng nổ.
    }
  }, []);
  return [h, put];
}

/**
 * HÀNG CƯỜNG ĐỘ — nhãn + ô số gõ được + THƯỚC RĂNG CƯA (`RulerStrip`, lệnh 01/08).
 *
 * Không đi qua `GroupList` vì hàng này KHÔNG thuộc nhóm nào: gói nó vào một `GroupDef` chỉ để
 * có một hàng sẽ đẻ ra một tiêu đề nhóm gập-mở với một nút con-mắt và một nút reset cho đúng
 * một thanh trượt — ba món chrome cho một con số.
 *
 * Ba pha giống hệt `SliderRow` của `Group.tsx`: kéo → `drag`, nhả → `commit`, gõ số → `commit`.
 * Nhấp đúp về mặc định thì chính thước lo (`origin`), không cần onDoubleClick như bản `Slider`.
 */
function StrengthRow({ ctx }: { ctx: PanelContext }) {
  const t = useT();
  const disabled = ctx.disabled ?? false;
  const stored = numberAt(ctx.get, LUT_AMOUNT, LUT_AMOUNT_DEFAULT);

  /* Giá trị đang kéo, rời state ngoài: trong lúc tay còn đặt trên thước thì tin giá trị cục bộ
     (60 khung/giây), vì `/preview` mất 22–388 ms và chờ cha trả lời là thước giật. Tay nhả ra
     mà giá trị ngoài đổi (undo, đổi ảnh, nạp preset) thì bỏ giá trị cục bộ. */
  const [local, setLocal] = React.useState<number | null>(null);
  const dragging = React.useRef(false);
  React.useEffect(() => {
    if (!dragging.current) setLocal(null);
  }, [stored]);
  const value = local ?? stored;

  const [draft, setDraft] = React.useState<string | null>(null);
  const label = t('Strength');

  const commitDraft = () => {
    if (draft === null) return;
    const parsed = Number.parseFloat(draft.replace(',', '.'));
    setDraft(null);
    if (!Number.isFinite(parsed)) return;
    setLocal(null);
    ctx.set(LUT_AMOUNT, Math.min(100, Math.max(0, Math.round(parsed))), 'commit');
  };

  return (
    <div className="w-full">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className={cn('min-w-0 truncate text-body text-ink', disabled && 'opacity-50')}>
          {label}
        </span>

        {draft === null ? (
          <span
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-label={t('Edit {label}', { label })}
            title={t('Click to type an exact value')}
            onClick={() => !disabled && setDraft(String(value))}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                if (!disabled) setDraft(String(value));
              }
            }}
            className={cn(
              /* `py-1 -my-1`: nới VÙNG BẤM lên ~24px mà không đổi một pixel bố cục nào — padding ăn
                 ra ngoài, margin âm thu lại đúng phần vừa nới nên baseline của hàng đứng yên.
                 VÌ SAO: chip «bấm để gõ số» chỉ cao bằng chữ mono (~16px) — dưới chuẩn vùng
                 bấm 24px (đo jsdom 27/08, gate check:uxui canh từ nay). */
              'shrink-0 cursor-text rounded-chip px-1 py-1 -my-1 text-mono text-ink-soft hover:bg-sunken',
              disabled && 'pointer-events-none opacity-50',
            )}
          >
            {value}
          </span>
        ) : (
          <input
            autoFocus
            value={draft}
            inputMode="decimal"
            aria-label={t('{label} value', { label })}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === 'Enter') commitDraft();
              if (event.key === 'Escape') setDraft(null);
            }}
            className="w-12 shrink-0 rounded-chip bg-sunken px-1 text-right text-mono text-ink"
          />
        )}
      </div>

      <RulerStrip
        value={value}
        lo={0}
        hi={100}
        step={1}
        /* Hai mốc RỜI NHAU, xem khối đầu file: nhấp đúp về mặc định 50, còn dải tô tính từ 0 để
           «đậm hơn» luôn là «dải dài hơn». */
        origin={LUT_AMOUNT_DEFAULT}
        fillFrom={0}
        disabled={disabled}
        label={label}
        title={t('Dilutes the LUT against the image as it stood just before it — 100 is the look at full strength, 0 is no LUT at all. The Blackmagic-log sets (melanin) usually want 40–70 on a JPEG.')}
        onStart={() => {
          dragging.current = true;
        }}
        onDrag={(next) => {
          setLocal(next);
          ctx.set(LUT_AMOUNT, next, 'drag');
        }}
        onCommit={(next) => {
          dragging.current = false;
          setLocal(null);
          ctx.set(LUT_AMOUNT, next, 'commit');
        }}
      />
    </div>
  );
}

/**
 * «ÁP LOOK CUỐI CHUỖI» (HM-RT-31) — công tắc ghi `color.lut_stage`: tắt = `'mau'` (mặc định, LUT
 * đứng cuối CHUỖI MÀU như mọi bản trước — TRƯỚC son, nhuộm tóc, phông; trùng bit), bật = `'cuoi'` (LUT ở
 * bước hoàn thiện muộn — sau phông, trước làm nét). Đo 24/09 (hai ảnh chân dung @1200): LUT đen trắng +
 * son đỏ ⇒ môi còn C* 43–47 khi tắt, 0,03 khi bật; look ấm lệch phông/tóc nhuộm ΔE 10–12 khi tắt, 0 khi bật.
 *
 * Cái giá ghi thẳng trong `info`: ở chế độ bật, kéo Cường độ và kéo thanh màu đi khung nét thay vì khối
 * LUT kéo (`lutKeo.coBuocMuon`), và màu son chọn trên panel bị look biến đổi (đó là mục đích). Không phải
 * `SwitchRow` của `Group.tsx`: trường là CHUỖI hai giá trị, không phải boolean — cùng khuôn `Switch` ấy.
 */
function LookCuoiRow({ ctx }: { ctx: PanelContext }) {
  const t = useT();
  const disabled = ctx.disabled ?? false;
  const on = ctx.get(LUT_STAGE) === 'cuoi';
  const label = t('Apply look at the end');
  const toggle = () => {
    if (!disabled) ctx.set(LUT_STAGE, on ? 'mau' : 'cuoi', 'commit');
  };
  return (
    <Switch
      on={on}
      role="switch"
      aria-checked={on}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      title={t('After makeup, hair colour and backdrop — they take the look too')}
      onClick={toggle}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          toggle();
        }
      }}
      className={cn('w-full cursor-pointer justify-between', disabled && 'pointer-events-none opacity-50')}
      name={
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn('truncate', nhanTheoChu(label))}>{label}</span>
          <InfoDot label={label} align="start" className="-my-1">
            {t('Off: the look is applied at the end of the colour chain, before lipstick, hair colour and the new backdrop — a black & white look keeps red lips. On: the look is applied last, after all of them, just before sharpening. Dragging colour sliders then renders full frames instead of the fast look preview.')}
          </InfoDot>
        </span>
      }
    />
  );
}

export interface LutPanelProps extends PanelProps {
  /** `photo.afterUrl` — cùng nguồn với ColorPanel: biểu đồ phải cho thấy KẾT QUẢ của LUT đang chọn. */
  src?: string | null;
  /** `photo.analysis` NGUYÊN KHỐI cho hàng thông số chụp — RetouchWorkspace.tsx truyền sẵn cho mọi panel. */
  analysis?: Record<string, unknown> | null;
}

/**
 * ĐỘ TRỄ RÊ CHUỘT trước khi dựng khung xem thử, ms. Xem khối đầu file — 300 ms là ngưỡng phân
 * biệt «đang lướt qua danh sách» với «đang nhìn cái này».
 */
const HOVER_MS = 300;

/**
 * Cuộn «lắng» sau bao lâu không có tiếng `scroll` nào nữa, ms. Một cú lăn chuột/trackpad bắn
 * `scroll` mỗi khung (~16 ms), quán tính trackpad thưa dần tới ~60–80 ms giữa hai tiếng — 120 ms
 * là trên quãng ấy (không tắt cờ giữa một cú lướt) mà vẫn dưới ngưỡng người dùng thấy «dừng rồi
 * mà chưa xem-thử» (120 + 300 = 420 ms sau tiếng cuối). Xem khối «XEM-THỬ KHÔNG PHẢI CHỌN».
 */
const SCROLL_SETTLE_MS = 120;

export function LutPanel({ className, src, analysis, ...ctx }: LutPanelProps) {
  /* Gốc kho LUT SỐNG — engine khai qua /health (bản cài: Resources/luts). Nghe qua
     external-store để dòng «Library: …» tự cập nhật khi health về, không cần render nào ép. */
  const liveLutRoot = React.useSyncExternalStore(subscribeLutRoot, lutRoot);
  const t = useT();
  const disabled = ctx.disabled ?? false;
  /* Selector trả PRIMITIVE (chuỗi hoặc null) — gate `check:selectors` canh đúng chỗ này: một
     selector trả object dựng tại chỗ là vòng render vô hạn (React #185, đã làm sập Fast Cut). */
  const photoPath = useStore((x) => (x.photoId ? (x.photos[x.photoId]?.path ?? null) : null));

  const raw = ctx.get(LUT_PATH);
  const current = typeof raw === 'string' ? raw : '';

  /* ── XEM-THỬ KHÔNG PHẢI CHỌN — xem khối đầu file ─────────────────────────────────────────
     `hoverBase` giữ giá trị `color.lut_path` TRƯỚC cú rê (kèm đường dẫn ảnh lúc ấy, lý do ở khối
     «RÊ CHUỘT» bên dưới). `null` = không có cú xem-thử nào đang treo. Chừng nào nó còn khác null
     — và vẫn là của ảnh đang mở — thì «đã chọn» là NÓ, không phải giá trị đang hiện trên khung.

     Đọc ref ngay trong thân render là cố ý và an toàn ở đây: cả hai chỗ ghi `hoverBase` (đồng hồ
     rê điểm · trả lại) đều ghi ref TRƯỚC rồi mới gọi `ctx.set` — nên lần vẽ lại do `set` sinh ra
     luôn thấy ref đã đúng; không có lần vẽ nào «lọt» giữa hai bước ấy vì chúng đồng bộ. */
  const hoverBase = React.useRef<{ path: string | null; value: string } | null>(null);
  const base = hoverBase.current;
  const committed = base !== null && base.path === photoPath ? base.value : current;
  /* `null` = có chọn file, nhưng file đó nằm ngoài kho (người dùng tự trỏ tới). Không phải lỗi:
     lúc đó không dòng nào trong bảng được tô, và hàng Custom bên dưới hiện tên file. */
  const committedId = committed ? lutIdFromPath(committed) : null;

  const [showAll, setShowAll] = React.useState(false);
  /* Nhóm nào ĐANG MỞ trong chế độ «Show all». Chưa có mục trong bảng này = mở đúng nhóm đang
     chứa LUT được chọn, gập mọi nhóm khác — bấm «Show all» là thấy ngay mình đang ở đâu.
     Theo `committedId` chứ không theo giá trị đang hiện: rê xem-thử một look nhóm khác mà nhóm
     đang mở gập lại là 39 dòng biến mất ngay trên khung nhìn (đo 04/09, xem khối đầu file). */
  const [openGroups, setOpenGroups] = React.useState<Record<string, boolean>>({});
  const activeGroupId = committedId ? lutGroupOf(committedId)?.id : undefined;
  const isOpen = (group: LutGroup) => openGroups[group.id] ?? group.id === activeGroupId;

  const [listH, setListH] = useLutListHeight();
  const listRef = React.useRef<HTMLDivElement>(null);
  const selRef = React.useRef<HTMLLIElement>(null);

  /* ── Ô MẪU SỐNG (RT-10) ───────────────────────────────────────────────────────────────────
     Ba mảnh rời nhau một cách cố ý:
       `faceThumbs`  kho blob + hàng đợi, sống ngoài React (xem `lib/lutFaceThumbs.ts`);
       `bump`        ép render khi có ô mới về — `useReducer` cho một hàm ỔN ĐỊNH, nên store
                     dựng đúng MỘT lần và không bao giờ phải dựng lại vì một closure mới;
       `liveThumbs`  engine đang chạy CÓ route đó không. `null` = chưa biết (chưa hỏi xong) và
                     nó KHÁC `false`: lúc chưa biết thì đừng xin gì cả, đừng đoán bừa. */
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  const faceThumbs = React.useRef<LutFaceThumbStore | null>(null);
  if (faceThumbs.current === null) faceThumbs.current = new LutFaceThumbStore(bump);
  const [liveThumbs, setLiveThumbs] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    let alive = true;
    /* Hỏi `/health` MỘT lần lúc mở tab, đúng khuôn `librarySupported()`. Không đọc
       bản health app chụp lúc khởi động: engine có thể vừa được thay bản dưới chân app. */
    void lutThumbsSupported().then((ok) => alive && setLiveThumbs(ok)).catch(() => {
      if (alive) setLiveThumbs(false);
    });
    return () => {
      alive = false;
    };
  }, []);
  /* Cờ `hoanThienMuon` (HM-RT-31) — `engineFeatures()` trả `[]` cho mọi thất bại ⇒ công tắc giấu. */
  const [coLookCuoi, setCoLookCuoi] = React.useState(false);
  React.useEffect(() => {
    let alive = true;
    void engineFeatures().then((f) => {
      if (alive) setCoLookCuoi(f.includes(HOAN_THIEN_MUON_FEATURE));
    });
    return () => {
      alive = false;
    };
  }, []);

  /* Đổi ảnh = revoke sạch blob của ảnh cũ. Chạy trong effect chứ không trong thân render: revoke
     là hiệu ứng phụ, và React 19 StrictMode gọi thân render hai lần. */
  React.useEffect(() => {
    faceThumbs.current?.setPhoto(liveThumbs === true ? photoPath : null);
  }, [photoPath, liveThumbs]);

  /* Rời panel là trả lại MỌI blob. Store nằm trong `useRef` nên không có ai khác dọn hộ. */
  const storeRef = faceThumbs;
  React.useEffect(() => () => storeRef.current?.dispose(), [storeRef]);

  /* ── LƯỚI LƯỜI: chỉ xin ô cho hàng ĐANG LỘ RA ────────────────────────────────────────────
     Khung cuộn hở ~6 dòng rưỡi trên hơn ba trăm hàng. Xin hết là chừng ấy ô cho ~13 cái người ta nhìn — và
     đó chính là lý do bộ demo phải nung sẵn ngày xưa. Một observer duy nhất, `root` là chính
     khung cuộn, quét `[data-lut-id]` mỗi khi TẬP HÀNG ĐANG DỰNG đổi (bật «Show all», bung một
     nhóm). `rootMargin` 200px dựng trước hai màn hình cuộn nữa để cuộn nhanh vẫn kịp.

     KHÔNG dùng `IntersectionObserver` khi `liveThumbs !== true`: không có đường sống thì mọi
     hàng đều dùng ảnh demo, và một observer chạy không để gọi vào một store luôn từ chối là
     chi phí cho không ai. */
  React.useEffect(() => {
    const box = listRef.current;
    const store = storeRef.current;
    if (!box || !store || liveThumbs !== true || photoPath === null) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const id = (e.target as HTMLElement).dataset.lutId;
        if (id) store.request(id);
      }
    }, { root: box, rootMargin: '200px 0px' });
    for (const el of box.querySelectorAll('[data-lut-id]')) io.observe(el);
    return () => io.disconnect();
  }, [liveThumbs, photoPath, showAll, openGroups, storeRef]);

  /* Ô «Màu gốc» (id là chuỗi RỖNG) xin thẳng, không qua observer — xem chú thích tại nút đó. */
  React.useEffect(() => {
    if (liveThumbs === true && photoPath !== null) storeRef.current?.request('');
  }, [liveThumbs, photoPath, storeRef]);
  const originalLive = faceThumbs.current?.state('');
  const originalThumb = originalLive?.kind === 'live' ? originalLive.url : LUT_THUMB_ORIGINAL;

  /* ── RÊ CHUỘT 300 ms → XEM CẢ KHUNG ───────────────────────────────────────────────────────
     `hoverBase` (khai ở trên, vì «đã chọn» tính từ nó) = giá trị TRƯỚC cú rê. `null` = chưa
     đụng gì, nên rời chuột không phải trả lại gì — phân biệt được với chuỗi rỗng `''` (đang ở
     «Màu gốc»), thứ mà một cờ boolean sẽ nuốt mất.

     Cả hai đầu ghi ở pha `'drag'`: nó KHÔNG sinh bước undo (xem `setParam` bên store), nên rê
     qua hai chục look không đẻ ra hai chục bước ⌘Z. Bấm chọn mới là `'commit'`.

     `hoverBase` mang CẢ đường dẫn ảnh lúc bắt đầu rê, không chỉ giá trị cũ. Nếu chỉ giữ giá trị
     thì có một đường hỏng thật: người dùng đang rê trên một hàng, bấm phím mũi tên đổi sang ảnh
     kế (panel KHÔNG unmount, dải phim đổi ảnh dưới chân nó), rồi rời chuột — cú «trả lại» sẽ
     ghi LUT cũ của ảnh A vào ảnh B, ở pha `'drag'` tức KHÔNG có bước undo nào để gỡ. So đường
     dẫn trước khi ghi thì ca đó thành «bỏ qua», đúng nghĩa. */
  const hoverTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── CỜ ĐANG-CUỘN ──────────────────────────────────────────────────────────────────────────
     `dangCuon` bật ở tiếng `scroll` đầu tiên, tắt SCROLL_SETTLE_MS sau tiếng cuối. Trong lúc
     bật: không lên đồng hồ rê, đang xem-thử thì trả lại ngay, hiệu ứng «cuộn dòng đang chọn vào
     khung» đứng ngoài. Ref chứ không state: mỗi tiếng `scroll` là một lần ghi, mà ghi state là
     vẽ lại panel theo nhịp cuộn — đúng thứ đang chữa.

     `hoverCandidate` nhớ dòng con trỏ đang nằm — kể cả lúc đang cuộn (lúc ấy chỉ nhớ, không lên
     đồng hồ). VÌ SAO phải nhớ: WebKit (WKWebView của bản .app) KHÔNG bắn enter/leave trong lúc
     cuộn; cuộn lắng rồi nó chỉ bắn một «mousemove giả», và nếu con trỏ vẫn nằm trong dòng cũ thì
     không có enter nào tới nữa. Không nhớ thì dừng cuộn rồi rê yên bao lâu cũng không xem-thử
     được. Cuộn lắng ⇒ lên đồng hồ cho đúng dòng đang nhớ. */
  const dangCuon = React.useRef(false);
  const cuonTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverCandidate = React.useRef<string | null>(null);

  /* Mọi thứ đổi-theo-render mà các handler ỔN ĐỊNH bên dưới cần đọc — đi qua MỘT ô ref, để
     `restoreHover`/`onHover`/`pick` giữ danh sách phụ thuộc RỖNG. Hai lý do, cả hai đã trả giá:
       · `restoreHover` là hàm CLEANUP của effect rời-panel; một hàm mới mỗi render làm effect ấy
         chạy cleanup sau MỖI lần vẽ lại, tức xoá đồng hồ 300 ms trước khi nó kịp điểm;
       · `onHover`/`pick` là prop của mọi hàng đã `React.memo` — closure mới mỗi render là memo
         vô nghĩa, mà memo tồn tại để một ô mẫu về không vẽ lại mọi hàng còn lại. */
  const moiNhat = React.useRef({ set: ctx.set, path: photoPath, value: current, committedId, disabled });
  moiNhat.current = { set: ctx.set, path: photoPath, value: current, committedId, disabled };

  const clearHoverTimer = React.useCallback(() => {
    if (hoverTimer.current !== null) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  }, []);

  const restoreHover = React.useCallback(() => {
    clearHoverTimer();
    const base = hoverBase.current;
    hoverBase.current = null;
    if (base !== null && base.path === moiNhat.current.path) {
      moiNhat.current.set(LUT_PATH, base.value, 'drag');
    }
  }, [clearHoverTimer]);

  /* Lên đồng hồ HOVER_MS cho một dòng. Không lên khi đang cuộn (cuộn lắng sẽ gọi lại), không lên
     cho dòng ĐÃ CHỌN (khung trên màn hình đang là nó). Đồng hồ điểm thì ghi `hoverBase` TRƯỚC
     rồi mới `set` — lần vẽ lại do `set` sinh ra phải thấy ref để biết «đây là xem-thử, dòng đã
     chọn vẫn là dòng cũ» (xem khối «XEM-THỬ KHÔNG PHẢI CHỌN» đầu file). */
  const armHover = React.useCallback((id: string) => {
    clearHoverTimer();
    if (dangCuon.current || id === moiNhat.current.committedId) return;
    hoverTimer.current = setTimeout(() => {
      hoverTimer.current = null;
      const now = moiNhat.current;
      if (hoverBase.current === null) hoverBase.current = { path: now.path, value: now.value };
      now.set(LUT_PATH, lutFilePath(id), 'drag');
    }, HOVER_MS);
  }, [clearHoverTimer]);

  const onHover = React.useCallback((id: string | null) => {
    if (moiNhat.current.disabled) return;
    hoverCandidate.current = id;
    if (id === null) restoreHover();
    else armHover(id);
  }, [armHover, restoreHover]);

  const onListScroll = React.useCallback(() => {
    dangCuon.current = true;
    clearHoverTimer();
    /* Đang xem-thử mà bắt đầu cuộn: trả lại NGAY. WebKit không bắn leave lúc cuộn, nên không trả
       ở đây thì look xem-thử ghim trên khung ảnh suốt cú cuộn — trong khi dòng dưới con trỏ đã
       là dòng khác từ lâu. */
    if (hoverBase.current !== null) restoreHover();
    if (cuonTimer.current !== null) clearTimeout(cuonTimer.current);
    cuonTimer.current = setTimeout(() => {
      cuonTimer.current = null;
      dangCuon.current = false;
      if (hoverCandidate.current !== null && !moiNhat.current.disabled) armHover(hoverCandidate.current);
    }, SCROLL_SETTLE_MS);
  }, [armHover, clearHoverTimer, restoreHover]);

  /* RỜI PANEL GIỮA LÚC ĐANG RÊ. Không có cleanup này thì đổi tab trong lúc con trỏ còn nằm trên
     một hàng sẽ để lại look xem-thử ghim vào params — người dùng không hề bấm chọn nó, và vì
     pha `'drag'` không sinh bước undo nên họ cũng không có đường lùi. Deps ỔN ĐỊNH: chỉ chạy lúc
     rời panel, xem lý do ở `moiNhat` ngay trên. Đồng hồ lắng-cuộn cũng tắt ở đây. */
  React.useEffect(() => () => {
    restoreHover();
    if (cuonTimer.current !== null) clearTimeout(cuonTimer.current);
  }, [restoreHover]);

  /* Bấm CHỌN THẬT: bỏ trạng thái xem-thử mà KHÔNG trả lại giá trị cũ (nếu trả thì hai lệnh ghi
     đá nhau), rồi ghi ở pha `'commit'` để có đúng MỘT bước undo. */
  const pick = React.useCallback((id: string) => {
    clearHoverTimer();
    hoverBase.current = null;
    moiNhat.current.set(LUT_PATH, lutFilePath(id), 'commit');
  }, [clearHoverTimer]);

  /* CUỘN DÒNG ĐANG CHỌN VÀO KHUNG. Tính tay chứ KHÔNG dùng `scrollIntoView`: hàm đó cuộn mọi
     tổ tiên cuộn được, và cột panel bên ngoài cũng là một `overflow-y-auto` — mở tab LUT ra là
     cả panel tự nhảy, kéo biểu đồ histogram lên khỏi tầm mắt. Ở đây chỉ đụng đúng một
     `scrollTop`. Khung có lớp `relative` nên `offsetTop` của dòng đo THEO NÓ.

     Chỉ chạy khi ĐỔI LOOK ĐÃ CHỌN (`committedId`, KHÔNG phải look đang xem-thử — xem khối đầu
     file: theo giá trị đang hiện thì mỗi cú rời chuột là một cú kéo khung ngược về dòng cũ) hoặc
     ĐỔI CHẾ ĐỘ — CỐ Ý KHÔNG có `openGroups` trong danh sách phụ thuộc. Thêm vào là mỗi lần bung
     một nhóm trong «Show all», khung lại giật về dòng đang chọn ở nhóm khác: người dùng bấm mở
     «Negative — New» rồi bị kéo ngược lên Melanin, không mở nổi cái mình vừa bấm. Kiểu dịch
     chuyển này là `block: 'nearest'` — dòng đã nằm trong khung thì không đụng gì. Và KHÔNG đụng
     khi người dùng đang cuộn: tay họ đang cầm khung, không ai được giật lấy. */
  React.useEffect(() => {
    if (dangCuon.current) return;
    const box = listRef.current;
    const row = selRef.current;
    if (!box || !row) return;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
  }, [committedId, showAll]);

  const row = (id: string, groupTitle: string) => {
    const selected = id === committedId;
    /* Ô SỐNG THẮNG, ẢNH DEMO ĐỠ. `state()` trả `'pending'` cho hàng chưa xin xong và `'failed'`
       cho look engine không mở được file — cả hai rơi về đúng cái ô demo vẫn dùng từ 02/08, nên
       KHÔNG có trạng thái nào cho ra một ô trống. Xem khối «bảng chọn luôn là bảng TRỘN». */
    const live = faceThumbs.current?.state(id);
    return (
      <LutRow
        key={id}
        id={id}
        ref={selected ? selRef : undefined}
        label={lutLabel(id)}
        /* Tooltip mang tên NHÓM, vì bản tuyển trộn 11 nhóm vào một danh sách phẳng và
           "Fuji Velvia 50" không tự nói ra nó là phim slide. Câu thứ hai dạy cú rê chuột —
           không có nó thì tính năng xem-cả-khung là một thứ chỉ người viết nó biết. */
        title={`${lutLabel(id)} · ${t(groupTitle)}\n${t('Hover to preview this look on the whole photo')}`}
        thumb={live?.kind === 'live' ? live.url : lutThumb(id)}
        selected={selected}
        disabled={disabled}
        onPick={pick}
        onHover={onHover}
      />
    );
  };

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      <section>
        {/* ── HEADER DÍNH ĐẦU PANEL — MỘT khối gồm histogram + hàng «Bộ lọc màu» ────────────
            The LUT tab uses EXACTLY the Colour tab's header — the same `Histogram` component
            (chart + tone ruler + AVG R/G/B + ISO/lens), no duplicated logic; `src` is the EDITED
            image, so picking a look updates the chart. It shares ONE sticky block with the «Bộ
            lọc màu» row instead of two separate sticky blocks: two elements at top-0 fight for
            one spot. Together, the chart stays visible while scrolling the whole library, and the
            «Thu gọn» exit never scrolls away. */}
        <div className="sticky top-0 z-10 -mx-5 mb-2 bg-surface px-5 pb-2">
          <Histogram src={src} analysis={analysis} />
          <Divider className="my-2" />
          <div className="flex items-center justify-between gap-2">
            <span className="text-label-xs text-ink-soft uppercase">{t('Looks')}</span>
            <Button
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => setShowAll((prev) => !prev)}
              title={t('The library has {count} .cube files in {groups} groups', {
                count: LUT_TOTAL,
                groups: LUT_GROUPS.length,
              })}
            >
              {showAll ? t('Show fewer') : t('Show all ({count})', { count: LUT_TOTAL })}
            </Button>
          </div>
        </div>

        {/* ── «MÀU GỐC» (Original) — ITS OWN prominent cell above the list ─────────────────
            As one more LutRow inside the grid, the way back was hard to spot. It is a FULL-width
            button, TALLER than a look row, with its own BORDER + a slashed-circle icon + the
            «Màu gốc / Original» label. Selected: brand tint + brand border + ✓, the app's one
            selection language; unselected it keeps a hairline border to separate it from the grid. */}
        <button
          type="button"
          aria-pressed={committed === ''}
          disabled={disabled}
          title={t('No LUT: the photo keeps the color the sliders above produced')}
          onClick={() => ctx.set(LUT_PATH, '', 'commit')}
          className={cn(
            /* ĐỨNG NGOÀI khung cuộn một cách cố ý: đường về "không LUT" phải luôn nằm trong tầm
               tay, không được trôi mất khi cuộn tới look thứ 40. */
            'mb-2 flex w-full cursor-pointer items-center gap-2.5 rounded-control border p-1 pr-2.5 text-left',
            committed === ''
              ? 'border-brand bg-brand-tint text-brand-ink'
              : 'border-hairline text-ink-soft hover:bg-sunken',
            disabled && 'pointer-events-none opacity-50',
          )}
        >
          {/* Ảnh mẫu KHÔNG LUT — cùng khuôn mặt, cùng khung cắt với 42 ô kia, nên nó là MỐC SO
              SÁNH chứ không phải một hàng trang trí. Icon vòng-gạch vẫn giữ, nay nằm cạnh ảnh.

              Ô này KHÔNG đi qua `IntersectionObserver`: nút đứng NGOÀI khung cuộn (cố ý, xem
              ngay trên) nên nó không bao giờ «lộ ra» theo nghĩa của observer, và nó là cái mốc —
              mốc mà phải chờ cuộn mới có thì không còn là mốc. Xin thẳng ở effect bên trên. */}
          <LutThumb src={originalThumb} />
          <Ban aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-body-md">{t('Original color')}</span>
          {committed === '' ? <Check aria-hidden="true" className="size-4 shrink-0" /> : null}
        </button>

        {/* ── KHUNG CUỘN CAO CỐ ĐỊNH + TAY NẮM NỚI (01/08) ─────────────────────────────────
            Cùng một cách với Layer Manager bên tab Design: `style={{ height }}` +
            `overflow-y-auto`, chiều cao nhớ trong localStorage, tay nắm `role="separator"` kéo
            mép dưới, nhấp đúp về mặc định. `relative` là BẮT BUỘC — hiệu ứng cuộn-tới-dòng-chọn
            đo `offsetTop` theo khung này.

            `-mx-2.5 px-2.5` KHÔNG phải trang trí: tiêu đề nhóm của «Show all» mang `-ml-2.5` để
            mũi tên gập-mở thẳng hàng với chữ (kiểu nút ghost của app). Khung cuộn có
            `overflow-x-hidden`, nên nếu lề trái của khung đúng bằng lề panel thì 10px âm ấy rơi
            ra ngoài và mũi tên bị CẮT MẤT. Nới khung ra 10px mỗi bên rồi trả lại bằng padding:
            mép nhìn thấy không đổi, mà bên trong có đúng 10px cho cái lề âm đứng. */}
        <div
          ref={listRef}
          className="relative -mx-2.5 overflow-x-hidden overflow-y-auto px-2.5"
          style={{ height: listH }}
          /* Cờ đang-cuộn — xem khối «CỜ ĐANG-CUỘN». Handler ổn định, không vẽ lại gì. */
          onScroll={onListScroll}
        >
          {showAll ? (
            <div className="flex flex-col gap-2">
              {LUT_GROUPS.map((group) => {
                const open = isOpen(group);
                return (
                  <section key={group.id}>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={open}
                      disabled={disabled}
                      onClick={() => setOpenGroups((prev) => ({ ...prev, [group.id]: !open }))}
                      icon={open ? <ChevronDown /> : <ChevronRight />}
                      className="-ml-2.5 w-full justify-start text-label uppercase"
                      trailing={<span className="text-mono text-ink-mute">{group.files.length}</span>}
                    >
                      <span className="flex-1 truncate text-left">{t(group.title)}</span>
                    </Button>
                    {open ? (
                      <div className="mt-1">
                        {/* Chỉ nhóm nào THẬT SỰ có chuyện cần dặn mới mang `note` — xem Melanin. */}
                        {group.note ? (
                          <p className="mb-1.5 text-caption text-ink-soft">{t(group.note)}</p>
                        ) : null}
                        <LutList>{group.files.map((file) => row(`${group.dir}/${file}`, group.title))}</LutList>
                      </div>
                    ) : null}
                  </section>
                );
              })}
            </div>
          ) : (
            <LutList>
              {CURATED_LUTS.map((id) => row(id, lutGroupOf(id)?.title ?? ''))}
            </LutList>
          )}
        </div>

        {/* TAY CẦM NỚI CAO — từ 04/09 (mũi VỎ) là `ResizeGrip` dùng chung với Layer Manager (Design),
            nét vẽ (Portrait) và splitter Fast Cut: cùng hình, cùng delta CỘNG DỒN từ lúc bấm (không
            «trôi» khi chạm biên), có thêm phím ↑/↓ (Shift = bước lớn, Home/End = biên) mà bản chép
            tay cũ không có. Danh sách ở TRÊN tay cầm nên con trỏ đi xuống (delta dương) = cao thêm;
            `setListH` tự kẹp [LIST_H_MIN, LIST_H_MAX]. Không truyền `zoom` — cùng cách với
            DesignPanel, và bản cũ ở đây cũng chưa chia zoom. */}
        <ResizeGrip
          orientation="horizontal"
          label={t('Drag to resize the look list')}
          title={t('Drag to resize the look list — double-click to reset')}
          value={listH}
          min={LIST_H_MIN}
          max={LIST_H_MAX}
          className="mt-0.5"
          onDrag={(delta, h0) => setListH(h0 + delta)}
          onReset={() => setListH(LIST_H_DEFAULT)}
        />
      </section>

      <Divider />

      {/* ── CƯỜNG ĐỘ — nối thật vào `color.lut_amount`. Xem khối đầu file. ────────────── */}
      <section className="flex flex-col gap-2">
        <StrengthRow ctx={ctx} />
        {/* HM-RT-31 — engine cũ (thiếu cờ `hoanThienMuon`) bỏ qua `lut_stage` ⇒ công tắc câm ⇒ GIẤU. */}
        {coLookCuoi ? <LookCuoiRow ctx={ctx} /> : null}
      </section>

      <Divider />

      <GroupList groups={CUSTOM_GROUPS} ctx={ctx} />

      {/* ĐƯỜNG DẪN KHO, HIỆN RA CHỨ KHÔNG GIẤU. Engine đọc `.cube` từ đĩa của MÁY CHẠY ENGINE;
          nếu kho bị dời chỗ thì `cube_for()` trả `None` và `apply_cube()` trả lại ảnh y nguyên —
          im lặng tuyệt đối. Một dòng chữ nhỏ ở đây biến "bấm mà không có gì đổi" thành "à, nó
          đang tìm ở chỗ này". Đè bằng `VITE_LUT_DIR`. */}
      <p className="text-caption break-all text-ink-mute">{t('Library: {path}', { path: liveLutRoot })}</p>
    </div>
  );
}
