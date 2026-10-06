/**
 * KHO BỐ CỤC COLLAGE — bộ mẫu «bấm-là-ra» (câu 6, chốt 03/08).
 *
 * ============================================================================================
 * VÌ SAO LÀ MỘT FILE RIÊNG, KHÔNG NẰM TRONG `collage.ts`
 * ============================================================================================
 * `collage.ts` là KIỂU + HÌNH HỌC — thứ mọi luồng (canvas, panel, export) cùng import và gần như
 * không bao giờ đổi. Kho mẫu thì ngược lại: nó sẽ PHÌNH (mỗi đợt thêm mẫu mới) và chỉ hai chỗ
 * đọc — hộp thoại tạo collage và bảng bố cục ở tab Cắt. Tách ra để việc thêm một mẫu không đụng
 * vào file mà cả app phụ thuộc.
 *
 * ============================================================================================
 * HAI LUẬT KHÔNG ĐƯỢC PHÁ
 * ============================================================================================
 *   1. `id` ĐI VÀO TÀI LIỆU ĐÃ LƯU (`CollageDoc.layoutId`) — đổi id là mọi tài liệu cũ mở ra
 *      không sáng đúng ô trong bảng chọn. Thêm mẫu mới thì được; đổi/xoá id cũ thì không.
 *   2. Toạ độ CHUẨN HOÁ 0..1 và các ô KHÔNG chừa khe — gutter là việc của `cellRect()` lúc vẽ
 *      (nó trừ nửa khe mọi phía), khai khe vào đây là khe bị trừ HAI lần.
 *
 * Ô ĐƯỢC PHÉP CHỒNG NHAU (nhóm 'feature'/'shaped'): thứ tự trong `cells` là thứ tự VẼ, ô sau
 * nằm trên ô trước — «1 giữa to + 4 góc» chính là bốn góc vẽ trước, ô giữa vẽ đè lên.
 */

import type { LayoutPreset } from './collage';

/* Hằng 1/3 viết một lần cho đỡ rải 0.3333… khắp bảng — sai một chữ số là hở một khe trắng. */
const T = 1 / 3;

export const COLLAGE_LAYOUTS: readonly LayoutPreset[] = [
  /* ── basic — các phép chia thẳng, thứ người ta với tới trước tiên ─────────────────────── */
  {
    id: 'v2',
    label: 'Two side by side',
    count: 2,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: 0.5, h: 1 },
      { x: 0.5, y: 0, w: 0.5, h: 1 },
    ],
  },
  {
    id: 'h2',
    label: 'Two stacked',
    count: 2,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: 1, h: 0.5 },
      { x: 0, y: 0.5, w: 1, h: 0.5 },
    ],
  },
  {
    id: 'v2-thirds',
    label: 'One third · two thirds',
    count: 2,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: T, h: 1 },
      { x: T, y: 0, w: 1 - T, h: 1 },
    ],
  },
  {
    /* Hai tam giác cắt chéo — DỌN VỀ basic từ 'shaped' (lệnh Đại ca 03/08 chiều): chia đôi
       khung bằng một nhát chéo là một phép chia CƠ BẢN ngang hàng v2/h2, người dùng với tới nó
       như một bố cục 2 ảnh chứ không phải một «hình cắt» đặc biệt. `id` GIỮ NGUYÊN (luật 1 đầu
       file) — tài liệu cũ lưu 'tri-2' vẫn sáng đúng ô. Cả hai ô cùng phủ nguyên khung, mỗi ô
       hiện một nửa chéo. */
    id: 'tri-2',
    label: 'Two triangles',
    count: 2,
    group: 'shaped',
    cells: [
      { x: 0, y: 0, w: 1, h: 1, shape: 'tri-tl' },
      { x: 0, y: 0, w: 1, h: 1, shape: 'tri-br' },
    ],
  },
  {
    /* NHÁT XIÊN — hình Đại ca gửi 03/08 chiều: hai ảnh chồng nguyên khung, cắt nhau bằng một
       đường nghiêng nhẹ (không phải chéo góc-sang-góc như `tri-2`). Cả hai ô cùng phủ nguyên
       khung; khe hở của chúng nằm TRONG `shapeClipPath` chứ không ở `cellRect` — xem hai hàm đó. */
    id: 'slant-2',
    label: 'Slanted split',
    count: 2,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: 1, h: 1, shape: 'slant-t' },
      { x: 0, y: 0, w: 1, h: 1, shape: 'slant-b' },
    ],
  },
  {
    /* Bản nghiêng NGƯỢC của `slant-2`, đứng cạnh nó. */
    id: 'slant-2b',
    label: 'Slanted split (reverse)',
    count: 2,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: 1, h: 1, shape: 'slant-t2' },
      { x: 0, y: 0, w: 1, h: 1, shape: 'slant-b2' },
    ],
  },
  {
    id: 'v3',
    label: 'Three columns',
    count: 3,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: T, h: 1 },
      { x: T, y: 0, w: T, h: 1 },
      { x: 2 * T, y: 0, w: T, h: 1 },
    ],
  },
  {
    id: 'h3',
    label: 'Three rows',
    count: 3,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: 1, h: T },
      { x: 0, y: T, w: 1, h: T },
      { x: 0, y: 2 * T, w: 1, h: T },
    ],
  },
  {
    /* «1 to + 2 nhỏ» bản DỌC: ô lớn chiếm 2/3 chiều cao phía trên, hai ô nhỏ chia đôi dải dưới. */
    id: 'big-top2',
    label: 'Big top + two',
    count: 3,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: 1, h: 2 * T },
      { x: 0, y: 2 * T, w: 0.5, h: T },
      { x: 0.5, y: 2 * T, w: 0.5, h: T },
    ],
  },
  {
    /* Bản NGANG của mẫu trên — ô lớn 2/3 bề rộng bên trái. */
    id: 'big-left2',
    label: 'Big left + two',
    count: 3,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: 2 * T, h: 1 },
      { x: 2 * T, y: 0, w: T, h: 0.5 },
      { x: 2 * T, y: 0.5, w: T, h: 0.5 },
    ],
  },

  /* ── grid — lưới đều, cho lô ảnh «cùng vai» không tấm nào là nhân vật chính ───────────── */
  {
    id: 'grid-4',
    label: 'Grid 2×2',
    count: 4,
    group: 'grid',
    cells: [
      { x: 0, y: 0, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { x: 0, y: 0.5, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    ],
  },
  {
    id: 'grid-6',
    label: 'Grid 3×2',
    count: 6,
    group: 'grid',
    cells: [0, 1].flatMap((r) =>
      [0, 1, 2].map((c) => ({ x: c * T, y: r * 0.5, w: T, h: 0.5 })),
    ),
  },
  {
    id: 'grid-9',
    label: 'Grid 3×3',
    count: 9,
    group: 'grid',
    cells: [0, 1, 2].flatMap((r) =>
      [0, 1, 2].map((c) => ({ x: c * T, y: r * T, w: T, h: T })),
    ),
  },

  /* ── feature — một tấm là nhân vật chính, các tấm còn lại phụ hoạ ─────────────────────── */
  {
    id: 'feat-left',
    label: 'Feature left + two',
    count: 3,
    group: 'feature',
    cells: [
      { x: 0, y: 0, w: 0.5, h: 1 },
      { x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    ],
  },
  {
    id: 'feat-top3',
    label: 'Feature top + three',
    count: 4,
    group: 'feature',
    cells: [
      { x: 0, y: 0, w: 1, h: 2 * T },
      { x: 0, y: 2 * T, w: T, h: T },
      { x: T, y: 2 * T, w: T, h: T },
      { x: 2 * T, y: 2 * T, w: T, h: T },
    ],
  },
  {
    /* Bốn góc lấp kín khung, ô giữa vẽ SAU nên nằm trên — xem luật chồng ô ở đầu file. */
    id: 'feat-center',
    label: 'Center + corners',
    count: 5,
    group: 'feature',
    cells: [
      { x: 0, y: 0, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { x: 0, y: 0.5, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
      { x: 0.22, y: 0.22, w: 0.56, h: 0.56 },
    ],
  },

  /* ── shaped — ô không-chữ-nhật (câu 7): hộp bao vẫn chữ nhật, `shape` cắt phần thấy ──────
     `tri-2` từng ở đây — đã DỌN LÊN nhóm basic 03/08 (xem chú thích tại chỗ), id không đổi. */
  {
    /* Chong chóng bốn tam giác trên lưới 2×2 — mỗi phần tư một hướng vát. */
    id: 'tri-4',
    label: 'Four triangles',
    count: 4,
    group: 'shaped',
    cells: [
      { x: 0, y: 0, w: 0.5, h: 0.5, shape: 'tri-tl' },
      { x: 0.5, y: 0, w: 0.5, h: 0.5, shape: 'tri-tr' },
      { x: 0, y: 0.5, w: 0.5, h: 0.5, shape: 'tri-bl' },
      { x: 0.5, y: 0.5, w: 0.5, h: 0.5, shape: 'tri-br' },
    ],
  },
  {
    /* Một ô nền phủ kín + một vòng tròn giữa vẽ đè — kiểu «chân dung trên bìa». */
    id: 'circle-spot',
    label: 'Circle on cover',
    count: 2,
    group: 'shaped',
    cells: [
      { x: 0, y: 0, w: 1, h: 1 },
      { x: 0.25, y: 0.25, w: 0.5, h: 0.5, shape: 'circle' },
    ],
  },
  {
    id: 'circle-grid4',
    label: 'Circle grid 2×2',
    count: 4,
    group: 'shaped',
    cells: [
      { x: 0, y: 0, w: 0.5, h: 0.5, shape: 'circle' },
      { x: 0.5, y: 0, w: 0.5, h: 0.5, shape: 'circle' },
      { x: 0, y: 0.5, w: 0.5, h: 0.5, shape: 'circle' },
      { x: 0.5, y: 0.5, w: 0.5, h: 0.5, shape: 'circle' },
    ],
  },
];

/**
 * Tra một bố cục theo `id` — KHÔNG BAO GIỜ trả `undefined`: id lạ (tài liệu của bản sau, id gõ
 * nhầm) rơi về mẫu ĐẦU TIÊN thay vì để người gọi ôm một `undefined` nổ ở chỗ cách xa nguyên
 * nhân. Tài liệu mở lại vẫn đúng hình dạng của nó dù id lạc — `CollageDoc.cells` mới là nguồn
 * sự thật khi hai bên lệch nhau (xem doc `CollageDoc`); fallback này chỉ quyết định ô nào SÁNG
 * trong bảng chọn.
 */
export function layoutById(id: string): LayoutPreset {
  return COLLAGE_LAYOUTS.find((l) => l.id === id) ?? COLLAGE_LAYOUTS[0];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHO BỐ CỤC ALBUM IN (mục 9, phiên 3) — MỘT MẢNG RIÊNG, KHÔNG NỐI VÀO `COLLAGE_LAYOUTS`
   ══════════════════════════════════════════════════════════════════════════════════════════
   HAI LÝ DO, cả hai đều là «không làm hỏng thứ đang chạy»:

   1. **Bảng chọn của collage không được mọc thêm 11 ô.** Nối vào `COLLAGE_LAYOUTS` là hộp thoại
      Collage và panel Cắt lập tức hiện đủ mẫu album — một tính năng khác tự nhiên đổi hình. Kho
      riêng thì mỗi màn hình đọc đúng kho của nó.

   2. **`LayoutPreset.group` là một union ĐÓNG trong `lib/collage.ts`** (`basic|grid|feature|
      shaped`) và mũi B KHÔNG được sửa file đó (nó là nền của tab Thiết kế đang chạy thật). Nên
      bản vẽ nói «thêm nhóm 'album'» được thi công thành «thêm một KHO 'album'», dùng lại đúng
      bốn nhóm sẵn có để phân loại trong bảng chọn. Ghi rõ ở đây vì đó là một chỗ lệch bản vẽ có
      chủ đích, không phải quên.

   `id` mang tiền tố `alb-` nên KHÔNG BAO GIỜ đụng id của collage — hai kho có thể được tra bằng
   cùng một chuỗi mà không ai nhặt nhầm mẫu của người kia. Luật 1 và 2 ở đầu file áp nguyên: id
   đã phát hành thì không đổi, và ô KHÔNG chừa khe (khe là việc của `cellRect`).

   Toạ độ chuẩn hoá nên MỘT bảng này chạy đúng cho cả ba khổ 20×30 · 30×30 · 30×45, dọc lẫn
   ngang lẫn trải hai trang — `album.ts` chọn mẫu nào theo hướng ảnh, không theo khổ giấy. */
export const ALBUM_LAYOUTS: readonly LayoutPreset[] = [
  /* ── 1 ảnh ────────────────────────────────────────────────────────────────────────────── */
  {
    /* TRÀN LỀ: ảnh phủ trọn tờ giấy, kể cả phần bị xén. Trang «một tấm to» của mọi album cưới. */
    id: 'alb-1',
    label: 'One photo, full page',
    count: 1,
    group: 'basic',
    cells: [{ x: 0, y: 0, w: 1, h: 1 }],
  },
  {
    /* CHỪA LỀ TRẮNG: ảnh thu vào giữa, giấy trắng làm khung. 7% cạnh — đủ rộng để không bị
       nhầm với một lỗi căn lề, đủ hẹp để ảnh vẫn là nhân vật chính. */
    id: 'alb-1-le',
    label: 'One photo with margin',
    count: 1,
    group: 'basic',
    cells: [{ x: 0.07, y: 0.07, w: 0.86, h: 0.86 }],
  },

  /* ── 2 ảnh ────────────────────────────────────────────────────────────────────────────── */
  {
    id: 'alb-2v',
    label: 'Two side by side',
    count: 2,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: 0.5, h: 1 },
      { x: 0.5, y: 0, w: 0.5, h: 1 },
    ],
  },
  {
    id: 'alb-2h',
    label: 'Two stacked',
    count: 2,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: 1, h: 0.5 },
      { x: 0, y: 0.5, w: 1, h: 0.5 },
    ],
  },
  {
    /* Lệch 2/3 – 1/3: một tấm dẫn chuyện, một tấm phụ hoạ. Ô hẹp bên phải hợp ảnh DỌC. */
    id: 'alb-2-lech',
    label: 'Big left, tall right',
    count: 2,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: 2 * T, h: 1 },
      { x: 2 * T, y: 0, w: T, h: 1 },
    ],
  },

  /* ── 3 ảnh ────────────────────────────────────────────────────────────────────────────── */
  {
    id: 'alb-3v',
    label: 'Three columns',
    count: 3,
    group: 'basic',
    cells: [
      { x: 0, y: 0, w: T, h: 1 },
      { x: T, y: 0, w: T, h: 1 },
      { x: 2 * T, y: 0, w: T, h: 1 },
    ],
  },
  {
    id: 'alb-3-trai',
    label: 'Big left + two',
    count: 3,
    group: 'feature',
    cells: [
      { x: 0, y: 0, w: 2 * T, h: 1 },
      { x: 2 * T, y: 0, w: T, h: 0.5 },
      { x: 2 * T, y: 0.5, w: T, h: 0.5 },
    ],
  },
  {
    id: 'alb-3-tren',
    label: 'Big top + two',
    count: 3,
    group: 'feature',
    cells: [
      { x: 0, y: 0, w: 1, h: 2 * T },
      { x: 0, y: 2 * T, w: 0.5, h: T },
      { x: 0.5, y: 2 * T, w: 0.5, h: T },
    ],
  },

  /* ── 4 ảnh ────────────────────────────────────────────────────────────────────────────── */
  {
    id: 'alb-4',
    label: 'Grid 2×2',
    count: 4,
    group: 'grid',
    cells: [
      { x: 0, y: 0, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { x: 0, y: 0.5, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    ],
  },
  {
    /* Bốn cột hẹp — dải ảnh DỌC, kiểu «phim nhựa» chạy ngang trang. */
    id: 'alb-4-cot',
    label: 'Four columns',
    count: 4,
    group: 'grid',
    cells: [0, 1, 2, 3].map((c) => ({ x: c * 0.25, y: 0, w: 0.25, h: 1 })),
  },
  {
    id: 'alb-4-tren',
    label: 'Big top + three',
    count: 4,
    group: 'feature',
    cells: [
      { x: 0, y: 0, w: 1, h: 2 * T },
      { x: 0, y: 2 * T, w: T, h: T },
      { x: T, y: 2 * T, w: T, h: T },
      { x: 2 * T, y: 2 * T, w: T, h: T },
    ],
  },
];

/** Tra bố cục ALBUM theo `id` — cùng luật «không bao giờ `undefined`» với `layoutById`. */
export function albumLayoutById(id: string): LayoutPreset {
  return ALBUM_LAYOUTS.find((l) => l.id === id) ?? ALBUM_LAYOUTS[0];
}
