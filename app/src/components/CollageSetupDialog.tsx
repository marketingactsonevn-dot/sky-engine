/**
 * COLLAGE SETUP — hộp thoại tạo một tài liệu GHÉP ẢNH (Collage đợt 1, chốt 20 câu 03/08).
 *
 * ============================================================================================
 * NÓ TRẢ VỀ CÁI GÌ — MỘT `CollageDoc`, KHÔNG PHẢI MỘT PHOTO
 * ============================================================================================
 * Hộp thoại chỉ thu ba quyết định: KHỔ canvas (câu 8) + BỐ CỤC (câu 6) + có RÓT ảnh đang chọn
 * vào ô không (câu 3). `makeCollageDoc` gói chúng thành doc; `store.startCollage(doc)` lo phần
 * còn lại (dựng Photo canvas, chọn, mở tab Cắt) — cùng phân vai với cặp
 * `NewDocumentDialog`/`startBlankCanvas`. Vỏ là `DialogShell` (scrim `bg-ink/30` không blur,
 * tấm nổi, header/chân GHIM, thân cuộn, Escape, bấm-scrim-đóng, tiêu điểm vào-ra, portal).
 * Người gọi GIỮ mounted và chỉ bật/tắt `open`. Ô khổ dùng CHUNG `PresetCard` của hệ với hộp
 * Tài liệu mới và hộp Xuất — một khuôn ô mẫu, học một lần.
 *
 * ============================================================================================
 * «THEO ẢNH ĐẦU TIÊN» LÀ MẶC ĐỊNH, VÀ ENTER LÀ XONG (câu 8)
 * ============================================================================================
 * Người ghép ảnh thường muốn tấm ghép CÙNG KHỔ với lô đang sửa — nên khi thư viện có ảnh, ô
 * «Theo ảnh đầu tiên» được chọn sẵn và Enter tạo ngay: đường nhanh nhất từ «bấm Collage» tới
 * «đang kéo ảnh vào ô» là HAI phím. Ảnh đầu chưa đo được khổ (chưa lượt `/preview` nào) thì rơi
 * về 2048×2560 (4:5 — khổ dọc phổ thông) thay vì chặn cửa bắt chờ meta.
 *
 * Enter nghe ở mức WINDOW (cùng chỗ với Escape): hộp này toàn ô mẫu và một cặp ô số, không có
 * textarea nào cần Enter riêng — gõ khổ xong bấm Enter là đúng nghĩa «gõ xong là tạo».
 *
 * ============================================================================================
 * DESIGN LẠI 05/09 (FEEDBACK vòng 2 §2) — «Ô KHỔ VẪN TO, TRỐNG NHIỀU DƯỚI CỘT TRÁI»
 * ============================================================================================
 * Bản 05/09 sáng là hai cột 248 | phần còn lại: cột trái 6 ô khổ dọc 72px + Rộng×Cao (~330px),
 * cột phải 4 nhóm bố cục (~390px) — ảnh Đại ca khoanh đúng khoảng trống 60–130px dưới cột trái.
 * Đo thật: **672×547** ở cả hai cỡ màn, không cuộn — chiều cao không phải bệnh, bệnh là hai cột
 * không cùng chiều cao và ô khổ 72px cho một câu «đứng hay vuông».
 *
 * Nay là MỘT cột theo đúng bậc «lựa chọn chính → chi tiết → tóm tắt → hành động»:
 *
 *   KHỔ     hai hàng `PresetCard size="stack"` 48px (3 cột, hình tỉ lệ 32px trước nhãn) — bên
 *           phải cùng hàng là Rộng×Cao (160px). Hai thứ cùng cao 104px: không còn khoảng trống.
 *   RÓT ẢNH `SwitchRow` một hàng, chỉ mọc khi có ảnh đang chọn (cùng primitive với mọi công tắc).
 *   BỐ CỤC  bốn nhóm, mỗi nhóm MỘT HÀNG: nhãn nhóm 56px + các `PresetTile` 56px vuông. 9 ô
 *           «Cơ bản» + nhãn = 614px, vừa thân hộp `lg` (640). Ô đang chọn = viền brand-line +
 *           nền tint + hình đổi màu brand — cùng cặp với ô khổ ngay trên và với hộp Xuất.
 *   CHÂN    «1080×1350 px · Hai ô ngang · 2 ô · rót 2 ảnh» + Huỷ / Tạo (Tạo tắt khi ô số trống).
 *
 * Kết quả đo: 672×~560 ở cả hai cỡ — cùng chiều cao bản cũ, nhưng ô bố cục to hơn (56 thay 52),
 * ô khổ thấp đi (48 thay 72) và không còn một pixel trống thừa. KHÔNG gập nhóm nào vào
 * `Disclosure`: 19 mẫu này là bảng chọn CHÍNH của hộp.
 *
 * ============================================================================================
 * DESIGN LẠI 06/09 — BA CỘT ĐÁNH SỐ (lệnh Đại ca kèm bốn ảnh re-design)
 * ============================================================================================
 * LẤY GÌ TỪ ẢNH MẪU — ba ý về KIẾN TRÚC THÔNG TIN, không lấy một giá trị thị giác nào:
 *   1. BA CỘT ĐÁNH SỐ «1 Chọn khổ · 2 Chọn bố cục · 3 Xem trước & thiết lập» (`DialogStep`).
 *      Bản cũ là một cột dọc: khổ, rồi công tắc rót ảnh, rồi bốn hàng bố cục — ba câu hỏi khác
 *      nhau xếp chồng, và người không rành đọc nó như một danh sách chứ không như ba bước.
 *   2. TÊN DƯỚI TỪNG Ô BỐ CỤC (`PresetTile labelBelow`). Đây là ý ĐÁNG GIÁ NHẤT của ảnh mẫu:
 *      19 mini-map câm, muốn biết «Ba ô (1+2)» khác «Ba ô (2+1)» ở đâu thì phải rê chuột từng
 *      cái. Tên dưới ô là thứ mắt đọc được mà không phải hỏi.
 *   3. CỘT BA = XEM TRƯỚC + BẢNG SỐ (Khổ canvas · Bố cục · Số ô · Tỉ lệ khung). Chỗ trống dưới
 *      cột khổ của bản cũ thành câu trả lời «sẽ ra tấm gì», và bốn `StatRow` nói ra những con số
 *      mà dòng tóm tắt ở chân phải nén lại thành một dòng cắt ba chấm.
 *
 * TÊN Ô CẦN CHỖ, nên nhóm bố cục thành TAB (`SegmentedControl`, lõm khi chọn — §Q5) thay vì bốn
 * hàng cùng hiện: 19 ô + tên, bày hết là sáu hàng ~480px; một nhóm một lượt là ba hàng ~240px.
 * Đây KHÔNG phải «giấu setting để hộp thấp đi» (điều §Q12 cấm): bốn nhóm là bốn cách xem CÙNG
 * MỘT lựa chọn, chỉ một ô được chọn, và ô đang chọn luôn có tên ở bảng số cột ba dù đang đứng ở
 * tab nào. Đổi tab KHÔNG đổi lựa chọn.
 *
 * BỎ GÌ CỦA ẢNH MẪU, và vì sao:
 *   · «Spacing» + «Corner radius» ở cột ba. Hai thứ ấy CÓ THẬT trong `CollageDoc` (`gutter`,
 *     `radius`) và đã có thanh chỉnh trong tab Cắt — lệnh Đại ca 03/08 chiều còn chốt hẳn «khe
 *     mặc định phải MỎNG… ai cần khe to đã có thanh Gutter». Dựng một bản sao ở hộp tạo là hai
 *     chỗ chỉnh một thứ (§Q3), và là thêm chức năng chứ không phải «design lại UI».
 *   · Tab «Social / Print / Custom» ở cột một: sáu khổ bày hết trong một cột 240px đã vừa, một
 *     lớp tab ở đó chỉ để giấu bốn dòng — và ô Rộng × Cao rơi sau một tab là GIẤU SETTING thật.
 *   · Icon tròn cạnh tiêu đề, cỡ chữ, độ đậm, màu xanh đặc của ảnh mẫu.
 */
import React from 'react';

import {
  Button, DialogColumn, DialogColumns, DialogPreview, DialogShell, DialogStep, Input, PresetCard,
  PresetTile, RatioGlyph, SegmentedControl, StatRow, SwitchRow, tiLeRutGon,
} from './ui';
import { useT } from '../lib/i18n';
import { makeCollageDoc, shapeThumbPath } from '../lib/collage';
import type { CollageDoc, LayoutPreset } from '../lib/collage';
import { COLLAGE_LAYOUTS, layoutById } from '../lib/layoutCatalog';

export interface CollageSetupDialogProps {
  open: boolean;
  onClose: () => void;
  /**
   * Tạo collage. App nối vào `store.startCollage(doc)`. Đóng hộp thoại là việc của người gọi
   * (hộp tự gọi `onClose` ngay sau `onCreate`, đúng khuôn NewDocumentDialog).
   */
  onCreate: (doc: CollageDoc) => void;
  /**
   * Khổ cho ô «Theo ảnh đầu tiên» — App đưa `meta.w×h` của ảnh ĐẦU TIÊN có meta trong thư
   * viện, hoặc 2048×2560 khi thư viện có ảnh mà chưa tấm nào đo được. `null` = thư viện RỖNG:
   * ô biến mất và mặc định rơi về Feed 4:5.
   */
  firstPhotoSize?: { w: number; h: number } | null;
  /**
   * Ảnh đang chọn ở dải phim, ĐÚNG THỨ TỰ CHỌN (thứ tự quyết định ảnh nào rơi vào ô nào), đã
   * lọc canvas/collage — chỉ ảnh thật mới rót vào ô được. Quyết định bố cục mặc định (count gần
   * n nhất) và công tắc «Rót N ảnh vào ô».
   */
  selectedPhotoIds?: readonly string[];
}

/* Sàn 16px như NewDocumentDialog (dưới đó không dựng nổi). TRẦN thì KHÁC hộp thoại kia, cố ý:
   Blank Canvas render nội dung ở đúng khổ tài liệu nên 8000px là ngưỡng RAM thật; collage thì
   preview từng ô đã tự kẹp qua `cellPreviewSize` (≤1600px/ô) — khổ canvas chỉ là con số hình
   học, không phải khổ bitmap phải giữ. Trần 16384 khớp đúng mức engine kiểm ở `_jobs_post`;
   đặt thấp hơn là «Theo ảnh đầu tiên» nói dối với ảnh studio 5464×8192 (bị kẹp còn 8000 —
   Đại ca bắt được ngay ở bản đầu). */
const MIN_SIDE = 16;
const MAX_SIDE = 16384;

function clampSide(n: number): number {
  if (!Number.isFinite(n)) return MIN_SIDE;
  return Math.max(MIN_SIDE, Math.min(MAX_SIDE, Math.round(n)));
}

/** Khổ dự phòng khi thư viện CÓ ảnh mà chưa tấm nào có meta — 4:5 dọc, đủ nét cho mạng xã hội. */
export const FALLBACK_FIRST_SIZE = { w: 2048, h: 2560 } as const;

interface SizePreset {
  id: string;
  /** Nhãn (khoá i18n) — ô «Theo ảnh đầu tiên» dựng ĐỘNG, không nằm trong bảng này. */
  labelKey: string;
  w: number;
  h: number;
}

/* Câu 8 chốt danh sách GỌN: ba khổ mạng xã hội + hai khổ in lab (300 DPI, cùng phép quy đổi
   `cm/2.54×300` với NewDocumentDialog) + ô tự gõ. Cần thêm khổ thì mở New Document — collage
   không cần chép cả thư viện khổ giấy sang đây. */
const SIZE_PRESETS: readonly SizePreset[] = [
  { id: 'feed', labelKey: 'Feed portrait', w: 1080, h: 1350 },
  { id: 'square', labelKey: 'Square', w: 1080, h: 1080 },
  { id: 'story', labelKey: 'Story', w: 1080, h: 1920 },
  { id: 'p10x15', labelKey: '10×15 cm', w: 1181, h: 1772 },
  { id: 'p20x30', labelKey: '20×30 cm', w: 2362, h: 3543 },
];

/* Bốn nhóm bố cục, thứ tự bày cố định — nhãn nhóm dùng ĐÚNG khoá i18n mà bảng bố cục trong tab
   Cắt đã khai (khối «Collage · canvas + panel» bên `i18n.ts`): một khái niệm một bản dịch. */
const LAYOUT_GROUPS: readonly { id: LayoutPreset['group']; labelKey: string }[] = [
  { id: 'basic', labelKey: 'Basic' },
  { id: 'grid', labelKey: 'Grids' },
  { id: 'feature', labelKey: 'Feature' },
  { id: 'shaped', labelKey: 'Shapes' },
];

/**
 * Bố cục có `count` GẦN N NHẤT — mặc định của bảng chọn khi có n ảnh đang chọn. Hoà thì mẫu
 * đứng TRƯỚC trong kho thắng (strict `<`), nên 2 ảnh ra «Two side by side» chứ không phải một
 * mẫu shaped nào đó cũng 2 ô.
 */
function nearestLayout(n: number): LayoutPreset {
  let best = COLLAGE_LAYOUTS[0];
  for (const layout of COLLAGE_LAYOUTS) {
    if (Math.abs(layout.count - n) < Math.abs(best.count - n)) best = layout;
  }
  return best;
}

/**
 * HÌNH THU NHỎ MỘT BỐ CỤC — SVG thuần, vẽ lại đúng luật hình học của canvas thật:
 * `shapeClipPath` là nguồn duy nhất nói «hình này cắt thế nào», nên mini map ở đây SUY từ cùng
 * bảng shape đó (ellipse/polygon) thay vì tự bịa một bảng thứ hai để rồi lệch. Khe giữa các ô
 * vẽ bằng inset nửa px mỗi phía — đủ để mắt tách ô, không cần chạy cả `cellRect`.
 *
 * `w`/`h` là KHUNG THEO TỈ LỆ KHỔ ĐANG CHỌN (góp ý 03/08), không phải 48×64 cố định: chọn Story
 * thì 19 hình nhỏ cùng vươn cao 9:16, chọn khổ vuông thì cùng vuông — người dùng thấy đúng DÁNG
 * collage sẽ ra. Khung hiển thị đặt bằng CSS `aspect-ratio` + đầy một chiều: hình dọc ăn hết
 * chiều CAO ô, hình ngang ăn hết chiều RỘNG — ô vuông căn giữa lo phần còn lại.
 */
function LayoutThumb({ layout, w, h }: { layout: LayoutPreset; w: number; h: number }): React.ReactElement {
  const inset = 1;
  return (
    /* VỪA TRONG SÂN, KHÔNG TRÀN RA NGOÀI — sửa 07/09, lỗi Boss khoanh ở khổ VUÔNG.
       Bản cũ chọn một chiều để kéo căng: `w >= h ? 'w-full' : 'h-full'`. Với khổ vuông thì
       `w >= h` đúng ⇒ `w-full`, nên hình rộng bằng cả ô mẫu (~100px) và tỉ lệ 1:1 kéo nó cao
       100px trong một sân chỉ cao 48 — hình trào ra ngoài và ĐÈ LÊN chữ tên bố cục. Cùng bệnh
       với mọi khổ ngang thoai thoải (4:3, 3:2): kéo full-width là cao quá sân.
       Nay: cao 100% sân, bề ngang do tỉ lệ quyết, và `max-w-full` kéo lại khi tỉ lệ quá bè
       (banner 3:1) — đúng phép «contain», một luật cho cả 19 bố cục và mọi khổ canvas. */
    <svg
      viewBox={`0 0 ${w} ${h}`}
      style={{ aspectRatio: `${w} / ${h}`, height: '100%' }}
      className="max-h-full max-w-full"
      aria-hidden="true"
    >
      {layout.cells.map((cell, i) => {
        const x = cell.x * w + inset;
        const y = cell.y * h + inset;
        const cw = Math.max(1, cell.w * w - inset * 2);
        const ch = Math.max(1, cell.h * h - inset * 2);
        const key = `${layout.id}-${i}`;
        const fill = 'currentColor';
        /* MỘT nguồn hình cho bản thu nhỏ: `shapeThumbPath` (lib/collage) — cùng công thức với
           `shapeClipPath` đang cắt trên canvas thật, cộng một KHE ĐỌC HÌNH mảnh để cặp nhát
           xiên và cặp tam giác không đọc ra một khối đặc. */
        const d = shapeThumbPath(cell.shape, cw, ch, { x, y });
        return d ? (
          <path key={key} d={d} fill={fill} opacity={0.75} />
        ) : (
          <rect key={key} x={x} y={y} width={cw} height={ch} rx={1.5} fill={fill} opacity={0.75} />
        );
      })}
    </svg>
  );
}

export function CollageSetupDialog({
  open,
  onClose,
  onCreate,
  firstPhotoSize = null,
  selectedPhotoIds = [],
}: CollageSetupDialogProps): React.ReactElement | null {
  const t = useT();

  /* «Theo ảnh đầu tiên» là mặc định KHI CÓ ẢNH (câu 8); thư viện rỗng thì Feed 4:5. */
  const [sizeId, setSizeId] = React.useState<string>(firstPhotoSize ? 'first' : 'feed');
  const [w, setW] = React.useState<number>(firstPhotoSize?.w ?? SIZE_PRESETS[0].w);
  const [h, setH] = React.useState<number>(firstPhotoSize?.h ?? SIZE_PRESETS[0].h);
  const [layoutId, setLayoutId] = React.useState<string>(COLLAGE_LAYOUTS[0].id);
  const [fill, setFill] = React.useState<boolean>(true);
  /* Tab nhóm bố cục đang XEM (06/09). Tách khỏi `layoutId` cố ý: đổi tab là đổi cái đang BÀY,
     không phải cái đang CHỌN. */
  const [groupId, setGroupId] = React.useState<LayoutPreset['group']>(LAYOUT_GROUPS[0].id);

  /* Mở lại là về mặc định TÍNH THEO PHIÊN HIỆN TẠI (ảnh đầu có thể vừa đổi, lô chọn vừa đổi) —
     cùng lẽ với effect reset của NewDocumentDialog, chỉ khác chỗ mặc định là giá trị động. */
  React.useEffect(() => {
    if (!open) return;
    setSizeId(firstPhotoSize ? 'first' : 'feed');
    setW(firstPhotoSize?.w ?? SIZE_PRESETS[0].w);
    setH(firstPhotoSize?.h ?? SIZE_PRESETS[0].h);
    // n ảnh đang chọn → mẫu có count gần n nhất; không chọn gì → mẫu đầu kho (2 cột).
    const mau =
      selectedPhotoIds.length > 0 ? nearestLayout(selectedPhotoIds.length) : COLLAGE_LAYOUTS[0];
    setLayoutId(mau.id);
    /* Tab mở ĐÚNG nhóm chứa mẫu mặc định — mở hộp ra mà ô đang chọn nằm ở một tab khác là một
       lựa chọn vô hình, đúng cái bệnh mà tên-dưới-ô sinh ra để chữa. */
    setGroupId(mau.group);
    setFill(selectedPhotoIds.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chốt mặc định tại LÚC MỞ, không đuổi theo từng đổi selection khi đang mở
  }, [open]);

  /* Khổ THẬT sẽ tạo — ô nào cũng quy về đây, nên nút Tạo và dòng tóm tắt chỉ có MỘT nguồn. */
  const cw = clampSide(
    sizeId === 'first'
      ? (firstPhotoSize?.w ?? FALLBACK_FIRST_SIZE.w)
      : sizeId === 'custom'
        ? w
        : (SIZE_PRESETS.find((p) => p.id === sizeId)?.w ?? w),
  );
  const ch = clampSide(
    sizeId === 'first'
      ? (firstPhotoSize?.h ?? FALLBACK_FIRST_SIZE.h)
      : sizeId === 'custom'
        ? h
        : (SIZE_PRESETS.find((p) => p.id === sizeId)?.h ?? h),
  );
  /* HỢP LỆ THẬT (05/09): ô số đang trống thì Tạo tắt và Enter không tạo — kẹp lặng lẽ về 16px là
     tạo ra một tấm người dùng không hề gõ. */
  const hopLe = sizeId !== 'custom' || (w > 0 && h > 0);

  const create = React.useCallback((): void => {
    if (!hopLe) return;
    const layout = layoutById(layoutId);
    // Thứ tự rót = thứ tự CHỌN ở dải phim (câu 3) — `makeCollageDoc` tự bỏ phần thừa, ô thiếu
    // để rỗng chờ kéo-thả.
    onCreate(makeCollageDoc(layout, { w: cw, h: ch }, fill ? selectedPhotoIds : []));
    onClose();
  }, [hopLe, layoutId, cw, ch, fill, selectedPhotoIds, onCreate, onClose]);

  /* ENTER TẠO (câu 8: «Enter là xong»). Escape là việc của `DialogShell` — nó nghe ở `capture`
     trên `document` và `stopPropagation`, nên listener window này KHÔNG bao giờ thấy Escape.

     Enter NHƯỜNG khi tiêu điểm đang đứng trên một <button>: Enter trên nút vốn đã KÍCH nút đó
     (hành vi trình duyệt), nghe thêm ở window là Huỷ-mà-vẫn-tạo và Tạo-hai-lần. Enter chỉ «là
     xong» từ ô nhập khổ và từ nền hộp thoại. */
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter') {
        const el = event.target instanceof HTMLElement ? event.target : null;
        if (el?.closest('button')) return;
        create();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, create]);

  if (!open) return null;

  const layout = layoutById(layoutId);
  const n = selectedPhotoIds.length;

  /* Khung mini-SVG bố cục theo TỈ LỆ `cw/ch` ĐANG CHỌN (góp ý 03/08) — đổi ô khổ là cả lưới 19
     hình đổi dáng theo, ngay trước mắt. Cạnh dài 44 đơn vị viewBox: giữ `inset` 1 đơn vị của
     LayoutThumb còn nhìn thấy được. Cạnh ngắn kẹp sàn 12: khổ cực dẹt tự gõ (10:1…) không được
     bóp lưới thành sợi chỉ. */
  const THUMB_LONG = 44;
  const thumbW = cw >= ch ? THUMB_LONG : Math.max(12, Math.round((cw / ch) * THUMB_LONG));
  const thumbH = ch >= cw ? THUMB_LONG : Math.max(12, Math.round((ch / cw) * THUMB_LONG));

  /* Dòng tóm tắt: khổ thật · mẫu đang chọn · số ô · (rót N ảnh). Mẫu nói bằng CHỮ vì 19 ô vuông
     không nhãn thì người dùng phím Tab không biết mình đang đứng ở đâu. */
  const tomTat = [
    `${cw}×${ch} px`,
    t(layout.label),
    t('{n} tiles', { n: layout.count }),
    fill && n > 0 ? t('fill {n} photos', { n }) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  /* Nhóm bố cục ĐANG XEM (06/09) — một BỘ LỌC của lưới, không phải một lựa chọn của tài liệu:
     đổi tab KHÔNG đổi bố cục đang chọn, và tên bố cục đang chọn luôn nằm ở bảng số cột ba. */
  const nhomDangXem = LAYOUT_GROUPS.find((g) => g.id === groupId) ?? LAYOUT_GROUPS[0];
  const oBoCuc = COLLAGE_LAYOUTS.filter((l) => l.group === nhomDangXem.id);

  return (
    <DialogShell
      title={t('New Collage')}
      subtitle={t('Pick a size and a layout')}
      onClose={onClose}
      closeLabel={t('Close')}
      /* `xl` (896) — nấc thứ ba của khuôn. Ba cột cần chỗ, và tên dưới mỗi ô bố cục cần ~88px
         mỗi ô; ở nấc `lg` (672) bốn ô một hàng đã hết chỗ cho chữ. */
      width="tao"
      summary={tomTat}
      actions={
        <>
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button variant="primary" disabled={!hopLe} onClick={create}>
            {t('Create')}
          </Button>
        </>
      }
    >
      {/* ==================== THÂN — BA CỘT ĐÁNH SỐ (design lại 06/09, khuôn lại vòng 5) =========
          Khung cột nay là `DialogColumns`/`DialogColumn` của hệ (`ui/DialogParts.tsx`) — cùng
          `@container`, cùng khe 16px và cùng HAI ngưỡng (≥560 hai cột · ≥820 bố cục đủ) với ba
          popup kia. Trước lượt này hộp tự chọn 520/780 và hộp Tài liệu mới chọn 560/820: hai hộp
          anh em gãy cột ở hai bề ngang khác nhau, đúng nghĩa «không đồng bộ».

          Tỉ lệ cột của riêng hộp: khổ 216 · bố cục co giãn (≈332 ở nấc `xl`) · xem trước 264.
          Cột giữa phải là cột RỘNG NHẤT vì nó bày 19 ô có tên; 332 chia ba cột ô = 105px mỗi ô,
          đủ cho «Hai ô cạnh nhau» xuống đúng hai dòng mà không cụt. */}
      <DialogColumns wide="@min-[820px]:grid-cols-[minmax(0,216px)_minmax(0,1fr)_minmax(0,264px)]">
        {/* ---------- 1 · CHỌN KHỔ (câu 8) ----------
            Danh sách DỌC một ô mỗi dòng (ảnh mẫu), không phải lưới thẻ: sáu khổ đọc theo chiều
            dọc nhanh hơn, ô rộng 216px chứa trọn «Theo ảnh đầu 2048×2560» không cắt, và một lưới
            thẻ ở cột 216px chỉ được MỘT cột — tức vẫn là một danh sách, chỉ cao gấp đôi.
            Ô Rộng × Cao đứng NGAY DƯỚI danh sách, luôn thấy — không rơi sau một tab.

            HÌNH TỈ LỆ 14 → 28px (vòng 6, `RatioGlyph size="md"`). Đại ca xem bản 2.7: «hình tỉ lệ
            bên trái tên gần như không thấy» — đúng, một khung 14px cạnh hai dòng chữ 36px cao đọc
            ra là một chấm đầu dòng, và đây là cột mà người dùng SO SÁNH sáu khổ với nhau. Hàng
            KHÔNG cao thêm một pixel: sân 32 vẫn thấp hơn cột chữ 36, `min-h-12` quyết như cũ —
            chỗ ấy vốn là khoảng trắng bên trái tên. */}
        <DialogColumn className="gap-2">
          <DialogStep step={1}>{t('Pick a size')}</DialogStep>
          <div className="flex flex-col gap-2" role="radiogroup" aria-label={t('Image size')}>
            {firstPhotoSize ? (
              <PresetCard
                radio
                size="stack"
                glyph={<RatioGlyph size="md" w={firstPhotoSize.w} h={firstPhotoSize.h} />}
                label={t('Match first photo')}
                caption={`${firstPhotoSize.w}×${firstPhotoSize.h}`}
                selected={sizeId === 'first'}
                onClick={() => setSizeId('first')}
              />
            ) : null}
            {SIZE_PRESETS.map((p) => (
              <PresetCard
                key={p.id}
                radio
                size="stack"
                glyph={<RatioGlyph size="md" w={p.w} h={p.h} />}
                label={t(p.labelKey)}
                caption={`${p.w}×${p.h}`}
                selected={sizeId === p.id}
                onClick={() => setSizeId(p.id)}
              />
            ))}
          </div>
          {/* Ô Rộng×Cao tự gõ — chạm vào là rời ô mẫu (cùng hành vi Photoshop mà
              NewDocumentDialog đã chốt). Chỉ px, không mm/DPI: cần khổ in tính từ cm thì New
              Document là chỗ của nó. */}
          <div className="flex items-end gap-2">
            <label className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-label-lc text-ink-soft">{t('Width')}</span>
              <Input
                mono
                type="number"
                inputMode="numeric"
                min={MIN_SIDE}
                max={MAX_SIDE}
                step={1}
                invalid={sizeId === 'custom' && w <= 0}
                value={(sizeId === 'custom' ? w : cw) || ''}
                onChange={(e) => {
                  setSizeId('custom');
                  // Giữ số THÔ lúc gõ, kẹp lúc Tạo — kẹp từng phím thì gõ «1000» bị chặn ở «100».
                  setW(e.currentTarget.value === '' ? 0 : Number(e.currentTarget.value));
                  setH(sizeId === 'custom' ? h : ch);
                }}
              />
            </label>
            <span className="pb-2 text-mono text-caption text-ink-soft">×</span>
            <label className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-label-lc text-ink-soft">{t('Height')}</span>
              <Input
                mono
                type="number"
                inputMode="numeric"
                min={MIN_SIDE}
                max={MAX_SIDE}
                step={1}
                invalid={sizeId === 'custom' && h <= 0}
                value={(sizeId === 'custom' ? h : ch) || ''}
                onChange={(e) => {
                  setSizeId('custom');
                  setH(e.currentTarget.value === '' ? 0 : Number(e.currentTarget.value));
                  setW(sizeId === 'custom' ? w : cw);
                }}
              />
            </label>
          </div>
      </DialogColumn>

        {/* ---------- 2 · CHỌN BỐ CỤC (câu 6) ----------
            Tab nhóm (`SegmentedControl`, LÕM khi chọn — §Q5) rồi lưới ô bố cục CÓ TÊN TRONG ô.

            BA CỘT, KHÔNG PHẢI BỐN (đổi 06/09 vòng 5). Đại ca: «thumbnail layout đứng tách với
            nhãn nhiều dòng khiến grid rời rạc». Hai bệnh, hai chỗ chữa: tên vào TRONG viền và ô
            cao cố định 100px là việc của `PresetTile labelBelow` (xem chú thích ở đó); còn ở đây
            là bề ngang — bốn cột trong một cột 332px cho mỗi ô 77px, trừ lề còn 61px chữ, tức
            «Hai ô cạnh nhau» rơi xuống BA dòng và bị cắt ở dòng hai. Ba cột cho 105px mỗi ô,
            89px chữ — đúng hai dòng cho mọi tên trong kho. Ba cột × 3 hàng bày trọn nhóm «Cơ
            bản» (9 mẫu) mà không cuộn. */}
        <DialogColumn divider className="gap-2">
          <DialogStep step={2}>{t('Pick a layout')}</DialogStep>
          <SegmentedControl<LayoutPreset['group']>
            size="sm"
            fullWidth
            value={nhomDangXem.id}
            onChange={setGroupId}
            options={LAYOUT_GROUPS.map((g) => ({ value: g.id, label: t(g.labelKey) }))}
          />
          {/* Cùng luật với lưới ô mẫu bên «Tài liệu mới» (`COT.auto`, `ui/PresetCard.tsx`): 19 ô
              bố cục giữ đúng khổ đã cân, và hộp rộng thêm thì thêm CỘT chứ không phình từng ô.
              152 chứ không 160 vì ô ở đây là một mini-map vuông cộng một nhãn hai dòng, hẹp hơn
              thẻ ô mẫu một chút. */}
          <div
            className="grid grid-cols-[repeat(auto-fill,minmax(152px,1fr))] gap-2"
            role="radiogroup"
            aria-label={t('Layout')}
          >
            {oBoCuc.map((l) => (
              <PresetTile
                key={l.id}
                radio
                labelBelow
                label={t(l.label)}
                title={`${t(l.label)} · ${t('{n} tiles', { n: l.count })}`}
                selected={l.id === layoutId}
                onClick={() => setLayoutId(l.id)}
              >
                <LayoutThumb layout={l} w={thumbW} h={thumbH} />
              </PresetTile>
            ))}
          </div>
        </DialogColumn>

        {/* ---------- 3 · XEM TRƯỚC & THIẾT LẬP ----------
            Khung xem trước là `DialogPreview` của hệ (sân 160px trên nền `sunken`), vẽ bằng CHÍNH
            `LayoutThumb` đang vẽ 19 ô nhỏ — một nguồn hình, không phải một bản vẽ thứ hai để rồi
            lệch. Đại ca: «preview nhỏ… preview phải xem được bố cục thật» — khung cũ 128px đứng
            trần trong một cột 240px, ô nhỏ nhất của một bố cục 6 ô ở đó chỉ còn ~40px và cặp
            «Ba ô (1+2)» / «Ba ô (2+1)» nhìn ra y hệt nhau.

            Nấc `lg` (sân 192) chứ `md` như hộp Tài liệu mới, và lý do là phép ĐO chứ không là
            gu: cột 1 của hộp này (sáu ô khổ 48px + cặp ô số) cao ~490px và là cột QUYẾT ĐỊNH
            chiều cao hộp, nên 32px thêm cho khung xem trước KHÔNG làm hộp cao thêm một pixel nào
            — nó chỉ lấy lại 32px vốn đang là khoảng trống dưới cột ba.

            Rồi bốn `StatRow`: bốn con số mà dòng tóm tắt ở chân phải nén thành một dòng cắt ba
            chấm. Công tắc rót ảnh đứng đây vì nó nói về NỘI DUNG của tấm đang xem trước. */}
        {/* `spanMid`: ở ngưỡng HAI cột (560–819px, tức khi Boss phóng giao diện bằng Shift+Cộng)
            cột thứ ba này rơi xuống hàng hai ô một và để lại một khoảng trống bằng cả chiều cao
            bảng bố cục bên phải. Chiếm cả hàng thì nó thành một dải ngang dưới hai cột kia — xem
            docstring `spanMid` trong `ui/DialogParts.tsx`. */}
        <DialogColumn divider spanMid className="gap-2">
          <DialogStep step={3}>{t('Preview & settings')}</DialogStep>
          <DialogPreview
            size="lg"
            w={cw}
            h={ch}
            frameStyle={{ background: 'var(--color-surface)' }}
            className="text-ink-mute"
          >
            <LayoutThumb layout={layout} w={thumbW} h={thumbH} />
          </DialogPreview>
          <div className="flex flex-col">
            <StatRow label={t('Canvas size')} value={`${cw} \u00d7 ${ch} px`} mono />
            <StatRow label={t('Layout')} value={t(layout.label)} />
            <StatRow label={t('Tiles')} value={String(layout.count)} mono />
            <StatRow label={t('Aspect ratio')} value={tiLeRutGon(cw, ch)} mono />
          </div>
          {/* Công tắc rót ảnh: cùng `SwitchRow` với mọi hàng công tắc khác của app; chỉ mọc khi
              có ảnh đang chọn — một công tắc không có tác dụng là một công tắc dạy người dùng bỏ
              qua mọi công tắc. */}
          {n > 0 ? (
            <SwitchRow
              label={t('Fill the {n} selected photos into the tiles', { n })}
              on={fill}
              onToggle={() => setFill((v) => !v)}
              className="px-0"
            />
          ) : null}
        </DialogColumn>
      </DialogColumns>
    </DialogShell>
  );
}
