/**
 * NEW DOCUMENT — the dialog that creates a BLANK CANVAS.
 *
 * ============================================================================================
 * NÓ TẠO RA CÁI GÌ — MỘT `Photo` KHÔNG CÓ PATH
 * ============================================================================================
 * Toàn bộ độ khó của Blank Canvas KHÔNG nằm ở hộp thoại này — nó nằm ở chỗ thứ hộp thoại tạo ra
 * là một `Photo` KHÔNG có file trên đĩa (`kind: 'canvas'`, `path: ''`). Bất biến xuyên suốt của
 * app là `Photo.id === Photo.path === file trên đĩa`, và mọi endpoint engine (`/preview`
 * `/analyze` `/landmarks` `/matte` `/thumb` `/jobs`) đều `imread` từ `path`. Canvas né tất cả:
 * app tự dựng+hiển thị (đường HYBRID như tab Design), engine chỉ ghép lúc XUẤT.
 *
 * Hộp thoại chỉ thu ba thứ và trả về một `CanvasSpec`: KHỔ (px) + NỀN. `store.startBlankCanvas`
 * lo phần còn lại (dựng Photo, chọn, mở tab Design).
 *
 * ============================================================================================
 * PHẠM VI: PX/MM/INCH + Ô DPI + PRESET + NỀN. VẪN CHƯA CÓ HỒ SƠ MÀU.
 * ============================================================================================
 * H1 (đợt 2) thêm đơn vị mm/inch + ô DPI (mặc định 300 — chuẩn lab ảnh): người quen đặt in gõ
 * thẳng "10 × 15" ở mm thay vì tự nhân 300/25,4 ngoài máy tính bỏ túi. DPI chỉ là PHÉP NHÂN Ở
 * LỐI VÀO — mọi thứ sau ô nhập vẫn quy hết về PIXEL (`CanvasSpec` không đổi, engine lẫn trình
 * duyệt chỉ hiểu px), và dòng tóm tắt ở chân hộp nói to kết quả phép nhân để không ai bị bất
 * ngờ lúc bấm Tạo. Hồ sơ màu vẫn LOẠI theo câu C.2 ("hứa mà không giữ được thì tệ hơn không
 * có" — cả engine đang làm việc ở sRGB ngầm).
 *
 * ============================================================================================
 * VỎ LÀ `DialogShell` — KHÔNG VIẾT CƠ CHẾ NỔI THỨ HAI (05/09)
 * ============================================================================================
 * Scrim `bg-ink/30` KHÔNG blur (luật T11 — người đang chọn khổ cần thấy thư viện phía sau), tấm
 * nổi, header GHIM, thân CUỘN, chân GHIM, Escape, bấm-scrim-đóng, tiêu điểm vào-ra, portal. Người
 * gọi GIỮ component mounted và chỉ bật/tắt `open`.
 *
 * ============================================================================================
 * LAYOUT — title and purpose → main choice → detailed settings → summary → action
 * ============================================================================================
 *   HEAD     «New Document» + subtitle «Pick a size, then a background» — the purpose in one line.
 *   LIBRARY  the ready-made sizes, `PresetCard size="card"` (104px, `RatioGlyph size="lg"` = a 44px
 *            ratio shape above the label and the mono size line) in `PresetGrid cols="auto"`, one
 *            group per heading; the selected tile = brand-line border + tint fill + ✓, the same
 *            pattern as the Collage and Export dialogs.
 *   RIGHT    detailed settings = Width×Height · px/mm/in (+DPI) · orientation · «Save this size» ·
 *            Background, under a live preview (true ratio, painted with the chosen background).
 *   FOOT     the summary «1080×1350 px · white background» (the standard `DialogShell` footer) +
 *            Cancel / Create. Create is DISABLED while Width or Height is empty — the primary button
 *            follows real validity and never clamps silently to 16px.
 *
 * All 13 sizes stay visible; none is moved into an «Advanced» section. The library column has its
 * own height cap and scrolls (see the column's comment below).
 *
 * VÌ SAO `@container` CHỨ KHÔNG `md:` — app phóng UI bằng CSS `zoom` (xem `index.css`), mà media
 * query `min-width` đo VIEWPORT THẬT chứ không đo bề ngang logic sau khi zoom. Ở zoom 1.5 trên
 * cửa sổ 1024px, `md:` vẫn tưởng đang rộng 1024 trong khi hộp chỉ còn ~660px logic → hai cột bị
 * bóp nát. Truy vấn theo CONTAINER đo chính bề ngang của thân hộp nên đúng ở mọi mức zoom.
 *
 * ============================================================================================
 * DESIGN LẠI 06/09 — RÃNH PHÂN LOẠI + XEM TRƯỚC BIẾT NÓI (lệnh Đại ca kèm bốn ảnh re-design)
 * ============================================================================================
 * Nguyên văn: «design lại cho 4 pop-up… tôi gửi bạn 4 ảnh re-design demo, tôi thích UX/UI đó…
 * tuy nhiên về font và size chữ có thể sẽ khác với rules UX/UI hiện tại, nên cần được làm lại
 * theo đúng rule của app hiện tại, chứ không xem ảnh tôi gửi là quy tắc UI 100 %.»
 *
 * LẤY GÌ TỪ ẢNH MẪU — đúng ba ý về KIẾN TRÚC THÔNG TIN:
 *   1. RÃNH PHÂN LOẠI Ở CỘT TRÁI (Mạng xã hội · Khổ in · Ảnh thẻ · Của bạn) thay cho việc đổ cả
 *      bốn nhóm thành MỘT cột dài. Bản cũ bày 14 ô trong một cột phải cuộn ở cửa sổ thấp; nay
 *      mỗi lượt chỉ bày một nhóm ≤ 6 ô, tức LƯỚI KHÔNG BAO GIỜ QUÁ HAI HÀNG và cột trái hết cuộn.
 *   2. XEM TRƯỚC BIẾT NÓI: khung 80px cũ chỉ nói dáng; nay dưới nó là số đo thật và TỈ LỆ RÚT
 *      GỌN («1080 × 1350 px», «4:5 · Đứng»). Ảnh mẫu ghi «9:16 (Portrait)» dưới một khổ 1080×1350
 *      — sai, 1080×1350 là 4:5; ở đây tỉ lệ được TÍNH chứ không chép từ ảnh.
 *   3. Three columns (rail · grid · settings), so the dialog uses the `tao` width (1080, see
 *      `max-w-dialog-tao` in `index.css`) — one of the shell's widths, never a hand-typed
 *      `max-w-[Npx]`. Wider but LOWER: on a 1024×700 screen height is what runs out, not width.
 *
 * BỎ GÌ CỦA ẢNH MẪU, và vì sao:
 *   · ~~Dòng mô tả dưới mỗi mục rãnh~~ — LẤY LẠI Ở VÒNG 6. Lý do bỏ ở vòng 5 là đúng nhưng nó là
 *     lý do của một CHỖ CHỨA, không phải của cái chữ: `caption` của `PresetCard` là token MONO
 *     dành cho SỐ ĐO (§1.2), nên nhét một câu vào đó là mượn sai vai. Vòng 6 Đại ca chỉ thẳng vào
 *     rãnh («design TO RÕ giống demo»), nên mục rãnh có dáng riêng `size="rail"` với đúng một vai
 *     văn xuôi (`note`, `text-caption text-ink-soft`) — câu quay lại mà không token nào bị mượn.
 *   · Icon tròn cạnh tiêu đề hộp — prop `icon` đã gỡ hẳn khỏi vỏ 05/09 (§H).
 *   · Cỡ chữ, mặt chữ, độ đậm, bo góc, màu xanh đặc của ảnh mẫu — thang chín token + `LOP_MAU_*`.
 *   · «Advanced options» gập ở cuối cột phải: hộp này không có gì để giấu, và §Q12 cấm đẩy
 *     setting vào Nâng cao cho hộp thấp đi.
 */
import React from 'react';
import { Contact, Printer, Smartphone, Star } from 'lucide-react';

import {
  Button, DialogColumn, DialogColumns, DialogHeading, DialogPreview, DialogShell, Input, PresetCard,
  PresetGrid, RatioGlyph, SegmentedControl, tiLeRutGon,
} from './ui';
import { ColorPickerPopover } from './ColorPickerPopover';
import { cn } from './ui/cn';
import { useT } from '../lib/i18n';
import type { CanvasBackground, CanvasSpec } from '../lib/types';

export interface NewDocumentDialogProps {
  open: boolean;
  onClose: () => void;
  /**
   * Tạo canvas. App nối vào `store.startBlankCanvas(spec)`. Đóng hộp thoại là việc của người gọi
   * (thường gọi `onClose` ngay sau) — hộp thoại không tự quyết định vòng đời của chính nó.
   */
  onCreate: (spec: CanvasSpec) => void;
  /**
   * Khổ ảnh ĐANG MỞ, nếu có — cho preset "Bằng ảnh đang mở" (C.6 ⇒ (c) rơi về (a)): người ta
   * thường mở khung trống để làm thứ đi kèm ảnh đang làm. Thiếu thì preset đó không hiện.
   */
  currentPhotoSize?: { w: number; h: number } | null;
}

/* Giới hạn khổ: dưới 16px thì không dựng nổi, trên 8000px thì một `<div>` nền + design layer bắt
   đầu ăn RAM thật khi zoom — và export sau này cũng phải dựng ở khổ đó. Kẹp cả hai đầu. */
const MIN_SIDE = 16;
const MAX_SIDE = 8000;

type PresetId = string;

interface PresetDef {
  id: PresetId;
  /** Nhãn (khoá i18n). */
  labelKey: string;
  /** Khổ px ở CHIỀU ĐỨNG (dài hơn hoặc bằng rộng) — orientation lo phần xoay ngang. */
  w: number;
  h: number;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * KHỔ DỰNG SẴN — H1: *"THÊM TẤT CẢ — khổ in ảnh · ảnh thẻ · khổ mạng xã hội khác · tự nhập rồi
 * LƯU thành khổ riêng"*.
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * MỌI KHỔ IN QUY RA PIXEL Ở 300 DPI, và con số đó phải nói ra chứ không giấu: một canvas
 * 10×15 cm chỉ có nghĩa khi kèm mật độ điểm ảnh. 300 DPI là chuẩn lab ảnh (Đại ca in ở lab),
 * và phép quy đổi là `cm / 2.54 × 300`:
 *
 *     10×15 cm → 1181×1772      13×18 cm → 1535×2126      20×30 cm → 2362×3543
 *     30×45 cm → 3543×5315      3×4  cm →  354× 472       4×6  cm →  472× 709
 *
 * `A4` giữ nguyên 2480×3508 (đã có từ trước, cũng là 300 DPI của 21×29,7 cm).
 *
 * KHỔ MẠNG XÃ HỘI lấy theo khổ mà nền tảng ĐANG nhận ở bản đầy đủ, không lấy khổ hiển thị:
 *     bìa Facebook 1640×924 (tỉ lệ 205:117 — nền tảng cắt khác nhau ở máy tính và điện thoại,
 *     nên đây là khổ an toàn nhất), banner web 1920×640 (3:1), thumbnail ngang 1280×720 (16:9).
 *
 * XẾP THEO NHÓM chứ không đổ chung một lưới: 13 khổ trong một lưới 3 cột là 5 hàng chip không
 * ai đọc được. Ba tiêu đề nhóm biến nó thành ba danh sách ngắn — và tiêu đề cũng nói luôn "khổ
 * này để làm gì", thứ mà `1535×2126` tự nó không nói.
 */
interface PresetGroup {
  /** Khoá của mục trong rãnh phân loại — cũng là state «đang xem nhóm nào». */
  id: string;
  /** Nhãn NGẮN cho rãnh trái (ô 168px không chứa nổi «Khổ in · 300 DPI»). */
  shortKey: string;
  /** Nhãn ĐẦY ĐỦ làm tiêu đề lưới giữa — chỗ duy nhất nói ra «300 DPI». */
  labelKey: string;
  /**
   * DÒNG MÔ TẢ dưới nhãn rãnh («Feed · story · banner»). Vòng 5 bỏ dòng này của ảnh mẫu vì chỗ
   * duy nhất còn trống lúc ấy là `caption` MONO của `PresetCard` — mượn token số đo cho một câu.
   * Vòng 6 mục rãnh có dáng riêng (`size="rail"`) với đúng một vai văn xuôi (`note`), nên câu
   * quay lại mà không mượn gì. Giữ NGẮN: nó cũng phải sống trong một ô 184px.
   */
  noteKey: string;
  icon: React.ReactNode;
  items: readonly PresetDef[];
}

const PRESET_GROUPS: readonly PresetGroup[] = [
  {
    id: 'social',
    shortKey: 'Social',
    labelKey: 'Social',
    noteKey: 'Feed · story',
    icon: <Smartphone />,
    items: [
      { id: 'feed', labelKey: 'Feed portrait', w: 1080, h: 1350 },
      { id: 'square', labelKey: 'Square', w: 1080, h: 1080 },
      { id: 'story', labelKey: 'Story', w: 1080, h: 1920 },
      { id: 'fbcover', labelKey: 'Facebook cover', w: 1640, h: 924 },
      { id: 'banner', labelKey: 'Web banner', w: 1920, h: 640 },
      { id: 'thumb', labelKey: 'Thumbnail', w: 1280, h: 720 },
    ],
  },
  {
    id: 'print',
    shortKey: 'Print',
    labelKey: 'Print · 300 DPI',
    noteKey: 'Prints & design',
    icon: <Printer />,
    items: [
      { id: 'p10x15', labelKey: '10×15 cm', w: 1181, h: 1772 },
      { id: 'p13x18', labelKey: '13×18 cm', w: 1535, h: 2126 },
      { id: 'p20x30', labelKey: '20×30 cm', w: 2362, h: 3543 },
      { id: 'p30x45', labelKey: '30×45 cm', w: 3543, h: 5315 },
      { id: 'a4', labelKey: 'Print A4', w: 2480, h: 3508 },
    ],
  },
  {
    id: 'idphoto',
    shortKey: 'ID photo',
    labelKey: 'ID photo · 300 DPI',
    noteKey: 'Official documents',
    icon: <Contact />,
    items: [
      { id: 'id3x4', labelKey: '3×4 cm', w: 354, h: 472 },
      { id: 'id4x6', labelKey: '4×6 cm', w: 472, h: 709 },
    ],
  },
];

const DEFAULT_PRESET = PRESET_GROUPS[0].items[0]; // 4:5 (C.6)

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   KHỔ RIÊNG NGƯỜI DÙNG TỰ LƯU — H1, vế cuối
   ═══════════════════════════════════════════════════════════════════════════════════════════
   Ở localStorage, cùng lẽ với khuôn tên file và lựa chọn ngôn ngữ: đây là thói quen của MÁY
   này, không phải thuộc tính của một tài liệu. Không đi vào preset ảnh, không vào undo.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

const CUSTOM_KEY = 'retouch.canvasPresets';
/** Trần 12: đây là một lưới chip trong hộp thoại, không phải một thư viện khổ giấy. */
const MAX_CUSTOM = 12;

interface CustomPreset {
  id: string;
  w: number;
  h: number;
}

function loadCustomPresets(): CustomPreset[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as CustomPreset[];
    return Array.isArray(list)
      ? list.filter((x) => x && typeof x.id === 'string' && Number.isFinite(x.w) && Number.isFinite(x.h))
      : [];
  } catch {
    /* localStorage bị cấm hoặc JSON hỏng — mất khổ đã lưu, không mất hộp thoại. */
    return [];
  }
}

function writeCustomPresets(list: CustomPreset[]): void {
  try {
    window.localStorage.setItem(CUSTOM_KEY, JSON.stringify(list));
  } catch {
    /* như trên */
  }
}

function clampSide(n: number): number {
  if (!Number.isFinite(n)) return MIN_SIDE;
  return Math.max(MIN_SIDE, Math.min(MAX_SIDE, Math.round(n)));
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   ĐƠN VỊ + DPI — H1, vế "ô DPI"
   ═══════════════════════════════════════════════════════════════════════════════════════════
   Người đặt in nghĩ bằng mm/cm, không bằng pixel. Cho gõ ở mm/inch rồi app tự nhân qua DPI:
   px = mm ÷ 25,4 × DPI (hoặc inch × DPI). DPI mặc định 300 — cùng con số mà cả nhóm khổ in
   dựng sẵn phía trên đã dùng, nên gõ tay "10 × 15 mm→cm" ra đúng số với chip «10×15 cm».
   Ô DPI chỉ hiện khi đơn vị là mm/inch: ở px nó không nhân vào đâu cả, hiện ra chỉ gây hỏi. */

type SizeUnit = 'px' | 'mm' | 'in';

const DEFAULT_DPI = 300;
/* 36–1200: dưới 36 là in báo tường, trên 1200 thì 10×15 cm đã vượt trần 8000px của canvas. */
const MIN_DPI = 36;
const MAX_DPI = 1200;

function clampDpi(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_DPI;
  return Math.max(MIN_DPI, Math.min(MAX_DPI, Math.round(n)));
}

/** Giá trị Ở ĐƠN VỊ ĐANG CHỌN → pixel (chưa kẹp — clampSide lo ở lối ra). */
function toPx(v: number, unit: SizeUnit, dpi: number): number {
  if (unit === 'mm') return (v / 25.4) * dpi;
  if (unit === 'in') return v * dpi;
  return v;
}

/** Pixel → đơn vị đang chọn, làm tròn vừa đủ đọc (mm: 0,1 — inch: 0,01). */
function fromPx(px: number, unit: SizeUnit, dpi: number): number {
  if (unit === 'mm') return Math.round((px / dpi) * 25.4 * 10) / 10;
  if (unit === 'in') return Math.round((px / dpi) * 100) / 100;
  return Math.round(px);
}

/**
 * TÔ NỀN CHO KHUNG XEM TRƯỚC — chỉ trả về `style`, khung là `<DialogPreview>` của hệ (06/09
 * vòng 5; trước đây hộp này tự vẽ lấy một khung 72px trong sân 80px).
 *
 * Màu tô là MÀU CỦA TÀI LIỆU, không phải màu giao diện, nên viết thẳng: trắng là `#fff` kể cả ở
 * chế độ tối — `bg-surface` ở dark là xám than, nói dối về tấm canvas sắp tạo. Ô bàn cờ 8px cho
 * nền trong suốt là quy ước mọi trình sửa ảnh dùng, không phải một hình trang trí.
 */
function toNen(background: CanvasBackground): React.CSSProperties {
  if (background.type === 'transparent') {
    return {
      backgroundImage:
        'linear-gradient(45deg, #c8c8c8 25%, transparent 25%, transparent 75%, #c8c8c8 75%), ' +
        'linear-gradient(45deg, #c8c8c8 25%, #fff 25%, #fff 75%, #c8c8c8 75%)',
      backgroundSize: '8px 8px',
      backgroundPosition: '0 0, 4px 4px',
    };
  }
  return { background: background.type === 'color' ? background.color : '#fff' };
}

export function NewDocumentDialog({
  open,
  onClose,
  onCreate,
  currentPhotoSize = null,
}: NewDocumentDialogProps): React.ReactElement | null {
  const t = useT();

  const [presetId, setPresetId] = React.useState<PresetId>(DEFAULT_PRESET.id);
  /* `w`/`h` giữ số Ở ĐƠN VỊ ĐANG CHỌN (px thì là px, mm thì là mm) — người dùng gõ gì thấy nấy.
     Chỉ lúc so trùng / lưu / Tạo mới nhân qua DPI về px. */
  const [w, setW] = React.useState<number>(DEFAULT_PRESET.w);
  const [h, setH] = React.useState<number>(DEFAULT_PRESET.h);
  const [unit, setUnit] = React.useState<SizeUnit>('px');
  const [dpi, setDpi] = React.useState<number>(DEFAULT_DPI);
  const [bgKind, setBgKind] = React.useState<CanvasBackground['type']>('white');
  const [color, setColor] = React.useState<string>('#4f46e5');
  const [custom, setCustom] = React.useState<CustomPreset[]>(() => loadCustomPresets());
  /* ═══════════════════════════════════════════════════════════════════════════════════════════
     RÃNH TRÁI = MỤC LỤC CỦA THƯ VIỆN, KHÔNG PHẢI BỘ LỌC (đổi 06/09 vòng 5)
     ═══════════════════════════════════════════════════════════════════════════════════════════
     Bản vòng 4 để rãnh LỌC lưới giữa: mỗi lượt chỉ bày một nhóm. Nó chữa được cuộn, nhưng đẻ ra
     đúng thứ Đại ca khoanh ở bản 2.6 — «thân popup để một VÙNG TRỐNG LỚN»: nhóm «Ảnh thẻ» có 2 ô
     (một hàng, 96px) đứng cạnh một cột phải cao ~400px, tức 300px trống mà không cách nào lấp,
     vì chiều cao cột giữa BIẾN THIÊN theo nhóm còn chiều cao hộp thì không.

     Nay lưới giữa bày HẾT bốn nhóm nối nhau và tự cuộn trong một trần cố định; rãnh là MỤC LỤC:
     bấm một mục thì cuộn tới đầu mục ấy, và mục đang sáng là mục đang ở đầu tầm nhìn. Cột giữa
     vì thế LUÔN đầy (13 khổ = 8 hàng thẻ, cao hơn trần), không nhóm nào đẻ ra một cái hố, và
     không khổ nào bị giấu sau một lượt bấm nữa. Đây cũng đúng ảnh mẫu D3: rãnh bên trái + một
     thư viện cuộn bày cả «Social», «Print» và «ID Photo» một lượt.

     `catId` do đó không còn là state của TÀI LIỆU (nó chưa từng là) mà là state của TẦM NHÌN. */
  const [catId, setCatId] = React.useState<string>(PRESET_GROUPS[0].id);
  const thuVienRef = React.useRef<HTMLDivElement | null>(null);
  const dauMucRef = React.useRef<Record<string, HTMLDivElement | null>>({});

  /* Mở lại hộp thoại là về mặc định sạch — người dùng vừa tạo một canvas 9:16 nền đen không có
     nghĩa lần sau họ muốn y hệt; New Document của Photoshop cũng mở lại ở preset gần nhất chứ
     không giữ lựa chọn nền. Reset khi `open` bật lên. */
  React.useEffect(() => {
    if (!open) return;
    setPresetId(DEFAULT_PRESET.id);
    setW(DEFAULT_PRESET.w);
    setH(DEFAULT_PRESET.h);
    setUnit('px');
    setDpi(DEFAULT_DPI);
    setBgKind('white');
    setCatId(PRESET_GROUPS[0].id);
  }, [open]);

  /* Escape, bấm-scrim-đóng và tiêu điểm là việc của `DialogShell` từ 05/09. Hộp này không có
     phím tắt riêng nào khác (khác hộp Collage: bên đó Enter = Tạo). */

  if (!open) return null;

  /* Nhóm cuối cùng dựng ĐỘNG: "Bằng ảnh đang mở" chỉ có khi đang mở một ảnh thật, còn khổ tự lưu
     thì đến từ localStorage. Cả hai đứng chung một nhóm "Của bạn" vì cùng một tính chất: chúng
     phụ thuộc phiên làm việc này, không phải một hằng số của app. */
  const mine: PresetDef[] = [
    ...(currentPhotoSize
      ? [
          {
            id: 'match',
            labelKey: 'Match photo',
            w: clampSide(currentPhotoSize.w),
            h: clampSide(currentPhotoSize.h),
          },
        ]
      : []),
    ...custom.map((c) => ({
      id: c.id,
      labelKey: `${c.w}×${c.h}`,
      w: c.w,
      h: c.h,
    })),
  ];

  /* Nhóm «Của bạn» ở LẠI RÃNH kể cả khi rỗng (06/09) — ảnh mẫu có mục «Custom · Set your own
     size» thường trực, và một rãnh bốn mục lúc có lúc ba là một rãnh nhảy chỗ. Rỗng thì lưới
     giữa in một câu chỉ đường thay vì một khoảng trắng. */
  const groups: PresetGroup[] = [
    ...PRESET_GROUPS,
    { id: 'mine', shortKey: 'Yours', labelKey: 'Yours', noteKey: 'Sizes you saved', icon: <Star />, items: mine },
  ];
  /* CUỘN THƯ VIỆN TỚI ĐẦU MỘT NHÓM. Cộng dồn hiệu hai `getBoundingClientRect().top` chứ không
     dùng `scrollIntoView`: cái kia cuộn MỌI tổ tiên cuộn được, kể cả thân hộp và cả trang phía
     sau — đúng cách một hộp thoại tự nhảy chỗ trước mắt người dùng. `offsetTop` cũng không dùng
     được: `offsetParent` của đầu mục là tấm hộp (`position: relative` gần nhất), không phải
     thư viện, nên số nó trả về lệch đúng bằng phần đầu hộp. */
  const cuonToi = (id: string): void => {
    const lib = thuVienRef.current;
    const head = dauMucRef.current[id];
    if (!lib || !head) return;
    lib.scrollTop += head.getBoundingClientRect().top - lib.getBoundingClientRect().top;
  };

  const nhayToi = (id: string): void => {
    setCatId(id);
    cuonToi(id);
  };

  /* Mục đang sáng = đầu mục CUỐI CÙNG còn nằm trên mốc «đầu tầm nhìn + 8px». Đọc trong lúc cuộn
     chứ không qua IntersectionObserver: một observer cho bốn mốc là bốn callback bất đồng bộ và
     một hàng đợi nữa để giữ thứ tự, cho đúng một con số mà bốn phép đo đồng bộ đã trả lời. */
  const theoCuon = (): void => {
    const lib = thuVienRef.current;
    if (!lib) return;
    const moc = lib.getBoundingClientRect().top + 8;
    let dang = groups[0].id;
    for (const g of groups) {
      const el = dauMucRef.current[g.id];
      if (el && el.getBoundingClientRect().top <= moc) dang = g.id;
    }
    if (dang !== catId) setCatId(dang);
  };

  const applyPreset = (p: PresetDef): void => {
    setPresetId(p.id);
    setW(p.w);
    setH(p.h);
    // Chip nào cũng ĐỊNH NGHĨA bằng px — về px để ô nhập hiện đúng con số in trên chip.
    setUnit('px');
  };

  const cDpi = clampDpi(dpi);

  /* Đổi đơn vị GIỮ NGUYÊN KHỔ THẬT: 1080 px @300 DPI thành 91,4 mm, không thành "1080 mm".
     Người dùng bấm mm chỉ để XEM khổ đang chọn ra giấy bao nhiêu — không phải để bị đổi khổ. */
  const changeUnit = (next: SizeUnit): void => {
    if (next === unit) return;
    setW(fromPx(toPx(w, unit, cDpi), next, cDpi));
    setH(fromPx(toPx(h, unit, cDpi), next, cDpi));
    setUnit(next);
  };

  /* Khổ đang gõ đã nằm trong danh sách chưa — quyết định nút "Lưu khổ này" có bấm được không.
     So cả khổ dựng sẵn: lưu lại 1080×1350 thành "khổ riêng" là một chip trùng lặp vô nghĩa.
     So SAU KHI quy về px: gõ "30 × 40 mm" @300 DPI ra đúng 354×472 của chip «3×4 cm» — so px
     mới bắt được ca trùng đó, so số thô 30/40 thì không. */
  const cw = clampSide(toPx(w, unit, cDpi));
  const ch = clampSide(toPx(h, unit, cDpi));
  /* HỢP LỆ THẬT: ô Rộng/Cao đang trống (0) thì nút Tạo TẮT — kẹp lặng lẽ về 16px là tạo ra một
     tấm 16×1350 mà người dùng không hề gõ. Quá trần thì vẫn kẹp (8000 là trần RAM, không phải
     lỗi của người gõ) và dòng tóm tắt nói ra con số đã kẹp. */
  const hopLe = w > 0 && h > 0;
  const alreadyKnown =
    groups.some((g) => g.items.some((p) => p.w === cw && p.h === ch)) ||
    custom.some((c) => c.w === cw && c.h === ch);

  const saveCurrentSize = (): void => {
    if (alreadyKnown || !hopLe) return;
    const next = [...custom, { id: `u${Date.now().toString(36)}`, w: cw, h: ch }].slice(-MAX_CUSTOM);
    writeCustomPresets(next);
    setCustom(next);
    setPresetId(next[next.length - 1].id);
    /* Nhảy tới «Của bạn»: ô vừa lưu phải THẤY ĐƯỢC ngay — lưu một khổ rồi không thấy nó đâu là
       một nút không có phản hồi. Cuộn đợi một khung hình vì thẻ mới chưa vào DOM lúc này. */
    setCatId('mine');
    window.requestAnimationFrame(() => cuonToi('mine'));
  };

  const dropCustom = (id: string): void => {
    const next = custom.filter((c) => c.id !== id);
    writeCustomPresets(next);
    setCustom(next);
  };

  /* Gõ vào ô khổ = rời preset (Photoshop cũng chuyển về "Custom" ngay khi chạm ô Width/Height).
     Giữ số THÔ trong lúc gõ, chỉ kẹp lúc TẠO — kẹp từng phím thì gõ "1000" bị chặn ở "100" đầu. */
  const onEditW = (raw: string): void => {
    setPresetId('custom');
    setW(raw === '' ? 0 : Number(raw));
  };
  const onEditH = (raw: string): void => {
    setPresetId('custom');
    setH(raw === '' ? 0 : Number(raw));
  };

  const swapOrientation = (): void => {
    setW(h);
    setH(w);
    // Xoay MỘT preset không phá tính "preset" của nó (4:5 xoay vẫn là một khổ dựng sẵn), nhưng
    // để đơn giản coi như tuỳ ý — nhãn preset vẫn còn ở chip, người dùng bấm lại là về đúng khổ.
    if (presetId !== 'square' && presetId !== 'custom') setPresetId('custom');
  };

  const background: CanvasBackground =
    bgKind === 'color' ? { type: 'color', color } : { type: bgKind };

  const create = (): void => {
    if (!hopLe) return;
    // `cw`/`ch` đã quy về px qua DPI và kẹp trần/sàn — gõ ở mm/inch cũng ra canvas px đúng.
    onCreate({ w: cw, h: ch, background });
    onClose();
  };

  /* Dòng tóm tắt ở chân: KHỔ THẬT sẽ tạo (ở px nó cũng xác nhận cú kẹp trần/sàn 16…8000) + nền. */
  const tomTat = [
    `${cw}×${ch} px`,
    bgKind === 'white'
      ? t('white background')
      : bgKind === 'transparent'
        ? t('transparent background')
        : t('background {hex}', { hex: color }),
  ].join(' · ');

  return (
    <DialogShell
      title={t('New Document')}
      subtitle={t('Pick a size, then a background')}
      onClose={onClose}
      closeLabel={t('Close')}
      /* `tao` (1080) — a shell width, not a hand-typed one. Three columns need the room, and on a
         1024×700 screen height is the scarce side. Why 1080: `max-w-dialog-tao` in `index.css`. */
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
      {/* ==================== THÂN — BA CỘT (design lại 06/09 vòng 5) ====================
          Khung cột là `DialogColumns`/`DialogColumn` của hệ (`ui/DialogParts.tsx`): `@container`,
          khe 16px và HAI ngưỡng của cả bốn popup (≥560 hai cột · ≥820 bố cục đủ). Tỉ lệ cột là
          việc của riêng hộp này: rãnh 200 · thư viện co giãn (≈ 324 ở nấc `xl`) · thiết lập 288.
          RÃNH 168 → 200 (vòng 6): mục rãnh nay là icon 20 + hai dòng chữ, và ô chữ còn 124px sau
          icon 20 + khe 10 + lề 24 + dấu ✓ 22 — đo bằng cách CHỤP rồi đọc, không ước: ở 184px dòng
          «Feed · story · banner» bị cắt ba chấm, tức chữ có mà không đọc được. 32px lấy của thư
          viện: ô mẫu ở đó rộng (324 − 8)/2 = 158px, vẫn thừa cho hình 44 + nhãn dài nhất;
          cột phải 288 (trước 240) vì khung xem trước nay là một SÂN 160px, và một sân 160 trong
          một cột 240 lại thành đúng cái «control lớn nhưng preview nhỏ» đang phải chữa. */}
      <DialogColumns
        mid="@min-[560px]:grid-cols-[minmax(0,1fr)_minmax(0,288px)]"
        wide="@min-[820px]:grid-cols-[minmax(0,200px)_minmax(0,1fr)_minmax(0,288px)]"
      >
        {/* ---------- CỘT 1: MỤC LỤC THƯ VIỆN ----------
            Bốn mục `PresetCard rail` (56px, icon 20 + nhãn + một dòng mô tả) — CÙNG ô mẫu với
            thư viện bên cạnh, nên người dùng học một khuôn dùng cho cả hộp. Ở hai cột nó nằm
            trên thư viện thành một hàng ngang (`@max` không có nên dùng lưới 4 cột ở mọi bề
            ngang < 820 — bốn ô cạnh nhau vẫn đọc được ở 560px, và dòng mô tả tự ẩn ở đó vì một
            câu trong ô 120px là một câu bị cắt). `aria-pressed` chứ không `radio`: rãnh không
            chọn một thuộc tính của tài liệu, nó chỉ nói «đang xem tới đâu».

            VÒNG 6 — Đại ca: «rãnh phân loại design TO RÕ giống demo mẫu». Bản 2.7 là bốn pill
            40px với một icon 16px, tức bốn cái tab; ảnh mẫu là một THANH BÊN có icon rõ, tên, và
            một câu nói nhóm ấy để làm gì. Ba thứ đổi, không thêm khối nào: dáng `md` → `rail`,
            icon 16 → 20, và `note` trả lại dòng mô tả từng bị bỏ ở vòng 5. */}
        {/* `spanMid`: rãnh nhóm ĐÃ nằm ngang ở dưới 820px (`grid-cols-4`), nhưng nó vẫn là một
            ô lưới cao 90px trong một hàng cao 416px, nên cột thiết lập bị đẩy xuống hàng hai và
            hở ra hơn 300px trống ngay dưới rãnh. Chiếm cả hàng thì hàng một CHỈ có rãnh, và thư
            viện với thiết lập về đứng cạnh nhau ở hàng hai — xem `spanMid` trong `DialogParts`. */}
        <DialogColumn spanMid>
          <div
            aria-label={t('Preset groups')}
            role="group"
            className="grid grid-cols-4 gap-2 @min-[820px]:grid-cols-1 @min-[820px]:content-start"
          >
            {groups.map((group) => (
              <PresetCard
                key={group.id}
                size="rail"
                glyph={group.icon}
                label={t(group.shortKey)}
                note={t(group.noteKey)}
                selected={group.id === catId}
                onClick={() => nhayToi(group.id)}
              />
            ))}
          </div>
        </DialogColumn>

        {/* ---------- CỘT 2: THƯ VIỆN KHỔ, BÀY HẾT BỐN NHÓM (H1) ----------
            TRẦN `max-h-104` (416px) chứ không `max-h-dialog-col` (= trần cửa sổ − 140): 13 khổ =
            8 hàng thẻ ≈ 830px, nên để thư viện tự do là để nó kéo hộp lên 92% cửa sổ. 416 được
            chọn bằng cách ĐO chứ không ước: cột phải (xem trước 160 + khổ + nền) cao 426px, và
            một cột thư viện thấp hơn cột cạnh nó quá nhiều lại chính là cái hố đang phải lấp —
            416 để hai cột kết thúc gần như bằng nhau, còn 10px chênh thì mắt không đọc ra. Ở trần
            này hàng thẻ thứ tư hé ra một dải, và dải hé ấy nói «còn nữa, cuộn đi» mà không cần
            một dòng chữ nào.

            `divider` (vạch `border-l` chạy hết chiều cao cột) không phải trang trí: rãnh chỉ có
            bốn mục ⇒ cao 184px cạnh một thư viện 416px, và 230px trống dưới nó đọc ra là «hộp bị
            hở» chứ không phải «đây là một thanh bên». Một hairline biến cái trống ấy thành chỗ
            của rãnh — cùng thủ pháp §4 đã dùng cho mọi vạch cột khác, không thêm một hộp viền. */}
        <DialogColumn
          divider
          scroll
          ref={thuVienRef}
          onScroll={theoCuon}
          /* 416 → 480 (07/09): con số 416 cũ được cân cho lưới HAI cột, ở đó 13 khổ là 7 hàng và
             mọi trần đều là một cú cắt. Lưới nay ba cột (`COT.auto`) nên 13 khổ còn 5 hàng ≈ 552px
             — 480 bày trọn bốn hàng rưỡi, tức thấy hết nhóm «Mạng xã hội» LẪN đầu nhóm «Khổ in»
             mà không phải cuộn, và dải hé của hàng cuối vẫn nói «còn nữa». Cột phải cao 426, nên
             hộp cao thêm đúng 54px: tỉ lệ về ~1,7:1 — hết dáng hộp thư mà Boss chỉ. */
          className="max-h-120 gap-4 pr-1"
        >
          {groups.map((group) => (
            <div key={group.id} className="flex flex-col gap-2">
              <DialogHeading
                ref={(el) => {
                  dauMucRef.current[group.id] = el;
                }}
              >
                {t(group.labelKey)}
              </DialogHeading>
              {group.items.length === 0 ? (
                /* «Của bạn» còn rỗng — nói ĐƯỜNG ĐI, không để một khoảng trắng. Câu này thay cho
                   mục «Custom · Set your own size» của ảnh mẫu: ở đây ô Rộng × Cao đã đứng sẵn
                   bên phải, nên thứ còn thiếu chỉ là một lời chỉ chỗ. */
                <p className="text-caption text-ink-soft">
                  {t('Type a width and height on the right, then “Save this size”.')}
                </p>
              ) : (
                /* `auto` chứ không `2`: xem docstring `COT.auto` trong `ui/PresetCard.tsx` —
                   thẻ giữ khổ, chỗ rộng thêm thành cột mới. */
                <PresetGrid cols="auto">
                  {group.items.map((p) => {
                    const removable = custom.some((c) => c.id === p.id);
                    return (
                      /* Khổ tự lưu lấy CHÍNH số đo làm nhãn, nên đừng đưa nó qua `t()`:
                         "1200×1600" không phải một câu cần dịch. Cũng vì nhãn đã là số đo mà ô tự
                         lưu KHÔNG có dòng số đo — lặp «W×H» hai lần. Dấu × xoá là anh em của ô,
                         primitive tự neo (HTML cấm button lồng button). */
                      <PresetCard
                        key={p.id}
                        size="card"
                        glyph={<RatioGlyph size="lg" w={p.w} h={p.h} />}
                        label={removable ? p.labelKey : t(p.labelKey)}
                        caption={removable ? undefined : `${p.w}×${p.h}`}
                        selected={p.id === presetId}
                        onClick={() => applyPreset(p)}
                        onRemove={removable ? () => dropCustom(p.id) : undefined}
                        removeLabel={removable ? t('Delete this size') : undefined}
                      />
                    );
                  })}
                </PresetGrid>
              )}
            </div>
          ))}
        </DialogColumn>

        {/* ---------- CỘT 3: XEM TRƯỚC + KÍCH THƯỚC + NỀN ----------
            Vạch `border-l` chỉ mọc ở ngưỡng cột thật sự đứng cạnh nhau (`DialogColumn divider`):
            ở một cột nó thành một gạch dọc vô nghĩa giữa hai khối đã xếp chồng.

            KHÔNG ĐÁNH SỐ ba nhóm này. Số nói «bước», mà xem trước · kích thước · nền không có
            thứ tự: sửa cái nào trước cũng được, và xem trước thì chẳng phải một việc để làm. Hộp
            Ghép ảnh mới thì có thứ tự thật (chọn khổ ⇒ chọn bố cục ⇒ xem) nên bên ấy có số. */}
        <DialogColumn divider>
          {/* XEM TRƯỚC BIẾT NÓI — khung đúng tỉ lệ, tô đúng nền, rồi SỐ ĐO và TỈ LỆ ngay dưới.
              Số đo phải nói riêng vì hai ô số bên dưới đang ở đơn vị NGƯỜI DÙNG GÕ (mm/inch) chứ
              không phải px sẽ tạo. Tỉ lệ TỰ TÍNH (`tiLeRutGon`) — ảnh mẫu ghi «9:16» dưới một khổ
              1080×1350 mà đúng là 4:5; chép số của mẫu là để app nói dối có thẩm mỹ. */}
          <div className="flex flex-col gap-2">
            <DialogHeading>{t('Preview')}</DialogHeading>
            <DialogPreview
              w={cw}
              h={ch}
              frameStyle={toNen(background)}
              value={`${cw} × ${ch} px`}
              detail={`${tiLeRutGon(cw, ch)} · ${cw === ch ? t('Square') : cw > ch ? t('Landscape') : t('Portrait')}`}
            />
          </div>
          <div className="flex flex-col gap-2">
            {/* «Lưu khổ này» đứng ở HÀNG TIÊU ĐỀ (cùng khuôn với «Lưu khuôn này» của hộp Xuất)
                thay vì một hàng nút riêng bên dưới: bớt 36px ở đúng cột quyết định chiều cao, và
                nút đứng cạnh chính cái tiêu đề nói ra thứ nó lưu. */}
            <DialogHeading
              actions={
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={alreadyKnown || !hopLe}
                  onClick={saveCurrentSize}
                >
                  {t('Save this size')}
                </Button>
              }
            >
              {t('Image size')}
            </DialogHeading>
            <div className="flex items-end gap-2">
              {/* Ở mm/inch cho gõ số lẻ (9,5 mm là một khổ thật) — min/max chỉ gắn ở px vì
                  trần 8000 là trần PIXEL; ở mm/inch việc kẹp diễn ra sau phép nhân DPI. */}
              <label className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-label-lc text-ink-soft">{t('Width')}</span>
                <Input
                  mono
                  type="number"
                  inputMode={unit === 'px' ? 'numeric' : 'decimal'}
                  min={unit === 'px' ? MIN_SIDE : undefined}
                  max={unit === 'px' ? MAX_SIDE : undefined}
                  step={unit === 'px' ? 1 : 0.1}
                  invalid={w <= 0}
                  value={w || ''}
                  onChange={(e) => onEditW(e.currentTarget.value)}
                />
              </label>
              <span className="pb-2 text-mono text-caption text-ink-soft">×</span>
              <label className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-label-lc text-ink-soft">{t('Height')}</span>
                <Input
                  mono
                  type="number"
                  inputMode={unit === 'px' ? 'numeric' : 'decimal'}
                  min={unit === 'px' ? MIN_SIDE : undefined}
                  max={unit === 'px' ? MAX_SIDE : undefined}
                  step={unit === 'px' ? 1 : 0.1}
                  invalid={h <= 0}
                  value={h || ''}
                  onChange={(e) => onEditH(e.currentTarget.value)}
                />
              </label>
            </div>
            {/* Hàng «đơn vị … | hướng» — trái là cách nhập, phải là dáng. Đổi đơn vị GIỮ nguyên
                khổ thật (xem `changeUnit`). "px/mm/in" là ký hiệu đo, không phải chữ cần dịch. */}
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl<SizeUnit>
                size="sm"
                value={unit}
                onChange={changeUnit}
                options={[
                  { value: 'px', label: 'px' },
                  { value: 'mm', label: 'mm' },
                  { value: 'in', label: 'in' },
                ]}
              />
              {unit !== 'px' ? (
                <label
                  className="flex items-center gap-1"
                  title={t('DPI decides how many pixels one mm or inch becomes — 300 is the photo-lab standard.')}
                >
                  <span className="text-label-lc text-ink-soft">DPI</span>
                  <Input
                    size="sm"
                    mono
                    type="number"
                    inputMode="numeric"
                    min={MIN_DPI}
                    max={MAX_DPI}
                    className={cn('w-16')}
                    value={dpi || ''}
                    onChange={(e) => setDpi(e.currentTarget.value === '' ? 0 : Number(e.currentTarget.value))}
                  />
                </label>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                className="ml-auto"
                onClick={swapOrientation}
                title={t('Orientation')}
              >
                {w >= h ? t('Landscape') : t('Portrait')}
              </Button>
            </div>
          </div>

          {/* ==================== NỀN ==================== */}
          <div className="flex flex-col gap-2">
            <DialogHeading>{t('Background')}</DialogHeading>
            <SegmentedControl<CanvasBackground['type']>
              fullWidth
              value={bgKind}
              onChange={setBgKind}
              options={[
                { value: 'white', label: t('White') },
                { value: 'transparent', label: t('Transparent') },
                { value: 'color', label: t('Color') },
              ]}
            />
            {bgKind === 'color' ? (
              /* MỘT BỘ CHỌN MÀU CHO CẢ APP (05/09, mục 1.8): `ColorPickerPopover` mang theme app,
                 gõ được hex, xem trước trong lúc dò. Popover neo theo BỀ RỘNG NÚT, nên nút phải
                 chiếm trọn dòng (hợp đồng của chính file ấy). */
              <ColorPickerPopover
                label={t('Color')}
                value={color}
                onChange={(hex) => setColor(hex)}
              />
            ) : null}
          </div>
        </DialogColumn>
      </DialogColumns>
    </DialogShell>
  );
}
