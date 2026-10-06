/**
 * COLLAGE — ghép nhiều ảnh thành MỘT tấm. Kiểu dữ liệu + hình học, không có React ở đây.
 *
 * ================================================================================================
 * HAI QUYẾT ĐỊNH LÀM NÊN TOÀN BỘ HÌNH DẠNG CỦA FILE NÀY (Đại ca chốt 20 câu, 03/08)
 * ================================================================================================
 *
 * **CÂU 5 — «sửa ảnh trong collage CÓ ảnh hưởng bản ảnh đơn ngoài kia; chung một bộ tham số».**
 * Nên một ô collage KHÔNG giữ bản sao ảnh và KHÔNG giữ `params` riêng. Nó giữ đúng một thứ:
 * `photoId` — khoá trỏ vào `photos` của `useStore`. Mọi chỉnh sửa vẫn ghi vào đúng cái `Photo`
 * ấy, đúng một chỗ, nên không có chuyện hai bản lệch nhau và cũng không có bước «đồng bộ ngược».
 *
 * Hệ quả trực tiếp và đó là cái được lớn nhất: **chín tab không phải sửa một dòng nào**. Chọn một
 * ô = `selectPhoto(cell.photoId)`, và từ giây đó trở đi app đang ở đúng trạng thái «đang mở một
 * tấm ảnh» mà nó đã biết làm từ đầu — preview, undo, preset, cọ, mask, tất cả chạy nguyên xi.
 *
 * **CÂU 19 — «ô nhỏ thì dựng ở khổ nhỏ».** Engine chỉ giữ 6 phiên ảnh cùng lúc (`_SESSION_LIMIT`),
 * và ô thứ 7 làm một khung vẽ nhảy từ 285 ms lên 19 giây — đo được, gấp 67 lần. Lối thoát Đại ca
 * chọn không phải nới trần mà là **đừng xin khổ to cho một ô bé**: `cellPreviewSize()` dưới đây
 * quy khổ theo diện tích thật của ô trên canvas. Ô 1/9 khung chỉ xin ~530 px thay vì 1600 px.
 *
 * ================================================================================================
 * HỆ TOẠ ĐỘ — CHUẨN HOÁ 0..1, KHÔNG PIXEL
 * ================================================================================================
 * Every cell `rect` is a fraction of the frame, not px — the same reason as for the Design tab:
 * the canvas changes size (1080×1350 while building, 2480×3508 when printing A4), so a layout in px
 * is right at one size only. Normalised, the layout follows any canvas size with no recomputation.
 */

/* ================================================================================================
 * 1. BỐ CỤC
 * ============================================================================================== */

/**
 * Hình của một ô. Câu 7 — Đại ca cần cả ô không-chữ-nhật (chéo, tròn).
 *
 * Ô vẫn LUÔN có một `rect` chữ nhật bao ngoài; `shape` chỉ quyết định phần nào trong hộp đó được
 * thấy. Giữ hộp bao cho mọi hình là thứ khiến kéo/phóng ảnh trong ô, gutter, và phép đo khổ
 * preview dùng CHUNG một công thức — nếu mỗi hình một cách đo thì bốn thứ đó phải viết bốn lần.
 */
export type CellShape =
  | 'rect'
  /** Tròn/bầu dục nội tiếp hộp bao. */
  | 'circle'
  /** Tam giác — bốn hướng, ghép hai cái thành một ô vuông cắt chéo. */
  | 'tri-tl'
  | 'tri-tr'
  | 'tri-bl'
  | 'tri-br'
  /** Thoi nội tiếp — dùng cho lưới kim cương. */
  | 'diamond'
  /**
   * NHÁT XIÊN NGANG — hai ô chồng lên NGUYÊN khung, cắt nhau bằng một đường xiên nhẹ
   * (Đại ca 03/08 chiều: «chỉ muốn layout chéo như hình này chứ không chéo từ hai góc»).
   *
   * Khác `tri-*` ở chỗ quyết định: tam giác cắt từ góc này sang góc kia nên ảnh nào cũng mất
   * một nửa theo đường 45°, còn nhát xiên chỉ nghiêng ~5% chiều cao — ảnh trên và ảnh dưới đều
   * giữ gần trọn khung ngang, đúng kiểu ghép chồng của ảnh bìa/story.
   *
   * `-t`/`-b` là cặp KHỚP NHAU (trên/dưới), `-t2`/`-b2` là cặp nghiêng ngược. Dùng lệch cặp là
   * hai ô hở hoặc chồng — bảng bố cục luôn phát chúng theo cặp.
   */
  | 'slant-t'
  | 'slant-b'
  | 'slant-t2'
  | 'slant-b2';

/** Một ô trong bố cục: hộp bao chuẩn hoá + hình. */
export interface LayoutCell {
  /** 0..1 tính từ mép trái. */
  x: number;
  /** 0..1 tính từ mép trên. */
  y: number;
  w: number;
  h: number;
  shape?: CellShape;
}

/**
 * Một bố cục mẫu. `id` đi vào tài liệu đã lưu nên **không được đổi** — đổi là mọi file dự án cũ
 * mở ra sai bố cục.
 */
export interface LayoutPreset {
  id: string;
  /** Nhãn tiếng Anh; i18n dịch lúc render. */
  label: string;
  /** Số ô — dùng để lọc theo «tôi có mấy ảnh». */
  count: number;
  /** Nhóm để xếp trong bảng chọn. */
  group: 'basic' | 'grid' | 'feature' | 'shaped';
  cells: readonly LayoutCell[];
}

/* ================================================================================================
 * 2. TÀI LIỆU COLLAGE
 * ============================================================================================== */

/** Ảnh lấp đầy ô (cắt bớt) hay nằm trọn trong ô (chừa viền). Câu 11: mặc định `cover`. */
export type CellFit = 'cover' | 'contain';

/**
 * Nội dung MỘT ô. Rỗng (`photoId === null`) là trạng thái hợp lệ và thường gặp: bố cục ra trước,
 * ảnh kéo vào sau.
 */
export interface CollageTile {
  /**
   * Khoá vào `useStore.photos`. KHÔNG phải bản sao ảnh — xem khối đầu file (câu 5).
   *
   * Ảnh bị bỏ khỏi thư viện trong lúc còn nằm trong collage thì khoá này thành khoá chết; đường
   * render phải coi đó là ô RỖNG chứ không được nổ (`tilePhoto()` bên dưới là cửa duy nhất).
   */
  photoId: string | null;
  fit: CellFit;
  /**
   * Dịch ảnh trong ô, tính theo PHẦN TRĂM ô (−1..1), không phải px — cùng lẽ chuẩn hoá với
   * `rect`. `{0,0}` là canh giữa.
   */
  offset: { x: number; y: number };
  /** Phóng thêm so với mức vừa-ô. 1 = vừa khít. */
  zoom: number;
  /**
   * Đã tự canh mặt vào giữa ô chưa (câu 12). Ghi lại để không canh LẠI mỗi lần vẽ — người dùng
   * kéo tay xong mà mỗi lượt render lại giật về giữa mặt thì cái nút tắt cũng vô nghĩa.
   */
  autoCentered?: boolean;
}

/** Nền canvas — câu 10: màu · chuyển sắc · trong suốt. */
export type CollageBackground =
  | { type: 'transparent' }
  | { type: 'color'; color: string }
  | { type: 'gradient'; from: string; to: string; angle: number };

/**
 * Viền quanh MỖI ô (câu 9). Khác `gutter`: gutter là khoảng TRỐNG giữa hai ô và nó cho thấy nền
 * canvas; viền là một nét vẽ ôm lấy ảnh. Có thể dùng cả hai, và ảnh polaroid chính là gutter to
 * cộng viền trắng.
 */
export interface CellBorder {
  width: number;
  color: string;
}

export interface CollageDoc {
  /** Khổ canvas, px. Câu 8: hộp thoại hỏi, mặc định gợi ý theo ảnh đầu tiên. */
  w: number;
  h: number;
  /** `id` của `LayoutPreset` đang dùng. */
  layoutId: string;
  /**
   * Bố cục ĐANG DÙNG, đã tính ra ô — không phải lúc nào cũng bằng preset: câu 6 cho phép kéo
   * vách ngăn, và một khi đã kéo thì tài liệu mang hình dạng riêng của nó.
   *
   * Lưu cả `layoutId` LẪN `cells` là cố ý: `layoutId` để bảng chọn biết đang sáng ô nào, `cells`
   * để mở lại file dự án ra đúng thứ đã kéo. Khi hai thứ lệch nhau thì `cells` thắng.
   */
  cells: LayoutCell[];
  tiles: CollageTile[];
  /** Khe giữa các ô, % cạnh NGẮN của canvas (cùng quy ước với cỡ logo ở tab Thiết kế). */
  gutter: number;
  /** Bo góc ô, % cạnh ngắn của ô. */
  radius: number;
  border: CellBorder | null;
  background: CollageBackground;
  /** Câu 13 — công tắc «đang chỉnh cả canvas» hay «ô đang chọn». */
  editScope: 'whole' | 'cell';
  /** Câu 12 — tự canh mặt vào giữa ô khi thả ảnh chân dung vào. Tắt được. */
  autoCenterFaces: boolean;
}

/* ================================================================================================
 * 3. DỰNG TÀI LIỆU
 * ============================================================================================== */

/* 0.5 chứ không phải 1.5 (lệnh Đại ca 03/08 chiều): khe mặc định phải MỎNG — collage mở ra
   trông như một tấm ảnh liền có kẻ chỉ, không phải chín tấm rời trên nền trắng; ai cần khe to
   đã có thanh Gutter. Radius 0 cùng lệnh: bo góc là trang trí phải tự chọn, không phải mặc định. */
export const DEFAULT_GUTTER = 0.5;
export const DEFAULT_RADIUS = 0;

/** Ô rỗng chuẩn — mọi chỗ tạo ô phải đi qua đây để không ai quên một trường mới thêm. */
export function emptyTile(): CollageTile {
  return { photoId: null, fit: 'cover', offset: { x: 0, y: 0 }, zoom: 1 };
}

/**
 * Dựng một tài liệu collage. `photoIds` là những ảnh rót sẵn vào ô theo thứ tự — thừa thì bỏ,
 * thiếu thì ô còn lại để rỗng (và đó là ca thường: chọn bố cục 6 ô rồi kéo dần ảnh vào).
 */
export function makeCollageDoc(
  layout: LayoutPreset,
  size: { w: number; h: number },
  photoIds: readonly string[] = [],
): CollageDoc {
  return {
    w: size.w,
    h: size.h,
    layoutId: layout.id,
    cells: layout.cells.map((c) => ({ ...c })),
    tiles: layout.cells.map((_, i) => ({ ...emptyTile(), photoId: photoIds[i] ?? null })),
    gutter: DEFAULT_GUTTER,
    radius: DEFAULT_RADIUS,
    border: null,
    background: { type: 'color', color: '#ffffff' },
    editScope: 'cell',
    autoCenterFaces: true,
  };
}

/**
 * Đổi bố cục mà GIỮ LẠI ảnh đã rót vào (theo thứ tự ô). Bố cục mới ít ô hơn thì ảnh thừa rơi ra —
 * và đó là điều phải nói cho người dùng biết trước khi bấm, không phải im lặng vứt.
 */
export function applyLayout(doc: CollageDoc, layout: LayoutPreset): CollageDoc {
  const kept = doc.tiles.filter((t) => t.photoId !== null);
  return {
    ...doc,
    layoutId: layout.id,
    cells: layout.cells.map((c) => ({ ...c })),
    tiles: layout.cells.map((_, i) => kept[i] ?? emptyTile()),
  };
}

/** Bao nhiêu ảnh sẽ RƠI RA nếu đổi sang bố cục này. 0 = không mất gì. */
export function tilesDropped(doc: CollageDoc, layout: LayoutPreset): number {
  const filled = doc.tiles.filter((t) => t.photoId !== null).length;
  return Math.max(0, filled - layout.cells.length);
}

/* ================================================================================================
 * 4. HÌNH HỌC
 * ============================================================================================== */

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Hộp bao của một ô ra PIXEL trong một khung `boxW×boxH`, đã trừ gutter.
 *
 * Gutter trừ vào MỌI phía nửa khe (`g/2`), kể cả các cạnh ngoài cùng — nên khe giữa hai ô liền
 * nhau bằng đúng `g`, còn lề ngoài của canvas cũng bằng `g/2`. Không có lề ngoài thì ảnh dính
 * sát mép giấy và bản in bị xén là mất luôn một dải ảnh.
 *
 * MỘT CÔNG THỨC CHO MỌI HÌNH, KỂ CẢ NHÁT XIÊN — và đây là chỗ đã sai một lượt (Đại ca báo
 * 03/08 tối): bản đầu cho ô `slant-*` đi tắt, KHÔNG trừ gì ở hộp, vì lúc đó `shapeClipPath`
 * chưa biết gutter nên trừ ở hộp thì hai ô cùng co vào giữa mà khe chung vẫn bằng 0. Nay khe
 * chung đã nằm trong hình cắt, cái ngoại lệ ấy chỉ còn giữ lại đúng một hậu quả: bố cục xiên là
 * bố cục DUY NHẤT không có lề ngoài — kéo Khe hở hết cỡ mà ảnh vẫn dính sát bốn mép giấy.
 *
 * Bỏ ngoại lệ là hai ô xiên cùng hụt `g/2` ở bốn mép ngoài (chúng có CÙNG một hộp nên hụt bằng
 * nhau, mép chung không xê dịch), còn khe ở đường chéo vẫn do `shapeClipPath` lo — hai tầng, hai
 * việc, không chồng nhau.
 */
export function cellRect(
  cell: LayoutCell,
  boxW: number,
  boxH: number,
  gutterPct: number,
): PixelRect {
  // Gutter tính theo cạnh NGẮN để khe không bị kéo dài ra ở khung rất dẹt.
  const g = (Math.min(boxW, boxH) * gutterPct) / 100;
  const half = g / 2;
  return {
    x: cell.x * boxW + half,
    y: cell.y * boxH + half,
    w: Math.max(1, cell.w * boxW - g),
    h: Math.max(1, cell.h * boxH - g),
  };
}

/** Nhát xiên nghiêng bao nhiêu — % chiều cao ô. 5% là độ nghiêng «ảnh bìa», đủ thấy, không gãy. */
export const SLANT_TILT = 5;

/**
 * Hình của ô ra `clip-path` CSS. `null` = ô chữ nhật, không cần cắt gì (và không nên: một
 * `clip-path` thừa cũng đủ đẩy phần tử sang tầng hợp thành riêng).
 *
 * Bo góc KHÔNG đi qua đây — nó là `border-radius`, rẻ hơn hẳn và còn ăn được cả `box-shadow`.
 *
 * `gutterPct` (% chiều cao ô) CHỈ có nghĩa với `slant-*`: hai ô nhát xiên cùng phủ NGUYÊN
 * khung nên `cellRect` KHÔNG tách chúng ra được (nó trừ đều bốn mép NGOÀI của cả hai — xem
 * hàm đó) — khe ở đường chung phải nằm ngay trong hình cắt, mỗi ô lùi nửa khe khỏi mép chung.
 * Đây là lý do Đại ca chỉnh Khe hở trên bố cục chéo mà không thấy gì (03/08 chiều): khe có
 * được vẽ, nhưng vẽ ở chỗ hai ô không hề chạm nhau.
 *
 * TAM GIÁC KHÔNG lùi khe ở cạnh huyền — cố ý: `tri-2` giữ nguyên hình từ trước, và đổi nó ở
 * đây là đổi luôn cả `tri-4` (bốn tam giác đã nằm ở bốn góc phần tư riêng, thêm khe là thừa).
 * Ai cần đường chéo THẤY RÕ ở bản thu nhỏ thì dùng `shapeThumbPath` — nó có khe riêng cho việc
 * đọc hình, xem docstring bên đó.
 */
export function shapeClipPath(shape: CellShape | undefined, gutterPct = 0): string | null {
  const g = Math.max(0, gutterPct) / 2;
  const T = SLANT_TILT;
  switch (shape) {
    case 'circle':
      return 'ellipse(50% 50% at 50% 50%)';
    case 'tri-tl':
      return 'polygon(0 0, 100% 0, 0 100%)';
    case 'tri-tr':
      return 'polygon(0 0, 100% 0, 100% 100%)';
    case 'tri-bl':
      return 'polygon(0 0, 0 100%, 100% 100%)';
    case 'tri-br':
      return 'polygon(100% 0, 100% 100%, 0 100%)';
    case 'diamond':
      return 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)';
    /* Cặp xiên: mép chung đi từ (0, 50−T) tới (100, 50+T); mỗi ô lùi `g` khỏi mép đó. */
    case 'slant-t':
      return `polygon(0 0, 100% 0, 100% ${50 + T - g}%, 0 ${50 - T - g}%)`;
    case 'slant-b':
      return `polygon(0 ${50 - T + g}%, 100% ${50 + T + g}%, 100% 100%, 0 100%)`;
    case 'slant-t2':
      return `polygon(0 0, 100% 0, 100% ${50 - T - g}%, 0 ${50 + T - g}%)`;
    case 'slant-b2':
      return `polygon(0 ${50 + T + g}%, 100% ${50 - T + g}%, 100% 100%, 0 100%)`;
    default:
      return null;
  }
}

/**
 * Ô này có phải nửa của một cặp nhát xiên không — nơi gutter đi vào HÌNH **thêm một lần nữa**
 * ngoài bốn mép ngoài mà `cellRect` đã trừ. Người gọi dùng nó để biết có phải truyền `gutterPct`
 * vào `shapeClipPath`/`shapeThumbPath` hay không: mọi hình khác truyền vào là tự cắt thêm một
 * khe không ai xin.
 */
export function isSlant(shape: CellShape | undefined): boolean {
  return shape === 'slant-t' || shape === 'slant-b' || shape === 'slant-t2' || shape === 'slant-b2';
}

/**
 * KHE ĐỌC HÌNH mặc định của `shapeThumbPath` — đơn vị của chính khung thu nhỏ (px SVG), KHÔNG
 * phải phần trăm. 1 vì cả hai bảng chọn đang tách ô bằng đúng 1 px mỗi phía (`inset` của
 * `LayoutThumb`, `LAYOUT_GLYPH_GAP` của `LayoutGlyph`) — khe của đường chéo phải cùng bề dày
 * với khe của các đường thẳng, không thì một hình nhỏ có hai thứ khe.
 */
export const THUMB_SEAM_GAP = 1;

/**
 * HÌNH CỦA MỘT Ô RA `d` CỦA `<path>` SVG — dùng chung cho MỌI chỗ vẽ hình ô ngoài canvas thật.
 * `null` = chữ nhật: người gọi vẽ `<rect>` của mình (còn bo góc riêng), đúng nhánh mặc định của
 * `shapeClipPath`.
 *
 * ================================================================================================
 * VÌ SAO PHẢI CÓ (Đại ca báo 03/08 tối, ảnh khoanh đỏ)
 * ================================================================================================
 * Hai bảng chọn bố cục (`CollageSetupDialog.LayoutThumb`, `CropPanel.LayoutGlyph`) mỗi bên tự
 * chép một bảng `switch (shape)` ra `<polygon>`/`<ellipse>`. Chép thì phải chép LẠI mỗi lần
 * thêm hình — và nhát xiên là lần đầu tiên chuyện đó xảy ra: cả hai bảng rơi vào nhánh mặc
 * định, vẽ ra HAI HÌNH CHỮ NHẬT ĐẶC chồng khít lên nhau, tức là hai mẫu xiên trông y hệt một ô
 * đơn. Một hàm ở đây là chỗ để lần sau thêm hình chỉ phải viết một lần.
 *
 * ================================================================================================
 * `gap` — KHE ĐỌC HÌNH, KHÔNG PHẢI GUTTER CỦA TÀI LIỆU
 * ================================================================================================
 * Hai ô dùng CHUNG một mép (cặp `slant-*`, cặp tam giác của `tri-2`) mà vẽ khít nhau thì ở khổ
 * 26–64 px chúng nhập lại thành một khối đặc — đúng cái Đại ca thấy. `gap` đẩy mỗi ô lùi `gap/2`
 * khỏi mép chung để mắt đọc ra hai mảnh. Mặc định `THUMB_SEAM_GAP` nên gọi trần
 * `shapeThumbPath(shape, w, h)` là đã ra hình đọc được.
 *
 * Canvas thật thì truyền `gap` KHÁC: `isSlant(shape) ? gutterPx : 0` — bằng đúng khe mà
 * `shapeClipPath` cắt, để đường vẽ ở đây trùng từng pixel với hình đang hiện (`CollageCanvas`
 * dùng path này vẽ khung chọn của ô shaped). Tam giác ở canvas KHÔNG có khe (xem
 * `shapeClipPath`) nên phải là 0, truyền `gutterPx` vào là khung chọn lệch khỏi ảnh nửa khe.
 *
 * `x`/`y` là gốc của ô trong hệ toạ độ SVG của người gọi — cả hai bảng chọn đều đặt nhiều ô
 * trong MỘT `<svg>`, nên nhận sẵn ở đây rẻ hơn bắt mỗi bên bọc một `<g transform>`.
 */
export function shapeThumbPath(
  shape: CellShape | undefined,
  w: number,
  h: number,
  opts: { x?: number; y?: number; gap?: number } = {},
): string | null {
  if (!shape || shape === 'rect') return null;
  if (!(w > 0) || !(h > 0)) return null;
  const ox = opts.x ?? 0;
  const oy = opts.y ?? 0;
  const half = Math.max(0, opts.gap ?? THUMB_SEAM_GAP) / 2;
  /* Ba chữ số là quá đủ cho một hình ≤ vài trăm px, mà chuỗi `d` ngắn hơn hẳn — path này nằm
     trong thuộc tính DOM của hàng chục hình nhỏ cùng lúc. */
  const n = (v: number): string => String(Math.round(v * 1000) / 1000);
  const clampY = (v: number): number => (v < 0 ? 0 : v > h ? h : v);
  const poly = (pts: readonly (readonly [number, number])[]): string =>
    `${pts.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${n(ox + px)} ${n(oy + py)}`).join('')}Z`;

  /* Lùi cạnh HUYỀN vào trong `half` px theo phương VUÔNG GÓC với nó — không phải lùi theo trục.
     Đường huyền là `x/w + y/h = 1`, gradient của vế trái dài `N = hypot(1/w, 1/h)`, nên dịch vế
     phải đi `half * N` là dịch đường đi đúng `half` px. Lùi theo trục thì cạnh huyền của một ô
     dẹt lùi quá tay và khe chéo dày gấp mấy lần khe thẳng bên cạnh. */
  const k = Math.min(0.5, half * Math.hypot(1 / w, 1 / h));

  switch (shape) {
    case 'circle': {
      const rx = w / 2;
      const ry = h / 2;
      const cy = oy + ry;
      /* Hai cung nửa vòng — `<path>` không có lệnh "ellipse", mà trả về một `d` thống nhất cho
         mọi hình là thứ khiến người gọi chỉ cần MỘT `<path>` thay vì hai nhánh JSX. */
      return `M${n(ox)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 0 ${n(ox + w)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 0 ${n(ox)} ${n(cy)}Z`;
    }
    case 'tri-tl':
      return poly([[0, 0], [w * (1 - k), 0], [0, h * (1 - k)]]);
    case 'tri-tr':
      return poly([[w * k, 0], [w, 0], [w, h * (1 - k)]]);
    case 'tri-bl':
      return poly([[0, h * k], [0, h], [w * (1 - k), h]]);
    case 'tri-br':
      return poly([[w, h * k], [w, h], [w * k, h]]);
    case 'diamond':
      return poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
    default: {
      /* Nhát xiên — CÙNG công thức với `shapeClipPath`, chỉ đổi đơn vị: ở đó mép chung là
         `50 ± T` phần trăm chiều cao ô, ở đây là px. Lệch một số giữa hai chỗ là bản thu nhỏ
         nghiêng một kiểu, ô thật nghiêng một kiểu. */
      const t = (h * SLANT_TILT) / 100;
      const mid = h / 2;
      const pts: Record<string, readonly (readonly [number, number])[]> = {
        'slant-t': [[0, 0], [w, 0], [w, clampY(mid + t - half)], [0, clampY(mid - t - half)]],
        'slant-b': [[0, clampY(mid - t + half)], [w, clampY(mid + t + half)], [w, h], [0, h]],
        'slant-t2': [[0, 0], [w, 0], [w, clampY(mid - t - half)], [0, clampY(mid + t - half)]],
        'slant-b2': [[0, clampY(mid + t + half)], [w, clampY(mid - t + half)], [w, h], [0, h]],
      };
      const p = pts[shape];
      /* Hình lạ (bản sau thêm shape mà quên thêm ở đây) → `null` = «vẽ chữ nhật như cũ»: một
         bảng chọn thiếu một đường chéo vẫn dùng được, một bảng chọn nổ thì không. */
      return p ? poly(p) : null;
    }
  }
}

/**
 * KHỔ PREVIEW CHO MỘT Ô — lời giải của câu 19, và là chỗ giữ cho collage nhiều ô không rơi
 * xuống vách đá 67×.
 *
 * Xin engine đúng khổ ô CẦN chứ không phải khổ ảnh: ô chiếm 1/9 khung thì ~530 px là đủ nét
 * trên màn hình, và một phiên 530 px rẻ hơn phiên 1600 px cả về giây lẫn về RAM. Nhân 1.6 để
 * còn dư cho màn Retina và cho lúc người dùng phóng to canvas một chút.
 *
 * Kẹp dưới ở 320: dưới ngưỡng đó thì bộ dò khuôn mặt bắt đầu trượt, mà trượt mặt là sai TOÀN BỘ
 * các bước chân dung — thà trả thêm vài chục mili giây.
 */
export function cellPreviewSize(cell: LayoutCell, canvasW: number, canvasH: number): number {
  const longest = Math.max(cell.w * canvasW, cell.h * canvasH);
  const tho = Math.min(1600, Math.max(320, longest * 1.6));
  /* LÀM TRÒN LÊN BỘI 64 (08/09, audit Astra P-A mục 3).
     Bản cũ `Math.round` từng pixel: kéo mép cửa sổ một giây là ô đi qua hàng chục bề rộng khác
     nhau, mỗi bề rộng một khổ preview KHÁC — tức hàng chục khoá đệm và hàng chục lượt hỏi engine
     cho cùng một tấm ảnh, mà mắt không phân biệt nổi 512 với 517 px.
     Bội 64 cho đúng 21 nấc trong dải 320–1600; một cú kéo mép nay trúng lại khoá cũ gần như
     ngay. LÀM TRÒN LÊN, không xuống: xuống là xin bản NHỎ HƠN mức cần rồi phóng lên — mất nét,
     đúng thứ con số 1.6 ở trên sinh ra để tránh. Trần 1600 giữ nguyên vì nó là trần thật. */
  return Math.min(1600, Math.ceil(tho / 64) * 64);
}

/**
 * Khung ảnh bên trong ô: cover/contain + zoom + offset, ra toạ độ px tương đối với hộp ô.
 *
 * `srcW/srcH` là khổ THẬT của ảnh; thiếu (chưa đo được) thì trả về đúng hộp ô. HỘP Ô KHÔNG CÓ
 * NGHĨA LÀ ẢNH BỊ BÓP: người vẽ phải đặt `object-fit` theo `tile.fit` lên thẻ `<img>` (xem
 * `AlbumCell`), khi ấy hộp bằng ô mà ảnh vẫn cắt-giữ-tỉ-lệ như mini thumbnail. Trước 07/09 thẻ
 * ảnh không có `object-fit` nên một tấm chưa đo xong bị kéo giãn khít ô — đúng ca Boss gửi
 * («một số ảnh kéo vào album bị bóp biến dạng trong khi mini thumbnail thì không»). Khi CÓ số đo
 * thì rect đã đúng tỉ lệ sẵn nên `object-fit` là phép không làm gì — một luật, không hai nhánh.
 *
 * CONTAIN BỎ QUA offset/zoom — lệnh Đại ca 03/08 chiều («Whole photo phải LUÔN vừa khít khung»):
 * nghĩa của «thấy trọn ảnh» là ảnh canh giữa và chạm khung ở cạnh dài, không hơn không kém.
 * Một offset/zoom còn sót từ lúc ô ở chế độ cover mà được áp vào đây là ảnh trôi lệch, hở khung
 * — đúng tấm ảnh lỗi Đại ca gửi. Cửa đổi fit đã reset {0,0}/1 rồi, nhưng tài liệu CŨ lưu trước
 * luật đó vẫn mở lại được, nên phép vẽ phải tự đứng vững chứ không dựa vào dữ liệu sạch.
 */
export function tileImageRect(
  tile: CollageTile,
  box: PixelRect,
  srcW: number | null,
  srcH: number | null,
): PixelRect {
  if (!srcW || !srcH) {
    /* CHƯA ĐO ĐƯỢC KHỔ FILE — vẫn phải tôn trọng `zoom`/`offset`, không được trả trơ hộp ô.
       Trả hộp ô đúng nghĩa «coi như ảnh có đúng tỉ lệ của ô»: `object-fit` bên `AlbumCell` lo
       phần cắt cho khỏi méo, còn phóng và dịch thì tính y như nhánh cover bên dưới. Trước 07/09
       nhánh này trả thẳng hộp ô, nên một ô có ảnh chưa đo xong là một ô KHÔNG phóng, KHÔNG dời
       được — `bienDichO` tính ra biên 0 và mọi cú kéo bị kẹp về đúng chỗ cũ. */
    const w = box.w * tile.zoom;
    const h = box.h * tile.zoom;
    if (tile.fit === 'contain') return { x: 0, y: 0, w: box.w, h: box.h };
    return {
      x: (box.w - w) / 2 + tile.offset.x * box.w,
      y: (box.h - h) / 2 + tile.offset.y * box.h,
      w,
      h,
    };
  }
  if (tile.fit === 'contain') {
    const fit = Math.min(box.w / srcW, box.h / srcH);
    const cw = srcW * fit;
    const ch = srcH * fit;
    return { x: (box.w - cw) / 2, y: (box.h - ch) / 2, w: cw, h: ch };
  }
  const scale = Math.max(box.w / srcW, box.h / srcH);
  const w = srcW * scale * tile.zoom;
  const h = srcH * scale * tile.zoom;
  return {
    x: (box.w - w) / 2 + tile.offset.x * box.w,
    y: (box.h - h) / 2 + tile.offset.y * box.h,
    w,
    h,
  };
}

/** Nền canvas ra một giá trị `background` của CSS. `transparent` trả `null` — ô caro do CSS lo. */
export function backgroundCss(bg: CollageBackground): string | null {
  switch (bg.type) {
    case 'color':
      return bg.color;
    case 'gradient':
      return `linear-gradient(${bg.angle}deg, ${bg.from}, ${bg.to})`;
    default:
      return null;
  }
}

/* ================================================================================================
 * 5. TRUY VẤN
 * ============================================================================================== */

/**
 * Ảnh của một ô, hoặc `null` nếu ô rỗng HOẶC ảnh đã bị bỏ khỏi thư viện.
 *
 * CỬA DUY NHẤT để đọc ảnh của ô. Đọc thẳng `photos[tile.photoId!]` ở chỗ khác là chỗ đó tự nhận
 * lấy ca «ảnh bị xoá mà collage còn giữ khoá» — và ca đó có thật: người dùng xoá ảnh ở dải phim
 * trong khi collage đang mở.
 */
export function tilePhoto<T>(
  tile: CollageTile,
  photos: Record<string, T | undefined>,
): T | null {
  if (!tile.photoId) return null;
  return photos[tile.photoId] ?? null;
}

/* ================================================================================================
 * 6. XUẤT — payload cho `POST /jobs`
 * ============================================================================================== */

/**
 * MỘT ẢNH NGUỒN của ô, dưới góc nhìn của đường xuất.
 *
 * `srcW/srcH` là khổ THẬT của FILE trên đĩa (`photo.meta.width/height` — engine trả khổ gốc,
 * không phải khổ proxy). Chỉ `collageFullScale` cần chúng, và thiếu thì ô đó không góp vào hệ
 * số phóng: một ảnh chưa mở lần nào thì app chưa biết nó bao nhiêu pixel, và đoán bừa ở đây là
 * phóng canvas lên một con số không có căn cứ.
 */
export interface CollagePhotoSource {
  path: string;
  /** Bản PLAIN đã qua `toPlainParams` — người gọi lo, xem `collageJobPayload`. */
  params: unknown;
  srcW?: number | null;
  srcH?: number | null;
}

/**
 * LẤP KHỔ CÒN THIẾU trước khi tính hệ số «Chất lượng gốc» — hỏi engine `/render-size`.
 *
 * VÌ SAO PHẢI CÓ, và đây là ca Đại ca bắt được 03/08 chiều muộn: `srcW/srcH` lấy từ
 * `photo.meta`, mà `meta` CHỈ có sau một lượt `/preview` của chính tấm ảnh đó. Đường dùng
 * thường nhất của collage lại không đi qua đó — kéo ảnh từ dải phim vào ô thì ô tự xin bản
 * preview CỠ Ô qua `api.preview` (ngoài store, không ghi `meta`), nên ảnh nằm trong collage
 * mà chưa từng được mở lẻ là KHÔNG có meta. Hệ số phóng khi đó tính ra 1 và «Chất lượng gốc»
 * lặng lẽ cho ra đúng khổ canvas — tức là đúng cái bệnh đang chữa, chỉ đổi chỗ nấp.
 *
 * `/render-size` chỉ đọc header PIL + tráo w/h theo EXIF, KHÔNG giải mã pixel (xem
 * `pipeline.render_output_size`), nên vài lời gọi cho vài ô là chuyện của mili giây. Hỏi
 * SONG SONG vì chúng độc lập nhau, và nuốt lỗi từng ô: một ô không đo được thì nó không góp
 * vào hệ số — thà xuất đúng khổ canvas còn hơn chặn cả lô vì một lời gọi phụ.
 */
export async function fillMissingSourceSizes(
  sources: Record<string, CollagePhotoSource | undefined>,
  ask: (path: string, params: Record<string, unknown>) => Promise<{ width: number; height: number }>,
): Promise<void> {
  const pending = Object.values(sources).filter(
    (s): s is CollagePhotoSource => !!s && !!s.path && (!s.srcW || !s.srcH),
  );
  if (pending.length === 0) return;
  await Promise.all(
    pending.map(async (s) => {
      try {
        /* Hỏi khổ của ẢNH GỐC, KHÔNG kèm params: `render_output_size` với crop sẽ trả khổ SAU
           cắt, mà `collageFullScale` đã tự trừ phần crop bằng công thức của nó — đưa số đã trừ
           vào đó là trừ hai lần và hệ số hụt đúng bằng tỉ lệ crop. */
        const r = await ask(s.path, {});
        if (r.width > 0 && r.height > 0) {
          s.srcW = r.width;
          s.srcH = r.height;
        }
      } catch {
        /* engine cũ / ảnh không đọc được — ô này không góp vào hệ số, xem docstring */
      }
    }),
  );
}

/**
 * Trần mỗi cạnh canvas — CHÉP đúng mức `_jobs_post` của engine kiểm (`16 <= w,h <= 16384`).
 * Vượt là 400 và cả lô không ra file nào, nên hệ số phóng ở dưới phải tự kẹp trước khi gửi.
 */
export const COLLAGE_MAX_SIDE = 16384;

/**
 * Khổ nguồn HIỆU DỤNG của một ảnh sau crop — px, hoặc `null` khi chưa biết khổ file.
 *
 * Engine dựng ô bằng `_render_full` rồi mới `_image_rect`, tức thứ được đặt vào ô là ảnh ĐÃ
 * cắt/xoay chứ không phải file gốc. Đếm theo file gốc là đòi canvas to hơn mức cần đúng bằng
 * phần đã cắt đi — một ảnh crop còn 25% sẽ kéo canvas lên gấp bốn cho không.
 *
 * Cùng công thức với `designRender.guessFrame` nhánh (2), kể cả bẫy `quarter_turns` áp TRƯỚC
 * `rect` (rect chuẩn hoá trên ảnh ĐÃ xoay 90°). Xoay tự do (`angle`) và perspective cắt thêm
 * vào hộp nội tiếp — không chép công thức `geometry.py` sang đây (hai nguồn chân lý), nên hệ
 * số chỉ hụt về phía AN TOÀN: canvas hơi to hơn mức tối thiểu, không bao giờ nhỏ hơn.
 */
function effectiveSource(source: CollagePhotoSource): { w: number; h: number } | null {
  const sw = source.srcW ?? null;
  const sh = source.srcH ?? null;
  if (!sw || !sh || sw <= 0 || sh <= 0) return null;
  let w = sw;
  let h = sh;
  const crop = (source.params as { crop?: { rect?: unknown; quarter_turns?: number } } | null)?.crop;
  if (crop) {
    if (((((crop.quarter_turns ?? 0) % 4) + 4) % 4) % 2 === 1) [w, h] = [h, w];
    const r = crop.rect;
    if (Array.isArray(r) && r.length === 4) {
      w *= Math.max(1e-6, Number(r[2]) || 1);
      h *= Math.max(1e-6, Number(r[3]) || 1);
    }
  }
  return w > 0 && h > 0 ? { w, h } : null;
}

/**
 * HỆ SỐ PHÓNG CANVAS CHO «CHẤT LƯỢNG GỐC» — ≥ 1, `1` = không ô nào cần phóng.
 *
 * ================================================================================================
 * LỖI NÓ SINH RA ĐỂ CHỮA (Đại ca báo 03/08 chiều, ảnh thật)
 * ================================================================================================
 * Chọn «Chất lượng gốc» mà file ra vẫn 1080×1080. Gốc: `quality:'full'` chỉ đổi khổ NẠP của
 * từng ô bên engine (`_load_size_for_cell` trả `None`), còn khổ CANVAS vẫn là `doc.w×h` — nên
 * một ảnh 8192 px được render đủ 8192 px rồi bị `cv2.resize` thu về 1080 px lúc dán. Người dùng
 * trả tiền bằng thời gian render khổ gốc và nhận lại đúng tấm ảnh khổ thấp như cũ.
 *
 * ================================================================================================
 * ĐỊNH NGHĨA ĐƯỢC CHỌN: «KHÔNG Ô NÀO BỊ GIẢM MẪU»
 * ================================================================================================
 * Với ảnh đơn, «chất lượng gốc» = giữ nguyên khổ file. Collage không có «khổ file» — nó có N
 * nguồn và một khung do người dùng gõ. Nghĩa gần nhất giữ được lời hứa: phóng canvas vừa đủ để
 * ô ĐÒI NHIỀU PIXEL NHẤT được dán ở tỉ lệ 1:1, mọi ô khác đương nhiên cũng không bị thu.
 *
 * Đo trên ĐÚNG hình học mà preview đang vẽ (`cellRect` + `tileImageRect`) chứ không trên diện
 * tích ô: cover + zoom + offset quyết định ảnh được phóng bao nhiêu trước khi cắt, và một ô
 * zoom 2× cần gấp đôi pixel của chính ô đó.
 *
 * KHÔNG kẹp trần ở đây — `collageOutputSize` mới là chỗ biết `doc.w/h` để kẹp theo cạnh.
 */
export function collageFullScale(
  doc: CollageDoc,
  photos: Record<string, CollagePhotoSource | undefined>,
): number {
  let k = 1;
  for (let i = 0; i < doc.tiles.length; i += 1) {
    const cell = doc.cells[i];
    if (!cell) continue;
    const tile = doc.tiles[i];
    const source = tilePhoto(tile, photos);
    if (!source || !source.path) continue;
    const eff = effectiveSource(source);
    if (!eff) continue;
    const box = cellRect(cell, doc.w, doc.h, doc.gutter);
    const img = tileImageRect(tile, box, eff.w, eff.h);
    if (!(img.w > 0)) continue;
    // `img.w / eff.w` là tỉ lệ vẽ (bằng đúng `img.h / eff.h` — `tileImageRect` giãn đều), nên
    // nghịch đảo của nó là «phải phóng canvas bấy nhiêu lần thì ô này mới hết bị thu».
    const need = eff.w / img.w;
    if (Number.isFinite(need) && need > k) k = need;
  }
  return k;
}

/** Khổ FILE mà một collage sẽ ra, kèm hệ số phóng đã áp. */
export interface CollageOutputSize {
  w: number;
  h: number;
  /** 1 = giữ nguyên khổ tài liệu. > 1 = đã phóng cho «Chất lượng gốc». */
  scale: number;
}

/**
 * Khổ canvas GỬI ENGINE cho một lần xuất.
 *
 * `'canvas'` (Vừa/Lớn) giữ nguyên `doc.w×h` — khổ người dùng gõ trong hộp thoại collage chính
 * là khổ đích, và `_render_collage_file` cố ý KHÔNG chạy `_fit_export` nên `maxLongEdge` của cả
 * lô không chen vào được. `'full'` nhân hệ số `collageFullScale`, làm tròn, kẹp `COLLAGE_MAX_SIDE`.
 *
 * Con số này còn là khổ phải dựng LỚP DESIGN — `design.load_layer` bên engine kiểm tỉ lệ khung
 * ±0.5% và co giãn về khổ canvas, nên dựng lớp ở `doc.w×h` rồi phóng lên canvas đã nhân hệ số
 * là logo mờ hơn chính ảnh nằm dưới nó. Cả hai đường xuất vì thế đọc CHUNG hàm này.
 */
export function collageOutputSize(
  doc: CollageDoc,
  photos: Record<string, CollagePhotoSource | undefined>,
  quality: 'canvas' | 'full',
): CollageOutputSize {
  const baseW = Math.max(16, Math.round(doc.w));
  const baseH = Math.max(16, Math.round(doc.h));
  if (quality !== 'full') return { w: baseW, h: baseH, scale: 1 };
  // Kẹp theo cạnh CHẬT hơn để cả hai cạnh cùng nằm dưới trần — kẹp riêng từng cạnh sau khi
  // nhân là méo tỉ lệ, mà tỉ lệ lệch thì `design.load_layer` ném lỗi giữa lô.
  const cap = Math.min(COLLAGE_MAX_SIDE / baseW, COLLAGE_MAX_SIDE / baseH);
  const k = Math.min(Math.max(1, collageFullScale(doc, photos)), cap);
  if (!(k > 1)) return { w: baseW, h: baseH, scale: 1 };
  return {
    w: Math.min(COLLAGE_MAX_SIDE, Math.max(16, Math.round(baseW * k))),
    h: Math.min(COLLAGE_MAX_SIDE, Math.max(16, Math.round(baseH * k))),
    scale: k,
  };
}

/**
 * MỘT MỤC JOB COLLAGE cho `POST /jobs` — hoặc `null` khi KHÔNG CÓ Ô NÀO có ảnh (một collage
 * toàn ô rỗng thì không có gì để dựng; người gọi bỏ nó khỏi lô như vẫn bỏ canvas thường).
 *
 * TRẢ VỀ MỘT BỘ BA `{ payload, w, h }`, KHÔNG PHẢI MỖI PAYLOAD — cố ý: người gọi phải dựng lớp
 * design ở ĐÚNG khổ canvas cuối, và khổ đó chỉ tính được ở đây (nó phụ thuộc hệ số «chất lượng
 * gốc»). Trả riêng payload rồi để mỗi đường xuất tự tính lại khổ là hai phép tính cho một con
 * số — thứ đã sinh ra đúng lớp lỗi «preview một đằng file một nẻo» mà cả file này canh giữ.
 *
 * HỢP ĐỒNG ENGINE (chốt với luồng engine 03/08 — hai bên viết song song theo đúng hình này):
 *
 *     { collage: { w, h, background, gutter, radius, border, quality,
 *                  cells: [{ path, params, rect:{x,y,w,h}, shape, fit, offset, zoom }] } }
 *
 *   · `rect` CHUẨN HOÁ 0..1 y như trong doc — engine tự nhân ra px theo `w×h`, cùng lẽ với
 *     mọi toạ độ khác của app (crop.rect, mask strokes): người dựng ở khổ nào thì xuất ở khổ
 *     nào cũng đúng. Nhờ đó hệ số phóng của «chất lượng gốc» chỉ phải sửa `w×h`: gutter, bo
 *     góc và viền đều là PHẦN TRĂM nên tự lớn theo, không cần nhân ở đâu nữa.
 *   · `params` là bản PLAIN đã qua `toPlainParams` — NGƯỜI GỌI lo việc đó (file này không
 *     import `types.ts` để không tạo vòng; chữ ký nhận `params: unknown` là vì thế).
 *   · `quality`: `'canvas'` dựng từng ô ở đúng khổ ô trên canvas (mặc định — câu 16, cùng tinh
 *     thần `cellPreviewSize`); `'full'` dựng mỗi ảnh ở khổ gốc rồi mới ghép (lựa chọn «chất
 *     lượng gốc»).
 *   · Ô rỗng và ô trỏ vào ảnh ĐÃ BỊ BỎ khỏi thư viện bị loại tại đây (`tilePhoto` là cửa) —
 *     gửi engine một path ma là đổi một ô trống lấy một job hỏng.
 */
export interface CollageJobItem extends CollageOutputSize {
  /** `{ collage: {…} }` — trải thẳng vào phần tử `photos[i]` của `POST /jobs`. */
  payload: object;
}

export function collageJobPayload(
  doc: CollageDoc,
  photos: Record<string, CollagePhotoSource | undefined>,
  quality: 'canvas' | 'full',
): CollageJobItem | null {
  const cells: object[] = [];
  for (let i = 0; i < doc.tiles.length; i += 1) {
    const cell = doc.cells[i];
    if (!cell) continue; // tiles/cells lệch độ dài chỉ xảy ra khi doc hỏng — coi ô đó như rỗng
    const source = tilePhoto(doc.tiles[i], photos);
    if (!source || !source.path) continue;
    const tile = doc.tiles[i];
    /* Contain đã BỎ QUA offset/zoom lúc vẽ (xem `tileImageRect`) — payload phải gửi đúng bộ số
       đã vẽ, không phải bộ số còn sót trong doc: gửi số sót là màn hình một đằng file một nẻo. */
    const flat = tile.fit === 'contain';
    cells.push({
      path: source.path,
      params: source.params,
      rect: { x: cell.x, y: cell.y, w: cell.w, h: cell.h },
      shape: cell.shape ?? 'rect',
      fit: tile.fit,
      offset: flat ? { x: 0, y: 0 } : tile.offset,
      zoom: flat ? 1 : tile.zoom,
    });
  }
  if (cells.length === 0) return null;
  const size = collageOutputSize(doc, photos, quality);
  return {
    ...size,
    payload: {
      collage: {
        w: size.w,
        h: size.h,
        background: doc.background,
        gutter: doc.gutter,
        radius: doc.radius,
        border: doc.border,
        quality,
        cells,
      },
    },
  };
}
