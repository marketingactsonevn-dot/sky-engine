/**
 * ĐƯỜNG CON TRỎ DUY NHẤT CỦA MỌI CỌ — Retouch · Bóp mặt · Chỉnh nền · Thiết kế (04/09).
 *
 * ==========================================================================================
 * BUG ĐẠI CA BÁO (lần thứ HAI): «để cọ gần rìa canvas thì nó giật lung tung, chuột nhảy vị trí»
 * ==========================================================================================
 * Lần trước chỉ thống nhất VỎ (`BrushToolbar`). Lần này là RUỘT. Đo lại bốn lớp phủ thì «giật ở
 * rìa» không phải một lỗi mà là BỐN, và cả bốn đều nằm trên đường đổi toạ độ con trỏ:
 *
 *   R1 · NEO NỘI SUY LÀ ĐIỂM ĐÃ BỊ KẸP. `useBrushStroke.append` và `useLiquifyStroke.trail` đọc
 *        điểm cuối ĐÃ LƯU (đã kẹp vào 0..1) làm neo, rồi đo quãng đường tới vị trí THẬT của con
 *        trỏ. Ra ngoài rìa là mọi mẫu dồn hết về đúng một điểm trên biên: quãng đo được ngắn hơn
 *        quãng thật, số dấu nội suy sai, và mỗi lần con trỏ nhúc nhích ngoài rìa lại đắp thêm
 *        một chồng dấu TRÙNG NHAU ngay tại biên — đó là cái «giật» nhìn thấy trên nét.
 *   R2 · TRẦN NỘI SUY CHIA ĐỀU QUÃNG. Cùng hai hàm ấy: `n = min(64, dist/gap)` rồi rải `k/n`.
 *        Khi `dist/gap > 64` (đi vòng ngoài rìa rồi quay vào — quãng thật rất dài) thì bước rải
 *        thành `dist/64`, tức LỚN HƠN `gap` bao nhiêu lần cũng được. Đó đúng là «nét bắn ngang
 *        qua ảnh»: một đoạn thẳng nối chỗ ra và chỗ vào, dấu cách nhau cả trăm pixel.
 *   R3 · HAI HỘP TOẠ ĐỘ CHO MỘT CÚ KÉO. Nét đọc hộp đã chụp lúc bấm xuống (`boxRef`), còn VÒNG
 *        CỌ (`onPointerMove` của phần tử) đọc `getBoundingClientRect()` MỚI ở từng cú move. Hai
 *        số này lệch nhau ngay khi bố cục nhúc nhích — mà `cursor-none` nghĩa là vòng cọ CHÍNH
 *        LÀ con trỏ dưới mắt người dùng. Vòng cọ lệch khỏi chỗ nét đang mọc = «chuột nhảy vị
 *        trí». `useLiquifyStroke.winMove` còn tệ hơn: nó đo lại hộp ở MỌI cú move.
 *   R5 · HÌNH HỌC ĐÓNG BĂNG MỘT NỬA (tìm ra 04/09 TỐI, sau khi Đại ca báo lần thứ hai — bốn
 *        nguyên nhân trên đã sửa mà cọ VẪN giật ở rìa). Hook này chụp `left/top` lúc bấm xuống
 *        nhưng đọc `drawW/drawH` SỐNG; còn `Viewer.geometry` thì tính lại cả cụm
 *        `left/top/drawW/drawH` mỗi khi `box` (ResizeObserver) hay `natural` (ảnh vừa nạp) đổi,
 *        KHÔNG hỏi `dangVeNet()` lần nào. Hai bên lệch nhau giữa một nét ⇒ ảnh dịch dưới tay.
 *        Chữa ở HAI đầu: `Viewer` đóng băng trọn `geometry` trong nét, và hộp ở đây gồm cả khổ
 *        (`W`/`H`) nên mọi mẫu của một nét dùng đúng MỘT hệ toạ độ. Xem `khoaKhungXem.ts`.
 *   R6 · HAI ĐƠN VỊ ĐO CHO MỘT PHÉP TRỪ (tìm ra 05/09, sau khi Đại ca báo lần thứ BA). App
 *        phóng TOÀN GIAO DIỆN bằng CSS `zoom: var(--ui-zoom)` trên `:root` (xem `index.css`,
 *        `lib/uiScale.ts`) — Đại ca chạy ở 0,8–0,9. Dưới `zoom`, `clientX/clientY` và
 *        `getBoundingClientRect()` nói px CLIENT (ĐÃ nhân thang), còn `drawW/drawH` (đo bằng
 *        `clientWidth`/`ResizeObserver` trong `Viewer`) và MỌI con số bên trong `<svg>` là px
 *        BỐ CỤC (CHƯA nhân). Hiệu `clientX − hop.left` vì thế là px CLIENT, mà nó được đem so
 *        với `W` và đem vẽ làm `cx` — hai thang khác nhau. Xem R6 ở khối «MỘT PHÉP TRỪ, MỘT
 *        ĐƠN VỊ» bên dưới.
 *   R4 · VÒNG CỌ TẮT KHI RỜI PHẦN TỬ. `useBrushStroke.onPointerLeave` (dùng cho Retouch và
 *        Chỉnh nền) đặt `cursor = null` VÔ ĐIỀU KIỆN, kể cả đang giữ chuột; và vòng cọ chỉ được
 *        cập nhật bởi handler CỦA PHẦN TỬ, thứ ngừng bắn ngay khi con trỏ ra khỏi khung ảnh.
 *        Nên rà tới rìa là vòng cọ biến mất hoặc đứng hình, quay vào thì nó nhảy một đoạn.
 *
 * (Ghi chú điều tra: nghi can «MaskOverlay thiếu `setPointerCapture`» KHÔNG đúng — nó dùng
 * `useBrushStroke`, và hook ấy có gọi capture. Nghi can «`getBoundingClientRect` trong vòng
 * move» thì ĐÚNG, xem R3.)
 *
 * ==========================================================================================
 * MỘT ĐƯỜNG, BỐN LỚP PHỦ
 * ==========================================================================================
 * File này là đường ấy. Nó lo TRỌN phần cơ học của con trỏ và không vẽ gì, không biết gì về
 * nội dung nét:
 *
 *   · `pointerdown` → chặn nổi bọt (`Viewer` cũng nghe pointerdown để dời ảnh) → `preventDefault`
 *     (cú kéo không được thành bôi-đen-chữ) → `setPointerCapture` → CHỤP HÌNH HỌC MỘT LẦN →
 *     CHIẾM khung xem (xem `khoaKhungXem.ts`) → mở listener mức `window`.
 *   · `pointermove` mức window (capture) → mở gói `getCoalescedEvents()` → đổi toạ độ bằng HÌNH
 *     HỌC ĐÃ CHỤP, không đo lại lần nào → giao mỗi mẫu cho người gọi kèm CẢ hai toạ độ: `xThat`
 *     (thật, có thể âm/vượt cạnh — dùng làm NEO) và `x` (đã chiếu vào khung — dùng để LƯU).
 *   · Vòng cọ cũng lấy từ chính hình học ấy, và KHÔNG tắt trong lúc đang vẽ.
 *   · `pointerup`/`pointercancel`/`blur` → nhả capture, nhả khoá khung xem, chốt nét.
 *   · `touch-action: none` + `user-select: none` đi kèm props, không phải nhớ gắn tay từng chỗ.
 *
 * `setPointerCapture` VẪN chỉ là phần thưởng — đường chính là listener mức window, vì WebKit
 * nuốt capture im lặng (bài học cũ của `SpotOverlay`/`CropOverlay`, giữ nguyên).
 *
 * ==========================================================================================
 * «KẸP CÓ Ý NGHĨA»: CHIẾU, VÀ CHỈ CHIẾU LÚC LƯU
 * ==========================================================================================
 * Kẹp từng trục về [0, W] × [0, H] chính là PHÉP CHIẾU vuông góc lên hình chữ nhật ảnh, và
 * phép chiếu lên một tập lồi KHÔNG LÀM XA NHAU THÊM: ‖P(a) − P(b)‖ ≤ ‖a − b‖. Nên nếu rải dấu
 * đúng `gap` pixel một dấu trong hệ THẬT rồi mới chiếu, thì hai dấu liền kề đã lưu cách nhau
 * TỐI ĐA `gap` — không có cách nào «nhảy đoạn». Đó là toàn bộ mẹo của `raiDau` bên dưới, và đó
 * là lý do R1/R2 chết hẳn chứ không phải bị che.
 *
 * Cái sai của bản cũ không nằm ở việc kẹp — mà ở việc lấy điểm ĐÃ KẸP làm neo cho bước sau.
 */
import React from 'react';

import { chiemKhungXem } from './khoaKhungXem';

/** Trần dấu nội suy cho MỘT mẫu con trỏ. Chặn nét quét ngang cả ảnh ở cọ nhỏ. */
export const TRAN_NOI_SUY = 64;

/** Một mẫu con trỏ đã đổi về hệ khung ảnh. */
export interface DiemNet {
  /** px trong khung ảnh, ĐÃ CHIẾU — luôn nằm trong [0, drawW] × [0, drawH]. Dùng để LƯU. */
  x: number;
  y: number;
  /** px THẬT của con trỏ, chưa chiếu (âm / vượt cạnh được). Dùng làm NEO, xem R1. */
  xThat: number;
  yThat: number;
  /** Con trỏ có đang ở trong khung ảnh không. */
  trongAnh: boolean;
  /** Mốc thời gian THẬT của mẫu phần cứng (`ev.timeStamp`) — cùng gốc `timeOrigin`. */
  t: number;
  /**
   * KHỔ KHUNG ẢNH ĐÃ ĐÓNG BĂNG cho nét này (px màn hình), chụp cùng lúc với `left/top`.
   *
   * Người gọi PHẢI chuẩn hoá bằng hai số này, không bằng prop `drawW/drawH` sống của mình: một
   * nét mà mẫu đầu chia cho 800 còn mẫu cuối chia cho 666 thì nét gãy làm đôi đúng chỗ khổ ảnh
   * đổi — và khổ ảnh đổi được giữa nét (panel co giãn, ảnh vừa nạp xong, `Viewer` căn lại).
   * `Viewer` nay đã đóng băng hình học trong nét, nên hai đường này luôn nói cùng một con số;
   * hai chốt cho một sự thật là có chủ ý, vì lớp phủ còn được dùng ngoài `Viewer`.
   */
  W: number;
  H: number;
}

/**
 * CHUỘT PHẢI KÉO NGANG TRÊN MẶT VẼ (HM-RT-30) — đổi cỡ / độ mềm cọ mà mắt không rời ảnh.
 * Cắm vào thì cú bấm phải là của lớp phủ (không ra nét, không mở menu chuột phải); không cắm thì
 * chuột phải y như bản cũ.
 */
export interface KeoPhai {
  /** Bấm phải xuống. Trả `false` để bỏ qua cú kéo này (menu chuột phải vẫn bị chặn trên lớp phủ). */
  batDau?: () => boolean | void;
  /** `dx` = px BỐ CỤC tính từ chỗ bấm (dương = sang phải) · `shift` = đang giữ Shift. */
  keo: (dx: number, shift: boolean) => void;
  ketThuc?: () => void;
}

/** Vòng cọ, px khung ảnh — kèm ĐẦU CỌ khi đang vẽ có làm mượt (đầu kia của sợi dây). */
export interface ConTro {
  x: number;
  y: number;
  dau?: { x: number; y: number };
}

/**
 * DÂY KÉO (HM-RT-30) — đầu cọ đi sau con trỏ trên một sợi dây dài `banKinh`, và CHỈ nhúc nhích khi
 * dây căng: khi ấy nó trượt dọc đường nối về phía con trỏ tới đúng khoảng cách `banKinh`. Dây còn
 * chùng ⇒ `null` — đó là toàn bộ cái hay: run tay nhỏ hơn `banKinh` không bao giờ tới được nét.
 *
 * Viết lại (không chép dòng nào) theo mô hình trong phần cọ của phiên soạn thảo repo Compositor
 * (hàm làm mượt + đoạn nối khi nhả chuột; chuột phải kéo đổi cỡ nằm ở khung vẽ của repo ấy) — mô hình
 * «lazy mouse» mà Photoshop gọi là Smoothing. Khác bản ấy một chỗ: dây đo bằng px BỐ CỤC của lớp
 * phủ (tức px màn hình), nên không cần chia cho zoom — hệ toạ độ của `useNetVe` vốn đã là px màn.
 * Giấy phép của nguồn:
 *
 *   MIT License — Copyright (c) 2026 Wonder Assembly LLC
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 *   and associated documentation files (the "Software"), to deal in the Software without
 *   restriction, including without limitation the rights to use, copy, modify, merge, publish,
 *   distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 *   Software is furnished to do so, subject to the following conditions: The above copyright
 *   notice and this permission notice shall be included in all copies or substantial portions of
 *   the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
 *   PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
 *   LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 *   OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 *   DEALINGS IN THE SOFTWARE.
 */
export function dayKeo(
  neo: { x: number; y: number },
  conTro: { x: number; y: number },
  banKinh: number,
): { x: number; y: number } | null {
  const dx = conTro.x - neo.x;
  const dy = conTro.y - neo.y;
  const dist = Math.hypot(dx, dy);
  if (!(dist > banKinh)) return null;
  const k = (dist - banKinh) / dist;
  return { x: neo.x + dx * k, y: neo.y + dy * k };
}

export interface NetVeOptions {
  drawW: number;
  drawH: number;
  /**
   * LÀM MƯỢT KIỂU DÂY KÉO (HM-RT-30): độ dài dây, px màn hình. Vắng / 0 = TẮT = từng mẫu đi thẳng
   * tới `keo` như bản cũ (trùng bit — `check:retouch:co-muot` CM-02). Chốt lúc BẤM XUỐNG: kéo thanh
   * trượt giữa nét không đổi nét đang vẽ.
   */
  lamMuot?: number;
  /** Chuột phải kéo ngang — xem `KeoPhai`. */
  keoPhai?: KeoPhai;
  /**
   * Mở gói `getCoalescedEvents()`. Chuột/bút báo 500–1000 Hz nhưng trình duyệt gộp còn một sự
   * kiện mỗi khung hình; không mở gói thì kéo nhanh cho nét gãy khúc. Mặc định BẬT cho cả bốn
   * lớp phủ — trước 04/09 chỉ mặt vẽ Design có.
   */
  goiGop?: boolean;
  /** Trả về `false` để TỪ CHỐI nét (chưa chọn nguồn / layer đang khoá). Không mở nét nào cả. */
  batDau?: (d: DiemNet, e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  /** Một mẫu con trỏ trong lúc kéo. Bắn cho MỌI mẫu, kể cả mẫu ngoài khung ảnh. */
  keo?: (d: DiemNet) => void;
  /** Nhả tay / hệ điều hành cướp con trỏ / component chết giữa nét. Luôn chạy đúng một lần. */
  ketThuc?: () => void;
}

export interface NetVe {
  svgRef: React.RefObject<SVGSVGElement | null>;
  /** Đang giữ chuột trong một nét hay không (STATE — để vẽ; xem `dangVeRef` nếu cần đọc đồng bộ). */
  dangVe: boolean;
  dangVeRef: React.RefObject<boolean>;
  /** Vòng cọ, px khung ảnh. Cùng MỘT hình học với nét (R3) và không tắt giữa nét (R4). */
  conTro: ConTro | null;
  /** Đang chuột phải kéo đổi cỡ/độ mềm (HM-RT-30) — để lớp phủ hiện con số đang đổi. */
  doiCo: boolean;
  /** Ép chốt nét đang vẽ (người gọi hiếm khi cần — unmount đã tự lo). */
  chot: () => void;
  props: {
    onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => void;
    onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => void;
    onPointerLeave: () => void;
    onContextMenu: (e: React.MouseEvent<SVGSVGElement>) => void;
    style: React.CSSProperties;
    'data-stops-pan': string;
  };
}

/** Phép chiếu vuông góc lên hình chữ nhật ảnh — xem khối «KẸP CÓ Ý NGHĨA» ở đầu file. */
export function chieuVaoKhung(x: number, y: number, W: number, H: number): { x: number; y: number } {
  return {
    x: Math.min(Math.max(0, W), Math.max(0, x)),
    y: Math.min(Math.max(0, H), Math.max(0, y)),
  };
}

/**
 * RẢI DẤU TỪ NEO TỚI MẪU MỚI, bước đúng `gapPx` pixel một dấu, TRONG HỆ THẬT — rồi mới chiếu.
 *
 * Trả về NEO MỚI (hệ thật): vị trí của dấu cuối vừa rải, hoặc chính neo cũ nếu chưa đủ xa. Đây
 * là chỗ chữa R1 (neo là điểm THẬT) và R2 (bước cố định `gapPx`, không phải `quãng/n`):
 *
 *   cũ:  n = min(64, dist/gap);  dấu thứ k ở  neo + (den − neo)·k/n     → bước = dist/n ≥ gap
 *   mới: n = min(64, dist/gap);  dấu thứ k ở  neo + hướng·(k·gap)       → bước = gap, luôn luôn
 *
 * Chạm trần thì neo dừng lại ở dấu cuối đã rải (KHÔNG nhảy tới `den`), nên phần đường còn lại
 * được cú `pointermove` sau rải nốt — không mất quãng nào, cũng không đẻ ra bước dài.
 */
export function raiDau(
  neo: { x: number; y: number } | null,
  den: { x: number; y: number },
  gapPx: number,
  W: number,
  H: number,
  dat: (x: number, y: number) => void,
): { x: number; y: number } {
  if (!neo) {
    const p = chieuVaoKhung(den.x, den.y, W, H);
    dat(p.x, p.y);
    return { x: den.x, y: den.y };
  }
  const dx = den.x - neo.x;
  const dy = den.y - neo.y;
  const dist = Math.hypot(dx, dy);
  const gap = Math.max(1, gapPx);
  if (dist < gap) return neo;
  const n = Math.min(TRAN_NOI_SUY, Math.floor(dist / gap));
  const ux = dx / dist;
  const uy = dy / dist;
  let cuoi = neo;
  for (let k = 1; k <= n; k += 1) {
    const rx = neo.x + ux * gap * k;
    const ry = neo.y + uy * gap * k;
    const p = chieuVaoKhung(rx, ry, W, H);
    dat(p.x, p.y);
    cuoi = { x: rx, y: ry };
  }
  return cuoi;
}

/**
 * Cơ học con trỏ. Không vẽ gì, không giữ nét — người gọi tự quyết định lưu gì và vẽ gì.
 */
/**
 * THANG GIAO DIỆN của một phần tử: px CLIENT chia px BỐ CỤC.
 *
 * App phóng cả giao diện bằng CSS `zoom` trên `:root` (xem `--ui-zoom`). Hệ quả: `clientX/clientY`
 * và `getBoundingClientRect()` trả px CLIENT, còn mọi con số bên trong `<svg>` — kể cả toạ độ ta
 * vẽ vòng cọ — là px BỐ CỤC. Trộn hai thang thì càng xa gốc càng lệch: đo được −4 px gần gốc,
 * −108 px ở sát mép dưới với zoom 0,8.
 *
 * ĐO BẰNG CHÍNH PHẦN TỬ, KHÔNG BẰNG `drawW`. Bản đầu (05/09 sáng) chia `box.width / drawW` và hỏng
 * ở `DesignOverlay`: lớp ấy `inset-0` nên rộng bằng KHUNG XEM, `drawW` lại là khổ TẤM ẢNH — thương
 * số ra một con số vô nghĩa và cả tab mất khả năng vẽ. `clientWidth` luôn là px bố cục của đúng
 * phần tử đang đo, nên nó cho THANG chứ không cho tỉ lệ khổ.
 *
 * Chưa đo được (bề rộng 0, hoặc `clientWidth` 0 ở lượt render đầu) thì trả 1 — thà đúng như khi
 * không phóng còn hơn chia cho 0.
 */
function thangCua(el: Element, box: DOMRect): number {
  const boCuc = (el as HTMLElement | SVGGraphicsElement).clientWidth;
  if (!(box.width > 0) || !(boCuc > 0)) return 1;
  return box.width / boCuc;
}

export function useNetVe({
  drawW, drawH, goiGop = true, lamMuot, keoPhai, batDau, keo, ketThuc,
}: NetVeOptions): NetVe {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const [dangVe, setDangVe] = React.useState(false);
  const dangVeRef = React.useRef(false);
  const [conTro, setConTro] = React.useState<ConTro | null>(null);
  const [doiCo, setDoiCo] = React.useState(false);

  /* ══ VÒNG CỌ ĐI THEO NHỊP MÀN HÌNH (08/09) ═══════════════════════════════════════════════
     ĐO ĐƯỢC trước khi sửa (`check:retouch:nhipve`, 100 cú `pointermove` giữa hai lần rAF, đếm
     lượt commit bằng `React.Profiler`): 100 lượt render — cho CẢ BỐN lớp phủ, cả lúc đang kéo
     lẫn lúc rê không bấm. Sau khi sửa: 0 lượt giữa hai khung, 1 lượt mỗi khung nhả ra.

     Vì sao 100: trackpad và bút bắn 120–240 sự kiện/giây, `setConTro` gọi thẳng ở MỌI cú move,
     mà màn hình chỉ vẽ được 60 khung. Hai đến ba lượt render cả cây lớp phủ bị vứt đi cho mỗi
     khung hình thật sự thấy được. Trên Chromium (bản dev) còn nuốt được; trên WKWebView của bản
     cài thì đó là một phần của cái lag Đại ca báo — engine đo được BẰNG NHAU giữa hai bản (khung
     lặp 7,5 ms so với 7,6 ms, xem `SpotOverlay.tsx`), nên chi phí nằm ở lớp vẽ.

     KHÔNG THÊM ĐỘ TRỄ NÀO cả: rAF chạy TRƯỚC lượt sơn của chính khung ấy, nên vị trí vòng cọ lúc
     màn hình sơn ra là y hệt. Thứ bị bỏ là 99 lượt render mà mắt không bao giờ nhìn thấy. Đây
     đúng khuôn `useBrushStroke` đã dùng cho `setStroke` từ 04/09, nay áp cho nốt vòng cọ — hai
     thứ ấy từ nay đi CÙNG một nhịp thay vì lệch nhau.

     BẪY MÀ `conTroRef` CHẶN — vòng cọ LÀ con trỏ (mọi mặt vẽ đặt `cursor: none`), nên một khung
     ghi ra số CŨ là «chuột nhảy vị trí», đúng họ bệnh R3/R4/R5 mà file này đã trả giá ba lần để
     chữa. Nên khung KHÔNG mang theo giá trị lúc nó được đặt lịch; nó đọc `conTroRef.current` —
     ô luôn giữ mẫu MỚI NHẤT. Khung tới muộn cỡ nào cũng chỉ vẽ được sự thật hiện tại.

     Và hai đường LẠNH (`pointerdown`, rời khung khi tay không giữ gì) vẫn gọi thẳng: mỗi nét
     chúng chạy đúng một lần, tiết chế chúng chỉ tổ thêm một khung trễ ngay lúc đặt bút xuống. */
  const conTroRef = React.useRef<ConTro | null>(null);
  const khungConTro = React.useRef<number | null>(null);

  const huyKhungConTro = React.useCallback(() => {
    if (khungConTro.current === null) return;
    cancelAnimationFrame(khungConTro.current);
    khungConTro.current = null;
  }, []);

  /** Đặt vòng cọ NGAY LẬP TỨC — đường lạnh, một lần mỗi nét. Huỷ khung đang chờ để nó không ghi đè. */
  const datConTroNgay = React.useCallback((v: ConTro | null) => {
    conTroRef.current = v;
    huyKhungConTro();
    setConTro(v);
  }, [huyKhungConTro]);

  /** Đặt vòng cọ THEO NHỊP MÀN HÌNH — đường nóng, 120–240 lần/giây. Xem khối ghi chú ngay trên. */
  const datConTroTheoNhip = React.useCallback((v: ConTro) => {
    conTroRef.current = v;
    if (khungConTro.current !== null) return;
    khungConTro.current = requestAnimationFrame(() => {
      khungConTro.current = null;
      setConTro(conTroRef.current);
    });
  }, []);

  /* Component chết giữa nét (tắt chế độ vẽ bằng phím, đổi tab) mà còn khung treo: `setState` sau
     unmount là cảnh báo React, và ở đây còn là một lượt vẽ cho cái cây không còn trên màn. */
  React.useEffect(() => () => huyKhungConTro(), [huyKhungConTro]);

  /* ══ CON TRỎ Ở RÌA ẢNH (Đại ca báo LẦN HAI, tả lại 05/09) ═══════════════════════════════
     «Brush khi di chuyển ra đến vùng rìa của canvas, nó bị giật, và nó bị CHUYỂN SANG CHUỘT và tự
     văng ra khỏi canvas… nét không ngắt, chỉ văng ra ngoài thành chuột; di vào lại thì vẫn tiếp
     tục nét đang vẽ.»

     Đọc kỹ lời ấy thì đây KHÔNG phải lỗi chức năng: nét vẫn liền, capture vẫn giữ, buông tay vẫn
     về lại cọ. Sai đúng một thứ — HÌNH CỦA CON TRỎ. Bốn lớp phủ đặt `cursor-none` NGAY TRÊN THẺ
     `<svg>`, mà thẻ ấy rộng đúng bằng TẤM ẢNH (`left/top/drawW/drawH`). `cursor` là thuộc tính
     của phần tử ĐANG TRỎ, nên ra khỏi mép ảnh một pixel là luật ấy hết hiệu lực và con trỏ hệ
     thống hiện lại thành mũi tên — giữa lúc tay vẫn đang vẽ.

     `DesignOverlay.tsx` (~1661) đã học bài này từ trước cho cú kéo layer của nó: «ghim cursor vào
     <body> trong lúc kéo, thả thì trả nguyên». Đây là chép đúng cách ấy cho MỌI lớp dùng hook này,
     nên bốn lớp cọ không phải mỗi nơi tự nhớ một lần nữa. */
  React.useEffect(() => {
    if (!dangVe) return;
    const cu = document.body.style.cursor;
    document.body.style.cursor = 'none';
    return () => {
      document.body.style.cursor = cu;
    };
  }, [dangVe]);

  /* HÌNH HỌC CHỤP MỘT LẦN lúc bấm xuống — nguồn sự thật DUY NHẤT của cả nét lẫn vòng cọ trong
     suốt cú kéo (R3). Không đo lại ở bất kỳ cú `pointermove` nào: `getBoundingClientRect()` vừa
     buộc trình duyệt tính lại bố cục 120–240 lần/giây, vừa mở cửa cho một lần bố cục nhúc nhích
     giữa hai khung hình làm cả nét lệch đi. Khung xem đã bị KHOÁ trong nét nên hộp này không thể
     cũ đi vì zoom/pan; còn `resize` cửa sổ giữa một nét thì nét ấy đằng nào cũng hỏng, và người
     dùng đang kéo cửa sổ chứ không đang vẽ.

     TỪ 04/09 TỐI, HỘP GỒM CẢ KHỔ (`W`/`H`) chứ không chỉ góc trái-trên. Bản trước đóng băng
     `left/top` nhưng vẫn đọc `drawW/drawH` SỐNG qua `live.current` ở ngay dưới — nửa đóng băng
     nửa không, và cái nửa sống ấy đổi được giữa nét (ResizeObserver của `Viewer` bắn khi panel
     co giãn, `natural` đổi khi ảnh vừa nạp xong). Hệ quả đo được: phép chiếu và phép chuẩn hoá
     0..1 của các mẫu SAU đổi mẫu số, nét gãy đúng chỗ đó, và ảnh dịch dưới con trỏ — đúng chữ
     «con trỏ chuột của máy nhảy vị trí» của Đại ca (JS trên macOS không dời được con trỏ hệ
     thống; thứ dịch là NỘI DUNG dưới nó). */
  /* ══ MỘT PHÉP TRỪ, MỘT ĐƠN VỊ (R6) ═══════════════════════════════════════════════════════
     `k` = px CLIENT trên mỗi px BỐ CỤC của chính lớp phủ này, ĐO CHỨ KHÔNG HỎI: hộp client mà
     trình duyệt vừa trả về, chia cho khổ mà lớp phủ tự khai (`drawW`). Đúng một phép chia, và
     nó không cần biết thang ấy từ đâu ra (`--ui-zoom`, một `zoom` khác, hay 1) — cùng bài
     `CompareSlider.percentAt` đã dùng để chống zoom: chuẩn hoá theo hộp ĐO ĐƯỢC rồi nhân khổ.

     ĐO THẬT 05/09, Chrome, localhost:5174, tab Thiết kế, `--ui-zoom` 0,8: `<svg>` khai 544×680
     px bố cục ⇒ hộp client 435,2×544 tại (224 · 76,8) ⇒ k = 0,8. Con trỏ sát mép DƯỚI ảnh cho
     vòng cọ lệch −108,4 px theo trục dọc trước khi sửa — đúng «chuột lệch xuống dưới chừng
     100–110 px» của Đại ca. Đo trên `<svg>` kiểu `left/top` (MaskOverlay) trong cùng trang ấy
     ra ĐÚNG TỪNG SỐ, nên đây không phải chuyện riêng của mặt vẽ Design.

     `k` chốt cùng lúc với `left/top/W/H` và không đo lại giữa nét — cùng lý lẽ R3/R5: một nét
     dùng đúng MỘT hệ toạ độ. */
  const hopRef = React.useRef<{ left: number; top: number; W: number; H: number; k: number } | null>(null);
  const nhaKhoaRef = React.useRef<(() => void) | null>(null);

  /* Props sống cho handler mức window — closure đăng ký lúc bấm xuống, còn `drawW`/`keo` đổi
     theo render. Cùng bài `liveRef` của `SpotOverlay`/`CropOverlay`. */
  const live = React.useRef({ drawW, drawH, goiGop, lamMuot, keoPhai, batDau, keo, ketThuc });
  live.current = { drawW, drawH, goiGop, lamMuot, keoPhai, batDau, keo, ketThuc };

  /* ══ DÂY KÉO (HM-RT-30) ══════════════════════════════════════════════════════════════════
     `dayRef` chốt lúc bấm xuống: độ dài dây của CẢ nét (> 0 mới bật), ĐẦU CỌ hiện tại (hệ THẬT,
     chưa chiếu — cùng lý lẽ R1: neo là điểm thật, chỉ chiếu lúc giao cho người gọi) và MẪU CON
     TRỎ CUỐI để lúc nhả tay nối nét tới đúng chỗ tay dừng. `null` = nét này không làm mượt, và khi
     ấy mọi dòng dưới đây đi đúng đường cũ từng mẫu một. */
  const dayRef = React.useRef<{ r: number; dau: { x: number; y: number }; cuoi: DiemNet } | null>(null);

  /** Dựng một mẫu ở toạ độ THẬT cho trước, bằng HỘP ĐÃ CHỤP — góc VÀ khổ, xem `hopRef`. */
  const diemTaiThat = React.useCallback(
    (xThat: number, yThat: number, t: number, W: number, H: number): DiemNet => {
      const p = chieuVaoKhung(xThat, yThat, W, H);
      return {
        x: p.x,
        y: p.y,
        xThat,
        yThat,
        trongAnh: xThat >= 0 && xThat <= W && yThat >= 0 && yThat <= H,
        t,
        W,
        H,
      };
    },
    [],
  );

  /** Đổi một sự kiện thật sang hệ khung ảnh bằng HỘP ĐÃ CHỤP — góc VÀ khổ, xem `hopRef`. */
  const diemTu = React.useCallback((clientX: number, clientY: number, t: number): DiemNet | null => {
    const hop = hopRef.current;
    if (!hop) return null;
    /* CHIA CHO THANG GIAO DIỆN (R6). Hiệu hai số client là px CLIENT; `W`/`H` và mọi thứ vẽ ra
       trong `<svg>` là px BỐ CỤC. Thiếu phép chia này thì cả nét lẫn vòng cọ lệch đúng
       (1 − k) lần khoảng cách tới góc trái-trên của ảnh. */
    const xThat = (clientX - hop.left) / hop.k;
    const yThat = (clientY - hop.top) / hop.k;
    return diemTaiThat(xThat, yThat, t, hop.W, hop.H);
  }, [diemTaiThat]);

  const winMove = React.useCallback((e: PointerEvent) => {
    if (!dangVeRef.current) return;
    /* Mở gói sự kiện đã bị gộp — mỗi mẫu phần cứng là một điểm thật của nét. Trình duyệt cũ
       không có API này thì rơi về đúng một mẫu, không vỡ gì. `ev.timeStamp` chứ không
       `performance.now()`: cả gói coalesced sẽ mang cùng một `now()` ⇒ mọi mẫu «tốc độ vô hạn». */
    const goi = live.current.goiGop && typeof e.getCoalescedEvents === 'function'
      ? e.getCoalescedEvents()
      : [e];
    const mau = goi.length ? goi : [e];
    const day = dayRef.current;
    let cuoi: DiemNet | null = null;
    for (const ev of mau) {
      const d = diemTu(ev.clientX, ev.clientY, ev.timeStamp);
      if (!d) return;
      cuoi = d;
      if (!day) {
        live.current.keo?.(d);
        continue;
      }
      /* LÀM MƯỢT: người gọi chỉ thấy ĐẦU CỌ, và chỉ khi dây căng. Mẫu mang thời điểm của mẫu con
         trỏ đã kéo căng dây — tốc độ mà `PaintSurface` đo (bề rộng ribbon) là tốc độ của đầu cọ. */
      day.cuoi = d;
      const dau = dayKeo(day.dau, { x: d.xThat, y: d.yThat }, day.r);
      if (!dau) continue;
      day.dau = dau;
      live.current.keo?.(diemTaiThat(dau.x, dau.y, d.t, d.W, d.H));
    }
    /* VÒNG CỌ đi theo mẫu cuối, đo bằng ĐÚNG hộp đã chụp (R3) và KHÔNG bị tắt khi con trỏ ra
       ngoài khung (R4) — vòng cọ ở rìa là thứ duy nhất nói cho người vẽ biết cọ đang ở đâu.
       Có làm mượt thì vòng cọ VẪN là con trỏ (nó thay mũi tên hệ thống); đầu cọ đi kèm để lớp phủ
       vẽ sợi dây — không có dây thì người vẽ thấy nét «trễ» mà không hiểu vì sao. */
    if (cuoi) {
      datConTroTheoNhip(day
        ? { x: cuoi.xThat, y: cuoi.yThat, dau: { x: day.dau.x, y: day.dau.y } }
        : { x: cuoi.xThat, y: cuoi.yThat });
    }
  }, [diemTu, diemTaiThat, datConTroTheoNhip]);

  const chotRef = React.useRef<() => void>(() => {});
  const winEnd = React.useCallback(() => chotRef.current(), []);

  const chot = React.useCallback(() => {
    window.removeEventListener('pointermove', winMove, true);
    window.removeEventListener('pointerup', winEnd, true);
    window.removeEventListener('pointercancel', winEnd, true);
    window.removeEventListener('blur', winEnd);
    nhaKhoaRef.current?.();
    nhaKhoaRef.current = null;
    if (!dangVeRef.current) return;
    /* NỐI TỚI CON TRỎ (HM-RT-30): làm mượt để đầu cọ đứng sau tay một đoạn dây — nhả chuột thì
       nét phải kết thúc ĐÚNG chỗ tay dừng, không hụt một khúc (bản tham khảo làm y như vậy lúc
       mouse-up). Chạy TRƯỚC khi hạ cờ đang vẽ: người gọi còn đang giữ nét dở. */
    const day = dayRef.current;
    dayRef.current = null;
    if (day && (day.cuoi.xThat !== day.dau.x || day.cuoi.yThat !== day.dau.y)) {
      live.current.keo?.(day.cuoi);
    }
    dangVeRef.current = false;
    setDangVe(false);
    hopRef.current = null;
    /* `pointercancel`/`blur` cũng CHỐT nét thay vì vứt: hệ điều hành cướp con trỏ giữa chừng
       không phải lỗi của người vẽ — công sức rà đến đâu giữ đến đó. */
    live.current.ketThuc?.();
  }, [winMove, winEnd]);
  chotRef.current = chot;

  /* ══ CHUỘT PHẢI KÉO NGANG (HM-RT-30) ═════════════════════════════════════════════════════
     Đường riêng, không chung cờ với nét: không khoá gì của nét, không gọi `batDau/keo/ketThuc`.
     `x0`/`k` chốt lúc bấm — cùng phép chia thang giao diện của R6 để 1 px tay = 1 px vòng cọ. */
  const keoPhaiRef = React.useRef<{ x0: number; k: number } | null>(null);
  const nhaKhoaPhaiRef = React.useRef<(() => void) | null>(null);
  const winMovePhai = React.useCallback((e: PointerEvent) => {
    const kp = keoPhaiRef.current;
    if (!kp) return;
    live.current.keoPhai?.keo((e.clientX - kp.x0) / kp.k, e.shiftKey);
  }, []);
  const chotPhaiRef = React.useRef<() => void>(() => {});
  const winEndPhai = React.useCallback(() => chotPhaiRef.current(), []);
  const chotPhai = React.useCallback(() => {
    window.removeEventListener('pointermove', winMovePhai, true);
    window.removeEventListener('pointerup', winEndPhai, true);
    window.removeEventListener('pointercancel', winEndPhai, true);
    window.removeEventListener('blur', winEndPhai);
    nhaKhoaPhaiRef.current?.();
    nhaKhoaPhaiRef.current = null;
    if (!keoPhaiRef.current) return;
    keoPhaiRef.current = null;
    setDoiCo(false);
    live.current.keoPhai?.ketThuc?.();
  }, [winMovePhai, winEndPhai]);
  chotPhaiRef.current = chotPhai;

  /* Unmount giữa nét (tắt chế độ vẽ bằng phím, đổi tab) → listener đi theo component, nét đang
     có vẫn được chốt, và khoá khung xem được nhả. */
  React.useEffect(() => () => {
    chotRef.current();
    chotPhaiRef.current();
  }, []);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 2) {
      const kp = live.current.keoPhai;
      if (!kp || dangVeRef.current || keoPhaiRef.current) return;
      if (kp.batDau?.() === false) return;
      /* Cú bấm là của cọ: không nổi lên `Viewer` (dời ảnh), không bôi đen chữ. */
      e.stopPropagation();
      e.preventDefault();
      const box = e.currentTarget.getBoundingClientRect();
      const k = thangCua(e.currentTarget, box);
      keoPhaiRef.current = { x0: e.clientX, k };
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* bỏ qua */ }
      setDoiCo(true);
      /* Vòng cọ ĐỨNG YÊN ở chỗ bấm — mép của nó theo tay, như Photoshop/Compositor. */
      datConTroNgay({ x: (e.clientX - box.left) / k, y: (e.clientY - box.top) / k });
      nhaKhoaPhaiRef.current = chiemKhungXem();
      window.addEventListener('pointermove', winMovePhai, true);
      window.addEventListener('pointerup', winEndPhai, true);
      window.addEventListener('pointercancel', winEndPhai, true);
      window.addEventListener('blur', winEndPhai);
      return;
    }
    /* Đang chuột phải kéo đổi cỡ mà bấm thêm nút trái: không mở nét giữa chừng một cú đổi cỡ. */
    if (e.button !== 0 || keoPhaiRef.current) return;
    /* Chặn cả hai chiều: `stopPropagation` để cú bấm không nổi lên `Viewer` (ở đó nó là cú KÉO
       DỜI ẢNH) hay lên host overlay của Design (ở đó nó là BỎ CHỌN layer đang vẽ);
       `preventDefault` để cú kéo không thành bôi-đen-chữ của trang. */
    e.stopPropagation();
    e.preventDefault();
    const box = e.currentTarget.getBoundingClientRect();
    /* Khổ lấy từ PROP chứ không từ `box.width`: `box` là hộp CSS của `<svg>`, và mặt vẽ Design
       dùng `inset-0` + `width/height` thuộc tính — hai đường đo khác nhau ở một số lớp phủ, còn
       `drawW/drawH` là con số mà CHÍNH lớp phủ chuẩn hoá nét theo. Sàn 1 px chặn phép chia cho 0
       ở lượt render đầu (khung chưa đo xong). */
    const W = Math.max(1, live.current.drawW);
    const el = e.currentTarget;
    hopRef.current = {
      left: box.left,
      top: box.top,
      W,
      H: Math.max(1, live.current.drawH),
      /* Thang giao diện, đo tại chỗ (R6 — sửa lại 05/09 sau khi tab Thiết kế hỏng hẳn).
         `box.width` là px CLIENT, cần chia cho px BỐ CỤC của CHÍNH phần tử ấy. Bản đầu chia cho
         `drawW` và thế là SAI ở `DesignOverlay`: lớp phủ ấy dùng `inset-0` nên rộng bằng KHUNG
         XEM chứ không bằng tấm ảnh ⇒ k ra một con số vô nghĩa ⇒ nét rơi ngoài tầm nhìn, Đại ca
         báo «brush tab Design không dùng được, không hiện vòng cọ».
         `clientWidth` là px bố cục của đúng phần tử đang đo, nên nó cho ra THANG chứ không cho ra
         tỉ lệ khổ — đúng cho cả lớp phủ ôm ảnh lẫn lớp phủ ôm khung. */
      k: thangCua(el, box),
    };
    const d = diemTu(e.clientX, e.clientY, e.timeStamp);
    if (!d) return;
    if (live.current.batDau?.(d, e) === false) {
      hopRef.current = null;
      return;
    }
    /* Capture chỉ là phần thưởng (giữ được sự kiện khi kéo ra ngoài CỬA SỔ trình duyệt) — đường
       chính là listener window bên dưới, vì WebKit nuốt capture im lặng. */
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* bỏ qua */ }
    dangVeRef.current = true;
    setDangVe(true);
    /* Dây kéo của nét này: đầu cọ đặt ĐÚNG chỗ bấm (mẫu đầu đã đi thẳng tới `batDau`). */
    const r = live.current.lamMuot;
    dayRef.current = r !== undefined && r > 0 ? { r, dau: { x: d.xThat, y: d.yThat }, cuoi: d } : null;
    /* ĐƯỜNG LẠNH — đặt bút xuống phải thấy vòng cọ NGAY, không đợi khung sau. */
    datConTroNgay({ x: d.xThat, y: d.yThat });
    nhaKhoaRef.current = chiemKhungXem();
    window.addEventListener('pointermove', winMove, true);
    window.addEventListener('pointerup', winEnd, true);
    window.addEventListener('pointercancel', winEnd, true);
    window.addEventListener('blur', winEnd);
  };

  /* Lúc CHƯA vẽ thì phần tử lo vòng cọ (rê chuột không bấm) — chỉ khi ấy mới được đo hộp mới,
     vì không có nét nào đang dở để mà lệch với. Đang vẽ thì window-move lo tất: để cả hai cùng
     chạy là mỗi cú nhúc nhích đắp hai dấu. */
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    /* Đang chuột phải kéo đổi cỡ: vòng cọ đứng yên ở chỗ bấm, chỉ mép nó theo tay. */
    if (dangVeRef.current || keoPhaiRef.current) return;
    const box = e.currentTarget.getBoundingClientRect();
    /* Cùng phép chia của R6 — nhánh RÊ cũng lệch y hệt nhánh KÉO, chỉ là `cursor: none` giấu
       mũi tên đi nên không ai thấy. */
    const k = thangCua(e.currentTarget, box);
    /* ĐƯỜNG NÓNG THỨ HAI: rê không bấm cũng bắn 120–240 sự kiện/giây, và đo ra ĐÚNG 100 lượt
       render cho 100 sự kiện y như lúc kéo. Cùng một nhịp khung. */
    datConTroTheoNhip({ x: (e.clientX - box.left) / k, y: (e.clientY - box.top) / k });
  };

  /* R4: rời phần tử GIỮA NÉT không được tắt vòng cọ. Chỉ tắt khi tay đang không giữ gì.
     ĐƯỜNG LẠNH: tắt phải tắt ngay — để một khung treo ghi lại vị trí cũ là vòng cọ «ma» còn
     đứng trên ảnh sau khi con trỏ đã đi khỏi. `datConTroNgay` huỷ khung ấy. */
  const onPointerLeave = () => {
    if (dangVeRef.current || keoPhaiRef.current) return;
    datConTroNgay(null);
  };

  /* Menu chuột phải: chỉ chặn khi lớp phủ ĐÃ nhận cử chỉ kéo phải (HM-RT-30). Không cắm `keoPhai`
     thì để nguyên — chuột phải trên lớp phủ y như bản cũ. macOS bắn `contextmenu` ngay lúc BẤM phải,
     nên chặn ở đây là đủ, không cần chờ thả. */
  const onContextMenu = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!live.current.keoPhai) return;
    e.preventDefault();
    e.stopPropagation();
  };

  return {
    svgRef,
    dangVe,
    dangVeRef,
    conTro,
    doiCo,
    chot,
    props: {
      onPointerDown,
      onPointerMove,
      onPointerLeave,
      onContextMenu,
      /* Trackpad kéo gần mép mà thiếu `touch-action: none` thì cú kéo bị cuộn cướp mất; và
         `user-select: none` chặn cú kéo biến thành bôi đen. Gắn ở đây để không phải nhớ gắn
         tay ở bốn chỗ.

         `overflow: visible` là R4 nói cho đủ. Trình duyệt cắt cứng mọi thứ vẽ ra ngoài khung
         `<svg>` (mặc định `overflow: hidden`), mà lớp phủ rộng đúng `drawW × drawH` — nên hễ
         con trỏ ra khỏi tấm ảnh là VÒNG CỌ biến mất. Với `cursor: none` thì vòng cọ CHÍNH LÀ
         con trỏ dưới mắt người vẽ: mất nó ở rìa là mất mốc duy nhất còn lại, và cây bút đang
         rà mép trở thành rà mù. Nội dung nét thì VẪN phải bị cắt (engine đắp đĩa trong lòng
         ảnh, một nét tràn ra nền chấm là một lời hứa sai) — nên mỗi lớp phủ bọc phần nội dung
         trong `KhungCatNet` bên dưới, và chỉ vòng cọ được ra ngoài. */
      style: {
        touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', overflow: 'visible',
      } as React.CSSProperties,
      /* Chốt thứ hai cho `Viewer.handlePanDown` — xem `khoaKhungXem.ts`. */
      'data-stops-pan': '',
    },
  };
}

/**
 * KHUNG CẮT CHO NỘI DUNG NÉT — nửa còn lại của `overflow: visible` ở trên.
 *
 * Một `<svg>` LỒNG dựng một viewport mới và viewport mới thì cắt như thường (`overflow: hidden`
 * mặc định), trong khi hệ toạ độ bên trong KHÔNG đổi vì nó đặt tại (0, 0) và không có `viewBox`.
 * Nên mọi con số của lớp phủ giữ nguyên, không phải bù trừ một pixel nào.
 *
 * Vì sao không dùng `<clipPath>`: clip-path cần một `id` DUY NHẤT trên cả tài liệu, mà hai lớp
 * phủ có thể cùng sống (mặt vẽ Design nằm trên chrome của chính nó) — một `id` trùng là cái bẫy
 * im lặng nhất trong SVG. Một thẻ lồng thì không có tên để mà trùng.
 */
export function KhungCatNet(
  { W, H, x = 0, y = 0, children }:
  { W: number; H: number; x?: number; y?: number; children: React.ReactNode },
): React.ReactElement {
  /* `x`/`y` (thêm 06/09, RT-03): khung cắt KHÔNG phải lúc nào cũng bắt đầu tại gốc lớp phủ.
     Lớp «vùng sẽ xoá» của tab AI vẽ trong hệ ảnh GỐC, nên khi ảnh đã cắt thì hộp của nó là cả
     khung gốc còn phần NHÌN THẤY chỉ là hộp cắt nằm đâu đó bên trong. Mặc định 0/0 ⇒ mọi lời
     gọi cũ không đổi một chữ số.
     `<svg>` lồng dời gốc toạ độ theo `x`/`y`, nên nội dung bên trong phải được dời NGƯỢC lại —
     đó là `<g transform>` dưới đây, không phải một phép trừ rắc khắp nơi người gọi. */
  const noiDung = x === 0 && y === 0
    ? children
    : React.createElement('g', { transform: `translate(${-x} ${-y})` }, children);
  return React.createElement(
    'svg',
    { x, y, width: W, height: H, style: { overflow: 'hidden' } },
    noiDung,
  );
}
