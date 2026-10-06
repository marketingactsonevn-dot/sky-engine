/**
 * BỘ CỌ — DỮ LIỆU + HÌNH HỌC CHO DÃY CỌ CỦA TAB THIẾT KẾ (01/08/2026, sửa 02/08)
 *
 * ==========================================================================================
 * VÌ SAO CÓ FILE NÀY, TRONG KHI ĐÃ CÓ `BrushSettings`
 * ==========================================================================================
 * `BrushSettings` (store) mô tả MỘT cây cọ đang cầm: r/color/opacity/soft/tip. Đúng khi cả app
 * chỉ có một cây. Đại ca yêu cầu "cho chọn nhiều loại brush" và mô tả thanh của Apple: một DÃY
 * dụng cụ, mỗi cây có tính cách riêng, bấm cây nào là đổi cả tính cách chứ không phải đổi một
 * con số. Cái thiếu không phải thêm một thanh trượt — mà là một tầng KHÁI NIỆM ở trên:
 *
 *   BrushKit (cây bút)  →  BrushSettings (số đang cầm)  →  PaintStroke (nét đã vẽ)
 *
 * Chọn một cây bút là NẠP bộ số của nó vào `BrushSettings`; mọi thứ hạ nguồn (mặt vẽ, vòng cọ,
 * hoàn tác) chạy y nguyên. Đó là lý do file này KHÔNG đụng vào store: nó là nguồn dữ liệu và
 * hình học, không phải một store thứ hai của cùng thứ.
 *
 * ==========================================================================================
 * HÌNH CÂY BÚT 3D ĐÃ GỠ (02/08)
 * ==========================================================================================
 * Bản đầu có thêm `GLYPHS`: tám hình cây bút vẽ 3D để bày trên một thanh nổi giữa ảnh. Cả thanh
 * lẫn bộ hình đã bị gỡ theo lệnh — xem mục 6 dưới đây. File này giờ chỉ còn DỮ LIỆU cây bút và
 * HÌNH HỌC CỦA NÉT, và vẫn là `.ts` thuần (không JSX), đúng như mọi file `lib/` khác.
 *
 * ==========================================================================================
 * H3 — NÉT ĂN THEO TỐC ĐỘ KÉO, KHÔNG PHẢI LỰC BÚT
 * ==========================================================================================
 * Đại ca đã chốt H3: kéo nhanh nét mảnh, kéo chậm nét dày. Điều đó ép một thay đổi HÌNH HỌC chứ
 * không phải một tham số: bề rộng đổi DỌC THEO nét, mà `<path stroke-width>` chỉ có MỘT bề rộng
 * cho cả path. Nên nét biến thiên được dựng thành một DẢI KHÉP KÍN (`ribbonPathD`) — đường bao
 * hai bên + hai nắp tròn, tô đặc. Nét KHÔNG biến thiên (bút dạ quang, tẩy) vẫn đi đường
 * `strokePathD` cũ: rẻ hơn, và đó là đường đã trả giá rồi, không có lý do đụng vào.
 *
 * ==========================================================================================
 * KHÔNG SỬA `design.ts` — TRƯỜNG THÊM ĐI KÈM NÉT
 * ==========================================================================================
 * `PaintStroke` (design.ts) ngoài phạm vi sửa của đợt này. Nét do bộ cọ mới vẽ mang thêm bốn
 * trường (`kit`/`family`/`grain`/`sw`) khai ở `StrokeExtra` dưới đây và đọc qua `extraOf`. Chúng
 * sống sót qua store (zustand giữ nguyên object) và qua JSON của preset. Nét ĐỜI CŨ không có
 * chúng ⇒ `extraOf` trả về undefined hết ⇒ rơi đúng về cách vẽ cũ. Không có bước di trú nào.
 */
import React from 'react';

import { BRUSH_R_MAX, BRUSH_R_MIN, brushSigmaPx, type BrushTip, type PaintStroke } from './design';
import type { Lang } from './i18n';

/* ================================================================================================
 * 1 · MÔ HÌNH MỘT CÂY BÚT
 * ============================================================================================== */

/**
 * HỌ CỌ — quyết định nét TRÔNG như thế nào, không phải nó tên gì.
 *
 * Đại ca ra điều kiện nghiệm thu: "mỗi loại phải khác nhau NHÌN RA ĐƯỢC trên nét vẽ". Nên họ cọ
 * là thứ có thật trong đường dựng hình, mỗi họ chạm vào một cơ chế KHÁC nhau của SVG:
 *   · `pencil`/`charcoal` → `feTurbulence` + `feDisplacementMap` (biên ráp, ruột lấm tấm);
 *   · `ink`              → không filter, biên sắc tuyệt đối;
 *   · `highlighter`      → `mix-blend-mode: multiply` + độ mờ thấp (nhân với lớp dưới);
 *   · `soft`             → `feGaussianBlur` (biên tan dần) — cơ chế `soft` sẵn có;
 *   · `eraser`           → `<mask>` (khoét chính layer) — cơ chế sẵn có.
 * Nếu hai họ chỉ khác nhau ở con số thì chúng KHÔNG đáng là hai họ; danh sách này giữ đúng năm
 * cơ chế đó, tám cây bút bên dưới phối lại từ chúng.
 */
export type BrushFamily = 'pencil' | 'ink' | 'highlighter' | 'soft' | 'eraser';

export interface BrushKit {
  id: string;
  /** Tên hiện trên thanh. Hai thứ tiếng nằm ngay trong dữ liệu — xem `kitLabel`. */
  vi: string;
  en: string;
  family: BrushFamily;
  mode: PaintStroke['mode'];
  tip: BrushTip;
  /** Bán kính mặc định, tỉ lệ CẠNH NGẮN khung — cùng đơn vị `PaintStroke.r`. */
  r: number;
  opacity: number;
  soft: number;
  /**
   * 0..1 — MỨC ăn theo tốc độ kéo (H3). 0 = bề rộng cố định (bút dạ quang: cây bút bản dẹt
   * không đổi bề bản dù kéo nhanh hay chậm — đổi mới là sai chứ không phải thiếu).
   */
  speed: number;
  /** 0..1 — độ ráp của biên và ruột nét. Chỉ họ `pencil` đọc. */
  grain: number;
  /** Bút dựng sẵn thì không xoá được; bút do Đại ca thêm bằng nút **+** thì có. */
  builtIn: boolean;
}

/**
 * TÁM CÂY BÚT DỰNG SẴN — đúng thứ tự và đúng danh sách Đại ca đọc ra từ ảnh mẫu:
 * bút chì · bút kim · bút dạ quang · tẩy · bút chì than · bút mực ngòi · cọ lông · bút lông dày.
 *
 * Bộ số của từng cây KHÔNG phải trang trí. Ba con số quyết định "nhìn ra được":
 *   soft  — 0 là dao cắt, 0.85 là sương;
 *   grain — 0 là nhựa, 1 là than;
 *   speed — 0 là băng dính, 1 là ngòi thư pháp.
 * Đọc bảng theo cột sẽ thấy không có hai dòng nào trùng bộ ba đó.
 */
export const BUILTIN_KITS: readonly BrushKit[] = [
  {
    id: 'pencil',
    vi: 'Bút chì',
    en: 'Pencil',
    family: 'pencil',
    mode: 'paint',
    tip: 'round',
    r: 0.006,
    opacity: 0.92,
    soft: 0.04,
    speed: 0.75,
    grain: 0.5,
    builtIn: true,
  },
  {
    id: 'ink',
    vi: 'Bút kim',
    en: 'Technical pen',
    family: 'ink',
    mode: 'paint',
    tip: 'round',
    r: 0.004,
    opacity: 1,
    soft: 0,
    speed: 0.12,
    grain: 0,
    builtIn: true,
  },
  {
    id: 'highlighter',
    vi: 'Bút dạ quang',
    en: 'Highlighter',
    family: 'highlighter',
    mode: 'paint',
    tip: 'flat',
    r: 0.028,
    opacity: 0.4,
    soft: 0,
    /* speed 0 CÓ CHỦ Ý: bản dẹt của bút dạ quang không đổi bề bản theo tay. */
    speed: 0,
    grain: 0,
    builtIn: true,
  },
  {
    id: 'eraser',
    vi: 'Tẩy',
    en: 'Eraser',
    family: 'eraser',
    mode: 'erase',
    tip: 'round',
    r: 0.022,
    opacity: 1,
    soft: 0.15,
    speed: 0,
    grain: 0,
    builtIn: true,
  },
  {
    id: 'charcoal',
    vi: 'Bút chì than',
    en: 'Charcoal',
    family: 'pencil',
    mode: 'paint',
    tip: 'round',
    r: 0.018,
    opacity: 0.8,
    soft: 0.22,
    speed: 0.65,
    grain: 1,
    builtIn: true,
  },
  {
    id: 'fountain',
    vi: 'Bút mực ngòi',
    en: 'Fountain pen',
    family: 'ink',
    mode: 'paint',
    tip: 'round',
    r: 0.009,
    opacity: 1,
    soft: 0,
    /* Ngòi thư pháp: nét THANH-ĐẬM là toàn bộ tính cách của nó, nên speed kịch trần. */
    speed: 1,
    grain: 0,
    builtIn: true,
  },
  {
    id: 'brush',
    vi: 'Cọ lông',
    en: 'Brush',
    family: 'soft',
    mode: 'paint',
    tip: 'round',
    r: 0.016,
    opacity: 0.95,
    soft: 0.55,
    speed: 0.85,
    grain: 0,
    builtIn: true,
  },
  {
    id: 'wide',
    vi: 'Bút lông dày',
    en: 'Wide brush',
    family: 'soft',
    mode: 'paint',
    tip: 'round',
    r: 0.042,
    opacity: 0.75,
    soft: 0.85,
    speed: 0.45,
    grain: 0,
    builtIn: true,
  },
];

export function kitLabel(kit: BrushKit, lang: Lang): string {
  return lang === 'en' ? kit.en : kit.vi;
}

/* ================================================================================================
 * 2 · TRƯỜNG THÊM ĐI KÈM MỘT NÉT
 * ============================================================================================== */

export interface StrokeExtra {
  /** id cây bút đã vẽ nét — để nói tên nó ra khi cần, và để chẩn đoán. */
  kit?: string;
  /** Họ cọ — thứ QUYẾT ĐỊNH cách dựng hình. Lưu theo nét chứ không tra lại từ `kit`: xoá một
   *  cây bút tự đặt không được phép làm đổi hình dạng những nét nó đã vẽ. */
  family?: BrushFamily;
  grain?: number;
  /**
   * HỆ SỐ BỀ RỘNG THEO TỪNG ĐIỂM (H3) — cùng số phần tử với số ĐIỂM của `pts`, không phải với
   * độ dài mảng `pts`. Giá trị quanh 1: <1 là chỗ kéo nhanh, >1 là chỗ kéo chậm.
   */
  sw?: number[];
}

export type KitStroke = PaintStroke & StrokeExtra;

/** Đọc trường thêm của một nét. Nét đời cũ trả về object rỗng — mọi field là undefined. */
export function extraOf(stroke: PaintStroke): StrokeExtra {
  return stroke as KitStroke;
}

/** Nét này có cần dựng dải biến thiên không (H3), hay vẫn là một `<path>` bề rộng cố định. */
export function isVariable(stroke: PaintStroke): boolean {
  const sw = extraOf(stroke).sw;
  if (!sw || sw.length < 2) return false;
  /* Mảng toàn 1 (bút speed = 0, hoặc nét thẳng giữ Shift) thì dựng dải là tốn công vô ích —
     đường `<path>` cũ cho ra đúng hình đó mà rẻ hơn và đã được duyệt mắt từ đợt trước. */
  for (const v of sw) if (v < 0.995 || v > 1.005) return true;
  return false;
}

/* ================================================================================================
 * 3 · TỐC ĐỘ KÉO → BỀ RỘNG NÉT (H3)
 * ============================================================================================== */

/**
 * Tốc độ coi là "kéo hết sức", px/ms. Đo bằng tay trên khung preview 900px: quét ngang cả khung
 * trong ~0.5s ≈ 1.8 px/ms. Lấy mốc này nên dải chậm (rê tỉa chi tiết, < 0.3 px/ms) nằm gọn ở
 * phần dày, còn quét dài là mảnh — đúng cảm giác cây bút lông.
 */
export const SPEED_REF = 1.8;
/** Bề rộng ở tốc độ 0 và ở tốc độ trần, TRƯỚC khi nhân theo `kit.speed`. */
const SLOW_MUL = 1.4;
const FAST_MUL = 0.35;

/**
 * Hệ số bề rộng cho một mẫu, từ tốc độ tức thời.
 *
 * Căn bậc hai chứ không tuyến tính: mắt phân biệt bề rộng theo TỈ LỆ, mà phần lớn thời gian vẽ
 * nằm ở dải chậm (< 0.4 px/ms). Tuyến tính thì cả dải đó dồn vào 20% đầu của biên độ và nét gần
 * như không đổi cho tới lúc quét thật nhanh; `sqrt` kéo dải chậm ra rộng hơn.
 */
export function speedMul(kitSpeed: number, pxPerMs: number): number {
  if (kitSpeed <= 0) return 1;
  const t = Math.sqrt(Math.min(1, Math.max(0, pxPerMs / SPEED_REF)));
  const raw = SLOW_MUL + (FAST_MUL - SLOW_MUL) * t;
  return 1 + (raw - 1) * Math.min(1, Math.max(0, kitSpeed));
}

/**
 * LÀM MƯỢT hệ số bề rộng — trung bình động mũ.
 *
 * Tốc độ tức thời của chuột người RẤT ồn: hai mẫu liền nhau có thể lệch 3× chỉ vì `pointermove`
 * bắn không đều nhịp. Đổ thẳng vào bề rộng là nét gợn sóng như răng cưa dọc. α = 0.28 (≈ hằng số
 * thời gian 3–4 mẫu) đủ để một cú dừng tay vẫn phình ra thấy rõ mà không rung.
 */
export const WIDTH_SMOOTH = 0.28;

/* ================================================================================================
 * 4 · HÌNH HỌC — DẢI BỀ RỘNG BIẾN THIÊN
 * ============================================================================================== */

const f1 = (v: number) => Math.round(v * 10) / 10;

/** Catmull-Rom qua một danh sách điểm px, trả về chuỗi các lệnh `C` (KHÔNG có `M` đầu). */
function crSegments(list: readonly (readonly [number, number])[]): string {
  const k = list.length;
  if (k < 2) return '';
  const at = (i: number) => list[Math.min(Math.max(i, 0), k - 1)];
  let d = '';
  for (let i = 0; i < k - 1; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${f1(c1x)} ${f1(c1y)},${f1(c2x)} ${f1(c2y)},${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d;
}

/**
 * NÉT BIẾN THIÊN → MỘT `<path>` KHÉP KÍN ĐỂ TÔ ĐẶC.
 *
 * ── VÌ SAO KHÔNG CẮT NÉT THÀNH NHIỀU ĐOẠN, MỖI ĐOẠN MỘT `stroke-width` ──────────────────────
 * Đó là cách rẻ nhất và là cách SAI. Repo đã trả giá đúng một lần cho họ lỗi này: "nét brush
 * hiển thị thành nhiều hình tròn chồng nối tiếp nhau, tạo cảm giác thiếu liền mạch"
 * (`strokePathD`, design.ts). Cắt đoạn cho ra đúng triệu chứng đó ở dạng khác — mỗi chỗ đổi bề
 * rộng là một bậc thang, và ở cọ to thì thấy rõ từng bậc.
 *
 * Nên đường đúng là dựng ĐƯỜNG BAO: mỗi điểm mẫu đẩy ra hai bên theo PHÁP TUYẾN một đoạn bằng
 * nửa bề rộng TẠI ĐIỂM ĐÓ, hai dãy điểm ấy nối lại bằng chính cung Catmull-Rom mà `strokePathD`
 * đang dùng (nên độ mượt y hệt), rồi hai đầu bịt bằng cung tròn. Kết quả là một hình khép kín
 * tô đặc — bề rộng đổi liên tục, không có một khớp nào.
 *
 * ── HAI CÁI BẪY ĐÃ TRÁNH ────────────────────────────────────────────────────────────────────
 *   · ĐIỂM TRÙNG: tiếp tuyến của hai điểm trùng nhau là vector 0 ⇒ pháp tuyến NaN ⇒ cả chuỗi
 *     `d` thành "NaN" và path biến mất KHÔNG một lời báo. Nên gộp điểm gần nhau dưới 0.1px.
 *   · CHIỀU CUNG NẮP: `sweep-flag` phải là 0. Pháp tuyến ở đây là (−ty, tx), tức bên "trái" nằm
 *     ở phía y DƯƠNG của màn hình; đi từ mép đó vòng qua ĐẦU nét sang mép kia là chiều góc GIẢM
 *     trong hệ toạ độ SVG. Đặt 1 thì nắp phình ngược về phía đuôi nét — hình vẫn kín, vẫn tô
 *     được, chỉ là đầu nét bị thắt lại một cách khó hiểu.
 */
export function ribbonPathD(
  pts: readonly number[],
  sw: readonly number[],
  w: number,
  h: number,
  halfPx: number,
): string {
  const n = Math.floor(pts.length / 2);
  if (n === 0) return '';

  const X: number[] = [];
  const Y: number[] = [];
  const R: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const px = pts[2 * i] * w;
    const py = pts[2 * i + 1] * h;
    const r = Math.max(0.3, halfPx * (sw[i] ?? 1));
    if (X.length) {
      const dx = px - X[X.length - 1];
      const dy = py - Y[Y.length - 1];
      if (dx * dx + dy * dy < 0.01) {
        // Điểm trùng: giữ bán kính LỚN hơn thay vì vứt — một cú dừng tay tại chỗ là chỗ nét
        // phải phình ra, mà nó lại đúng là chỗ sinh ra điểm trùng.
        R[R.length - 1] = Math.max(R[R.length - 1], r);
        continue;
      }
    }
    X.push(px);
    Y.push(py);
    R.push(r);
  }

  const m = X.length;
  if (m === 1) {
    // Bấm không kéo: một chấm tròn dựng bằng hai nửa cung. `M…A…A…Z` chứ không `M` trơ —
    // subpath rỗng thì Chrome không vẽ gì (cùng bài `strokePathD`).
    const r = R[0];
    return (
      `M${f1(X[0] - r)} ${f1(Y[0])}` +
      `A${f1(r)} ${f1(r)} 0 1 0 ${f1(X[0] + r)} ${f1(Y[0])}` +
      `A${f1(r)} ${f1(r)} 0 1 0 ${f1(X[0] - r)} ${f1(Y[0])}Z`
    );
  }

  const left: Array<readonly [number, number]> = [];
  const right: Array<readonly [number, number]> = [];
  for (let i = 0; i < m; i += 1) {
    const a = Math.max(0, i - 1);
    const b = Math.min(m - 1, i + 1);
    let tx = X[b] - X[a];
    let ty = Y[b] - Y[a];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    const nx = -ty;
    const ny = tx;
    left.push([X[i] + nx * R[i], Y[i] + ny * R[i]]);
    right.push([X[i] - nx * R[i], Y[i] - ny * R[i]]);
  }

  const rev = right.slice().reverse();
  const rEnd = R[m - 1];
  const rStart = R[0];
  return (
    `M${f1(left[0][0])} ${f1(left[0][1])}` +
    crSegments(left) +
    `A${f1(rEnd)} ${f1(rEnd)} 0 0 0 ${f1(right[m - 1][0])} ${f1(right[m - 1][1])}` +
    crSegments(rev) +
    `A${f1(rStart)} ${f1(rStart)} 0 0 0 ${f1(left[0][0])} ${f1(left[0][1])}Z`
  );
}

/* ================================================================================================
 * 5 · GOM NÉT THÀNH LOẠT
 * ============================================================================================== */

/**
 * Một LOẠT nét liên tiếp cùng (chế độ, độ mềm, độ ráp, kiểu trộn) — đơn vị dựng SVG.
 *
 * VÌ SAO PHẢI GOM: hai thứ ép cấu trúc.
 *   · TẨY. SVG không có `destination-out`. Cục tẩy dựng bằng `<mask>`: hình đã vẽ TRƯỚC nó chui
 *     vào một `<g mask>`, mask là "trắng toàn khung trừ vệt tẩy đen". Tức mỗi loạt tẩy bọc thêm
 *     MỘT tầng quanh những gì có trước nó, và nét vẽ SAU cú tẩy nằm ngoài tầng đó — đúng thứ tự
 *     thời gian của Photoshop. Gom nét tẩy liên tiếp vào một mask giữ độ lồng bằng SỐ LƯỢT ĐỔI
 *     cọ↔tẩy (thực tế vài lượt) chứ không bằng số nét (hàng trăm).
 *   · BLUR. `<filter>` là thứ đắt; một filter cho mỗi nét là hàng trăm filter. Cùng σ thì gom
 *     vào một `<g filter>`: các nét trong loạt composite bình thường với nhau rồi mới làm mềm
 *     biên của cả cụm — không có đường ráp.
 * Thêm HAI khoá chỉ đúng khi cả loạt cùng giá trị:
 *   · `grainPx` — một `<filter>` nhiễu phủ cả loạt; trộn cọ ráp với cọ nhẵn trong một loạt là
 *     làm ráp luôn cây bút kim;
 *   · `multiply` — `mix-blend-mode` đặt trên `<g>`; nét thường lọt vào nhóm nhân sẽ tối đi.
 *
 * σ làm tròn 0.1px để hai nét cùng cỡ, cùng độ mềm không tách loạt vì sai số dấu phẩy động.
 */
export interface KitRun {
  mode: PaintStroke['mode'];
  /** px — 0 nghĩa là loạt này không cần `feGaussianBlur`. */
  sigma: number;
  /** px — biên độ xô lệch của nhiễu; 0 nghĩa là không cần `feTurbulence`. */
  grainPx: number;
  multiply: boolean;
  strokes: KitStroke[];
}

/** Trần biên độ nhiễu: quá 8px thì nét không còn là nét, nó là một đám mây. */
const GRAIN_MAX_PX = 8;

export function kitRuns(strokes: readonly PaintStroke[], minSide: number): KitRun[] {
  const out: KitRun[] = [];
  for (const s of strokes) {
    if (s.pts.length < 2) continue;
    const x = extraOf(s);
    const sigma = Math.round(brushSigmaPx(s, minSide) * 10) / 10;
    /* Biên độ nhiễu theo BÁN KÍNH của chính cọ: cọ 4% khung và cọ 0.4% khung phải ráp TƯƠNG
       ĐƯƠNG, cùng lý do `brushSigmaPx` đo độ mềm theo bán kính. */
    const grainPx =
      x.grain && x.grain > 0
        ? Math.round(Math.min(GRAIN_MAX_PX, Math.max(0.6, x.grain * s.r * minSide * 0.45)) * 10) / 10
        : 0;
    const multiply = x.family === 'highlighter';
    const last = out[out.length - 1];
    if (last && last.mode === s.mode && last.sigma === sigma && last.grainPx === grainPx && last.multiply === multiply) {
      last.strokes.push(s);
    } else {
      out.push({ mode: s.mode, sigma, grainPx, multiply, strokes: [s] });
    }
  }
  return out;
}

/**
 * TẦN SỐ NỀN của `feTurbulence` cho một loạt ráp.
 *
 * Hạt nhiễu phải nhỏ hơn bề rộng nét, nếu không "ráp" thành "méo": một cọ 4px gặp nhiễu bước
 * 20px thì cả nét bị bẻ cong chứ không sờn mép. Nên tần số tỉ lệ NGHỊCH với biên độ đã tính.
 */
export function grainFrequency(grainPx: number): number {
  return Math.round((1 / Math.max(1.2, grainPx * 2.2)) * 1000) / 1000;
}

/* ================================================================================================
 * 6 · GỐC CỦA MỘT CÂY BÚT TỰ ĐẶT
 * ================================================================================================
 * Ở đây từng có `GLYPHS` — tám hình cây bút vẽ 3D bằng SVG (thân · mặt sáng · mặt tối · khoen
 * kim loại · ngòi ăn màu mực), khổ 26×92, dựng riêng cho thanh cọ nổi trên ảnh.
 *
 * ĐÃ GỠ 02/08 cùng với chính thanh đó. Nguyên văn Đại ca: *"hình 3d của bạn làm xấu, ko giống
 * của apple, nếu đã ko làm đc kĩ đẹp thì làm simple"*. Bảng Thiết kế giờ dùng ICON PHẲNG một
 * nét (xem `DesignPanel.KIT_ICON`), nên ba màu `barrel`/`wood`/`metal` của mỗi cây bút cũng đi
 * theo — chúng chỉ tồn tại để tô cái hình 3D đó.
 *
 * Thứ DUY NHẤT còn lại từ khu này là `baseKitId`: bút tự đặt có id dạng `custom:<gốc>:<số>` và
 * cả hai chỗ (đặt tên lúc nhân bản, chọn icon lúc vẽ dãy) đều cần đọc ra cái `<gốc>` đó.
 * ============================================================================================== */

/**
 * Id cây bút DỰNG SẴN mà một cây bút bắt nguồn từ đó.
 *
 * Bút dựng sẵn trả về chính nó. Bút tự đặt (`custom:<gốc>:<số>`) trả về gốc — người ta nhớ cây
 * bút của mình bằng DÁNG chứ không bằng tên, nên bản sao của cọ lông phải vẫn mang icon cọ lông.
 */
export function baseKitId(kit: BrushKit): string {
  if (BUILTIN_KITS.some((k) => k.id === kit.id)) return kit.id;
  const m = /^custom:([^:]+):/.exec(kit.id);
  return m && BUILTIN_KITS.some((k) => k.id === m[1]) ? m[1] : 'brush';
}

/* ================================================================================================
 * 7 · TRẠNG THÁI — CÂY ĐANG CẦM + BÚT TỰ ĐẶT, NHỚ QUA LẦN MỞ SAU
 * ================================================================================================
 * KHÔNG nằm trong `useDesignStore`: (1) store đó theo ẢNH và đi vào undo của tab Design, mà "cây
 * bút nào đang cầm" là cấu hình của MÁY — đổi ảnh không được đổi cọ, và Cmd+Z không được trả cọ
 * về cây trước; (2) `useDesignStore.ts` ngoài phạm vi sửa của đợt này. Dùng đúng khuôn của
 * `lib/i18n.ts` — `useSyncExternalStore` + localStorage, không Provider, không Context.
 * ============================================================================================== */

export const KIT_STORAGE_KEY = 'retouch.designBrushKits';

interface KitTweak {
  r?: number;
  opacity?: number;
  soft?: number;
  speed?: number;
}

interface KitState {
  activeId: string;
  /** Số Đại ca tự chỉnh, ĐÈ lên bút dựng sẵn. Lưu riêng chứ không chép cả cây bút: sửa mặc định
   *  của một cây bút ở bản sau vẫn tới được người dùng, chỉ trừ đúng con số họ đã đụng vào. */
  tweaks: Record<string, KitTweak>;
  custom: BrushKit[];
}

const EMPTY_STATE: KitState = { activeId: 'pencil', tweaks: {}, custom: [] };

function readState(): KitState {
  try {
    const raw = window.localStorage.getItem(KIT_STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    const p = JSON.parse(raw) as Partial<KitState>;
    return {
      activeId: typeof p.activeId === 'string' ? p.activeId : 'pencil',
      tweaks: p.tweaks && typeof p.tweaks === 'object' ? p.tweaks : {},
      /* Lọc theo hình dạng chứ không tin file: một mục hỏng trong localStorage (bản cũ, sửa tay,
         đồng bộ nửa chừng) không được phép làm sập cả tab Thiết kế. */
      custom: Array.isArray(p.custom) ? p.custom.filter(isKitShape) : [],
    };
  } catch {
    return EMPTY_STATE;
  }
}

function isKitShape(v: unknown): v is BrushKit {
  const k = v as BrushKit | null;
  return !!k && typeof k.id === 'string' && typeof k.r === 'number' && typeof k.family === 'string';
}

let state: KitState = readState();
const listeners = new Set<() => void>();

function commit(next: KitState): void {
  state = next;
  try {
    window.localStorage.setItem(KIT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* Chế độ riêng tư chặn localStorage — phiên này vẫn chạy đủ, chỉ là không nhớ lần sau. */
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/**
 * Danh sách bút ĐÃ ÁP số chỉnh tay. Có bộ nhớ đệm theo THAM CHIẾU của `state`: `useSyncExternalStore`
 * so sánh snapshot bằng `Object.is`, nên trả mảng mới mỗi lần gọi là vòng lặp render vô hạn.
 */
let kitsCache: { from: KitState; list: BrushKit[] } | null = null;

export function allKits(): BrushKit[] {
  if (kitsCache && kitsCache.from === state) return kitsCache.list;
  const list = [
    ...BUILTIN_KITS.map((k) => {
      const tw = state.tweaks[k.id];
      return tw ? { ...k, ...tw } : k;
    }),
    ...state.custom.map((k) => {
      const tw = state.tweaks[k.id];
      return tw ? { ...k, ...tw } : k;
    }),
  ];
  kitsCache = { from: state, list };
  return list;
}

export interface KitsView {
  kits: BrushKit[];
  active: BrushKit;
  activeId: string;
}

let viewCache: { from: KitState; view: KitsView } | null = null;

function buildView(): KitsView {
  if (viewCache && viewCache.from === state) return viewCache.view;
  const kits = allKits();
  const active = kits.find((k) => k.id === state.activeId) ?? kits[0];
  const view: KitsView = { kits, active, activeId: active.id };
  viewCache = { from: state, view };
  return view;
}

/** Hook đọc dãy bút + cây đang cầm. Mọi component gọi nó đều vẽ lại khi đổi bút. */
export function useBrushKits(): KitsView {
  return React.useSyncExternalStore(subscribe, buildView, buildView);
}

export function selectKit(id: string): void {
  if (state.activeId === id) return;
  commit({ ...state, activeId: id });
}

/** Ghi số chỉnh tay cho một cây bút (cả dựng sẵn lẫn tự đặt). */
export function tweakKit(id: string, patch: KitTweak): void {
  const cur = state.tweaks[id] ?? {};
  const next = { ...cur, ...patch };
  commit({ ...state, tweaks: { ...state.tweaks, [id]: next } });
}

/**
 * Nút **+**: nhân bản cây ĐANG CẦM thành một cây tự đặt và cầm luôn cây mới.
 *
 * Nhân bản chứ không dựng từ số 0: một cây bút trắng (r bao nhiêu? mềm bao nhiêu?) là bắt người
 * dùng cấu hình trước khi được vẽ nét đầu tiên. Nhân bản thì bấm **+** xong là vẽ được ngay, rồi
 * tỉa dần — đúng nhịp "thêm một cây giống cây này nhưng to hơn" mà người ta thực sự nghĩ.
 */
export function addCustomKit(base: BrushKit, name: { vi: string; en: string }): string {
  const rootId = baseKitId(base);
  const n = state.custom.length + 1;
  const id = `custom:${rootId}:${Date.now().toString(36)}`;
  const cur = allKits().find((k) => k.id === base.id) ?? base;
  const kit: BrushKit = {
    ...cur,
    id,
    vi: `${name.vi} ${n}`,
    en: `${name.en} ${n}`,
    builtIn: false,
  };
  commit({ ...state, custom: [...state.custom, kit], activeId: id });
  return id;
}

export function removeKit(id: string): void {
  if (BUILTIN_KITS.some((k) => k.id === id)) return;
  const custom = state.custom.filter((k) => k.id !== id);
  const tweaks = { ...state.tweaks };
  delete tweaks[id];
  commit({ ...state, custom, tweaks, activeId: state.activeId === id ? 'pencil' : state.activeId });
}

/* ================================================================================================
 * 8 · CẦU NỐI SANG `BrushSettings`
 * ============================================================================================== */

/**
 * Bộ số của một cây bút, dạng patch cho `setBrush`.
 *
 * `color` KHÔNG nằm ở đây, và đó là một quyết định: màu là thứ xuyên suốt mọi cây bút (Apple để
 * vòng màu NGOÀI dãy bút, dùng chung). Đổi bút mà màu nhảy về mặc định của bút là mất công chọn
 * màu vừa nãy. Riêng tẩy thì `mode: 'erase'` tự lo — nó không đọc màu.
 */
export function brushPatchOf(kit: BrushKit): {
  mode: PaintStroke['mode'];
  tip: BrushTip;
  r: number;
  opacity: number;
  soft: number;
} {
  return {
    mode: kit.mode,
    tip: kit.tip,
    r: Math.min(BRUSH_R_MAX, Math.max(BRUSH_R_MIN, kit.r)),
    opacity: kit.opacity,
    soft: kit.soft,
  };
}
