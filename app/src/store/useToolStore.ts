/**
 * STORE CÔNG CỤ CỌ — Healing và Liquify (01/08/2026).
 *
 * ==========================================================================================
 * VÌ SAO LÀ STORE RIÊNG, KHÔNG NHÉT VÀO `useStore`
 * ==========================================================================================
 * Đây là trạng thái PHIÊN, không phải nội dung ảnh: "đang cầm cọ nào", "cọ to bao nhiêu".
 * Nó KHÔNG được vào undo stack (Cmd+Z sau khi rà một nét phải lùi cái NÉT, không phải lùi
 * việc đổi cỡ cọ), KHÔNG vào preset, và KHÔNG gửi sang engine. `useDesignStore` đã đi đúng
 * đường này trước và ghi rõ lý do; đây là bản thứ hai của cùng lập luận.
 *
 * Cách bố trí giống hệt cặp `bgSpotPick` / `bgSpotRadius` đang có trong `useStore` cho cọ rà
 * phông — nút bật ở PANEL còn lớp bắt nét ở VIEWER, hai đầu của một công cụ cách nhau nửa cái
 * app, nên trạng thái phải nằm ở chỗ cả hai với tới được.
 *
 * ==========================================================================================
 * NỬA HEALING ĐÃ GỠ 30/08 — STORE NÀY GIỜ CHỈ CÒN LIQUIFY + CỌ MASK
 * ==========================================================================================
 * File này từng mang thêm `healBrush: 'off' | 'quick' | 'ai'` + `healRadius` + `healBusy` cùng
 * ba setter và một cặp hằng `HEAL_RADIUS_MIN/MAX`. Cả cụm là HOÁ THẠCH của bản Healing
 * một-công-cụ: `store/useHealStore.ts` đã thay nó nguyên khối (ba công cụ Photoshop + «Xoá vật
 * thể nền» V4), và chính đầu file đó ghi lời hẹn *«báo cáo có ghi lại việc gộp hai store làm
 * một khi ai đó được phép đụng file đó»*. Lượt này là lượt ấy.
 *
 * ĐO TRƯỚC KHI GỠ (grep toàn `app/src` + `app/scripts`, 30/08):
 *   · `healBusy` · `setHealBrush` · `setHealRadius` · `setHealBusy` · kiểu `HealBrush` — KHÔNG
 *     một lời gọi nào ngoài chính file này; `healBusy` thì `useHealStore` còn khai thẳng là cố
 *     ý không dựng lại («dựng thêm một cờ song song là dựng thêm một cờ có ngày quên tắt»).
 *   · `healBrush` — hai chỗ nhắc tên, cả hai là CHÚ THÍCH trong `useHealStore.ts`, không phải mã.
 *   · `healRadius` — mọi lần xuất hiện ngoài file này là một BIẾN KHÁC: `App.tsx:306` đọc
 *     `useHealStore((x) => x.radius)` rồi đặt tên cục bộ như vậy, `Viewer.tsx:323` là prop.
 *   · `HEAL_RADIUS_MIN/MAX` — `PortraitPanel.tsx:44` nhập từ `useHealStore`, không từ đây; hai
 *     bản trùng giá trị 0.003/0.06, bản ở đây chỉ còn phục vụ `setHealRadius` đã chết.
 *
 * KHÔNG ĐỔI HÀNH VI: hai lượt ghi `healBrush: 'off'` trong `setLiquifyOn`/`setMaskGroup` chỉ tắt
 * chính trường vừa gỡ. Khoá chéo THẬT với cọ vá vẫn nguyên và nằm ở hai chỗ khác — `useHealStore
 * .setTool` gọi ngược `setLiquifyOn(false)`/`setMaskGroup(null)`, và `useToolStore.subscribe`
 * cuối `useHealStore.ts` hạ `tool` xuống `'off'` khi Liquify/cọ mask được cầm lên.
 */
import { create } from 'zustand';

import { clamp } from '../lib/clamp';
import type { TatPickResult, WbPickResult } from '../lib/api';
import type { HSLParams } from '../lib/types';

/**
 * BẢY kiểu nắn + HAI kiểu canh — khớp một-một với `liquify.MODES` bên engine.
 *
 * Hộp thoại Warp của GIMP bày đúng bảy nút này và Đại ca gửi ảnh nó kèm câu "liquify cũng cần
 * đầy đủ chức năng". Bản trước chỉ có ba (`push`/`bloat`/`twirl`) với lý lẽ "cường độ âm là đủ" —
 * lý lẽ đó sai ở chỗ nó bắt người dùng suy ra một phép toán trong đầu trước khi bấm được cái nút
 * mình muốn. Giờ mỗi việc một nút, và `liquifyReverse` là công tắc riêng cho việc đảo chiều.
 */
export type LiquifyMode =
  | 'push' | 'bloat' | 'pucker' | 'twirl' | 'twirl_ccw' | 'smooth' | 'erase'
  /* HAI KIỂU CANH (RS-02, 18/09) — `freeze` tô vùng đóng băng, `thaw` gỡ. Không nằm trong «bảy
     kiểu nắn» của GIMP ở trên: chúng không nắn, chúng bảo những nét SAU mình đứng ngoài vùng đã
     tô. Khớp `liquify.GUARD_MODES`. */
  | 'freeze' | 'thaw';

/** Bán kính cọ theo tỉ lệ CẠNH DÀI ảnh — cùng đơn vị với `bgSpotRadius` và với engine.
 *  (`HEAL_RADIUS_MIN/MAX` đã gỡ 30/08 — bản sống ở `useHealStore.ts`, xem đầu file.) */
export const LIQUIFY_RADIUS_MIN = 0.01;
export const LIQUIFY_RADIUS_MAX = 0.25;
/* Cọ hiệu ứng tô cả VÙNG (mắt, nền da) chứ không tô vết — sàn/trần rộng hơn cọ vá một bậc. */
export const MASK_RADIUS_MIN = 0.005;
export const MASK_RADIUS_MAX = 0.3;

/**
 * SPACING — khoảng cách hai dấu cọ liên tiếp trên đường kéo, theo BÁN KÍNH.
 *
 * 0.45 là con số `SpotOverlay.STAMP_SPACING` đã chạy từ đầu, nên giữ làm mặc định: nét vẽ hôm
 * qua và hôm nay ra cùng một kết quả. Trần 1.50 chứ không phải 1.00 vì trên 1.00 mới là chỗ
 * thanh này có ích thật — hai dấu cọ không còn chạm nhau nữa và vệt kéo thành một chuỗi bướu
 * rời, thứ mà kiểu «làm mượt» sinh ra để chữa. Sàn 0.10 cho nét dày mượt nhất.
 */
export const LIQUIFY_SPACING_MIN = 0.10;
export const LIQUIFY_SPACING_MAX = 1.50;

/**
 * FLOW — số dấu cọ nhả ra MỖI GIÂY khi giữ yên chuột, ở mức 100.
 *
 * Đây là toàn bộ định nghĩa của thanh Flow, và nó cố ý là một con số đếm được chứ không phải một
 * tỉ lệ mơ hồ: Flow 50 = 10 dấu/giây, giữ hai giây là 20 dấu. Engine không đọc tham số này —
 * những dấu đó đi thẳng vào danh sách chấm của nét, nên "giữ lâu thì mạnh dần" là kết quả của
 * phép cộng chứ không phải một nhánh code riêng.
 */
export const LIQUIFY_FLOW_HZ_AT_100 = 20;

/**
 * BA CỠ Ô CỦA ỐNG HÚT CÂN BẰNG TRẮNG (HM-RT-01) — bán kính theo tỉ lệ CẠNH DÀI ảnh, cùng đơn vị cọ.
 *
 * RawTherapee bày năm cỡ ô vuông 2–32 px trên ảnh gốc; SKY lấy mẫu trên ảnh nguồn khổ xem thử
 * (1600 px cạnh dài) nên ba cỡ là đủ phủ cùng dải: Nhỏ ≈ 3 px bán kính (~30 pixel — một chấm
 * thẻ xám nhỏ trong ảnh toàn thân), Vừa ≈ 8 px (~200 pixel — mặc định), Lớn ≈ 19 px (~1 100 pixel
 * — mảng váy/phông, trung bình nhiễu tốt nhất). Engine kẹp [0,001; 0,05] (`lay_mau.R_MIN/R_MAX`).
 */
export type WbPickSize = 'nho' | 'vua' | 'lon';
export const WB_PICK_RADIUS: Readonly<Record<WbPickSize, number>> = { nho: 0.002, vua: 0.005, lon: 0.012 };

/** Lần chấm gần nhất — CHỈ để panel nói lại kết quả. `kq: null` + `loi` = engine không trả lời. */
export interface WbPickNote {
  photoId: string;
  kq: WbPickResult | null;
  loi?: string;
}

/**
 * KÉO TRỰC TIẾP TRÊN ẢNH — TAT (HM-RT-09). Nhóm nào đang cầm công cụ: `hsl` (kéo đổi Saturation/Hue/
 * Luminance của dải dưới con trỏ) hoặc `curve` (kéo dời điểm đường cong ở đúng tông dưới con trỏ).
 */
export type TatNhom = 'hsl' | 'curve' | 'levels';
/**
 * Lời nhắn của lần tự cân / ống hút Levels gần nhất (HM-RT-10/11) — CHỈ để panel nói lại điều đáng nói (không tìm
 * được vùng xám, mẫu đã chạm điểm đen/trắng, engine im). Lần thành công trơn không để lại chữ.
 */
export interface LevelsNote {
  photoId: string;
  loai: 'auto' | 'pick';
  /** Mã câu (`'khong-trung-tinh' | 'ngoai-dai' | 'cham-tran' | 'ngoai-anh' | 'im'`). */
  ma: string;
}
/** Kênh đường cong đang hiện trong ô vẽ — cùng bốn giá trị `CurveChannel` của `CurveEditor`. */
export type KenhCong = 'rgb' | 'r' | 'g' | 'b';
/** Lần lấy mẫu gần nhất dưới con trỏ (rê hoặc nhấn). `kq: null` = engine không trả lời. */
export interface TatMau {
  photoId: string;
  x: number;
  y: number;
  kq: TatPickResult | null;
}

export interface ToolState {
  liquifyOn: boolean;
  liquifyMode: LiquifyMode;
  liquifyRadius: number;
  /**
   * 0..100. UNIPOLAR từ 01/08: hướng đã nằm trong TÊN KIỂU (`pucker` là co, `twirl_ccw` là xoáy
   * ngược) và trong công tắc `liquifyReverse`. Engine vẫn đọc được số âm để mở preset cũ, nhưng
   * bảng điều khiển không phát ra số âm nữa — ba đường để nói cùng một điều là ba chỗ để hiểu sai.
   */
  liquifyStrength: number;
  /** Khoảng cách hai dấu cọ, theo bán kính. */
  liquifySpacing: number;
  /** 0..100. 0 = không tích luỹ khi giữ yên chuột. */
  liquifyFlow: number;
  /** Công tắc đảo chiều — nhân −1 vào hướng của kiểu đang cầm. */
  liquifyReverse: boolean;

  /**
   * CỌ TÔ HIỆU ỨNG CỤC BỘ (P0 đợt 9) — id nhóm đang cầm cọ ('sharpen', …), `null` = không cầm.
   * Một cọ dùng chung cho MỌI nhóm, đúng model mask chung bên `engine/retouch/localmask.py`:
   * nhóm nào đang cầm nằm ở ĐÂY, còn nét đã vẽ nằm trong `params.local.strokes` của ảnh.
   */
  maskGroup: string | null;
  /** Session-only full-frame view for generative masked edits. Never persisted. */
  aiImageFullFrame: boolean;
  maskRadius: number;
  /** Đang ở chế độ TÔ BỚT — nét vẽ ra mang `erase: true`. */
  maskErase: boolean;

  /**
   * ỐNG HÚT CÂN BẰNG TRẮNG (HM-RT-01) — đang cầm hay không, cỡ ô, và lần chấm gần nhất. Trạng thái
   * PHIÊN như mọi cây cọ ở đây: không undo, không preset, không sang engine. Hai con số ống hút
   * giải ra thì đi vào cây params qua `useStore.applyWhiteBalancePick` (một bước undo).
   */
  wbPick: boolean;
  wbPickSize: WbPickSize;
  wbPickBusy: boolean;
  wbPickNote: WbPickNote | null;

  /**
   * TAT (HM-RT-09) — trạng thái PHIÊN như mọi cây cọ ở đây. `tat` = nhóm đang cầm (null = không cầm);
   * `tatMau` = mẫu dưới con trỏ (panel vẽ chấm trên đường cong / tên dải từ đây).
   *
   * `hslDai` / `curveKenh` = dải HSL và kênh đường cong ĐANG HIỆN trong panel Màu. Trước HM-RT-09 hai giá trị
   * này là state cục bộ của `ColorPanel`; công cụ kéo trên ảnh phải ĐỌC kênh (điểm chèn vào đường nào) và
   * GHI dải (khoá dải ⇒ panel nhảy tới dải ấy), nên chúng dời về đây — MỘT chỗ, không bản sao.
   */
  tat: TatNhom | null;
  tatMau: TatMau | null;
  hslDai: keyof HSLParams;
  curveKenh: KenhCong;
  /**
   * LEVELS XẾP CHỒNG (HM-RT-11): bộ đang hiện trong nhóm Levels (RGB = bộ chung, R/G/B = bộ kênh — như ô Channel
   * của Photoshop) và ống hút đang cầm khi `tat === 'levels'`. `levelsBan` = đang chờ engine (tự cân / ống hút).
   */
  levelsKenh: KenhCong;
  levelsOngHut: 'den' | 'xam' | 'trang';
  levelsBan: boolean;
  levelsNote: LevelsNote | null;

  /**
   * NGƯỜI ĐANG TRANG ĐIỂM (G2 — chọn mặt nhiều người). `null` = bộ chung cho mọi khuôn mặt.
   * Nằm ở store phiên (không vào undo/preset) để `MakeupPanel` (dãy chip) và `Viewer` (bấm thẳng
   * vào khuôn mặt trên ảnh) đồng bộ hai chiều.
   */
  makeupFaceIndex: number | null;

  setLiquifyOn(on: boolean): void;
  setLiquifyMode(mode: LiquifyMode): void;
  setLiquifyRadius(r: number): void;
  setLiquifyStrength(s: number): void;
  setLiquifySpacing(v: number): void;
  setLiquifyFlow(v: number): void;
  setLiquifyReverse(on: boolean): void;
  setMaskGroup(group: string | null): void;
  setMaskRadius(r: number): void;
  setMaskErase(on: boolean): void;
  setWbPick(on: boolean): void;
  setWbPickSize(size: WbPickSize): void;
  setWbPickBusy(busy: boolean): void;
  setWbPickNote(note: WbPickNote | null): void;
  setTat(nhom: TatNhom | null): void;
  setTatMau(mau: TatMau | null): void;
  setHslDai(dai: keyof HSLParams): void;
  setCurveKenh(kenh: KenhCong): void;
  setLevelsKenh(kenh: KenhCong): void;
  /** Cầm ống hút Levels `diem` (= `setTat('levels')` + chọn loại); gọi lại đúng loại đang cầm ⇒ nhả. */
  setLevelsOngHut(diem: 'den' | 'xam' | 'trang'): void;
  setLevelsBan(ban: boolean): void;
  setLevelsNote(note: LevelsNote | null): void;
  setMakeupFaceIndex(index: number | null): void;
}

export const useToolStore = create<ToolState>((set) => ({
  /* BỐN SỐ NÀY DO ĐẠI CA CHỐT, KHÔNG PHẢI DO ĐO — đừng "chỉnh lại cho hợp lý".
     Nguyên văn 01/08: "defaul setting tôi muốn size = 4.0, amount = 25, flow = 25,
     spacing = 0.45".

     `liquifyRadius` lưu theo TỈ LỆ cạnh dài, còn màn hình hiện `radius × 100` — nên "4.0" trên
     thanh trượt là `0.04` ở đây. Ai đọc hai con số này mà tưởng lệch nhau thì xem
     `ReshapePanel.tsx` chỗ `display={(radius * 100).toFixed(1)}`.

     0.04 = 64 px ở khổ xem trước 1600px, cỡ một phần tư gò má. Bản đầu để 0.08 với lý lẽ "cọ
     nắn phải to hơn cọ vá hẳn một bậc" — lý lẽ ấy không sai, nhưng Đại ca là người kéo nó hàng
     ngày và đã chọn nhẹ tay hơn: cọ nhỏ và biên độ thấp thì sửa được chỗ nhỏ, còn muốn mạnh thì
     kéo thêm vài nhát. Ngược lại thì không có đường lui. */
  liquifyOn: false,
  liquifyMode: 'push',
  liquifyRadius: 0.04,
  liquifyStrength: 25,
  liquifySpacing: 0.45,
  /* Flow 25 = 5 dấu/giây. Giữ yên một nhịp thở (~1 giây) là mạnh thêm chừng một phần tư một cú
     bấm — đủ để cảm được là nó đang tích, chưa đủ để vọt. Đặt 0 thì thanh Flow trông như hỏng. */
  liquifyFlow: 25,
  liquifyReverse: false,

  /* 0.05 = 80 px trên khung xem 1600px — cỡ một hốc mắt. Cọ này tô VÙNG ảnh hưởng, không tô
     vết, nên mặc định to hơn hẳn cọ vá (0.012). */
  maskGroup: null,
  aiImageFullFrame: false,
  maskRadius: 0.05,
  maskErase: false,

  wbPick: false,
  wbPickSize: 'vua',
  wbPickBusy: false,
  wbPickNote: null,

  tat: null,
  tatMau: null,
  /* Hai mặc định cũ của `ColorPanel` (Orange — dải của tông da; RGB), giữ nguyên khi dời chỗ. */
  hslDai: 'orange',
  curveKenh: 'rgb',
  levelsKenh: 'rgb',
  levelsOngHut: 'den',
  levelsBan: false,
  levelsNote: null,
  makeupFaceIndex: null,

  /* Cầm cọ Liquify thì NHẢ cọ mask, và ngược lại — hai lớp bắt nét cùng nằm đè lên ảnh, bật cả
     hai là cú bấm rơi vào lớp nào tuỳ thứ tự dựng cây, tức một hành vi không giải thích được cho
     người dùng. Cọ VÁ là chiều thứ ba của cùng khoá ấy: nó sống ở `useHealStore`, và chỗ nghe
     nằm bên đó (`useToolStore.subscribe` cuối file) vì chỉ phía ấy biết cả hai store. */
  setLiquifyOn(on) {
    set(on ? { liquifyOn: true, maskGroup: null, wbPick: false, tat: null, tatMau: null } : { liquifyOn: false });
  },
  setLiquifyMode(mode) {
    set({ liquifyMode: mode });
  },
  setLiquifyRadius(r) {
    set({ liquifyRadius: clamp(r, LIQUIFY_RADIUS_MIN, LIQUIFY_RADIUS_MAX) });
  },
  setLiquifyStrength(s) {
    set({ liquifyStrength: clamp(Math.round(s), 0, 100) });
  },
  setLiquifySpacing(v) {
    set({ liquifySpacing: clamp(v, LIQUIFY_SPACING_MIN, LIQUIFY_SPACING_MAX) });
  },
  setLiquifyFlow(v) {
    set({ liquifyFlow: clamp(Math.round(v), 0, 100) });
  },
  setLiquifyReverse(on) {
    set({ liquifyReverse: on });
  },

  /* Cầm cọ hiệu ứng thì NHẢ hai cọ kia — cùng lý do khoá chéo ở `setHealBrush`: các lớp bắt nét
     cùng đè lên ảnh. Cọ vá của `useHealStore` được nhả qua `subscribe` bên file đó (nó biết cả
     hai store, ở đây không import ngược để tránh vòng). */
  setMaskGroup(group) {
    set(group === null ? { maskGroup: null } : { maskGroup: group, liquifyOn: false, wbPick: false, tat: null, tatMau: null });
  },
  setMaskRadius(r) {
    set({ maskRadius: clamp(r, MASK_RADIUS_MIN, MASK_RADIUS_MAX) });
  },
  setMaskErase(on) {
    set({ maskErase: on });
  },

  /* Cầm ống hút thì NHẢ hai cọ kia — cùng khoá chéo: lớp bắt chuột của ống hút đè lên ảnh y như
     lớp cọ, bật cả hai thì cú bấm rơi vào lớp nào tuỳ thứ tự cây. Cọ VÁ được nhả qua `subscribe`
     bên `useHealStore.ts` (nó nghe `maskGroup`/`liquifyOn`; ống hút chỉ sống ở tab Màu, cọ vá ở
     tab Chân dung, và đổi tab là `nhaCoNgoaiStore` nhả tất). */
  setWbPick(on) {
    set(on ? { wbPick: true, maskGroup: null, liquifyOn: false, tat: null, tatMau: null } : { wbPick: false });
  },
  setWbPickSize(size) {
    set({ wbPickSize: size });
  },
  setWbPickBusy(busy) {
    set({ wbPickBusy: busy });
  },
  setWbPickNote(note) {
    set({ wbPickNote: note });
  },

  /* Cầm TAT thì NHẢ ba cọ kia (cùng khoá chéo: lớp bắt chuột của TAT đè lên ảnh). Đổi nhóm HSL ↔ Curves
     là đổi công cụ — mẫu cũ bỏ (chấm của nhóm này không có nghĩa ở nhóm kia). Nhả ⇒ bỏ mẫu: chấm trên
     đường cong chỉ sống khi đang cầm. */
  setTat(nhom) {
    set(nhom === null
      ? { tat: null, tatMau: null }
      : { tat: nhom, tatMau: null, maskGroup: null, liquifyOn: false, wbPick: false });
  },
  setTatMau(mau) {
    set({ tatMau: mau });
  },
  setHslDai(dai) {
    set({ hslDai: dai });
  },
  setCurveKenh(kenh) {
    set({ curveKenh: kenh });
  },
  setLevelsKenh(kenh) {
    set({ levelsKenh: kenh });
  },
  /* Cầm ống hút Levels = cầm TAT nhóm 'levels' (cùng khoá chéo, cùng lớp bắt chuột, cùng Esc/đổi tab nhả) +
     nhớ loại điểm. Đổi loại khi đang cầm = đổi loại, vẫn cầm; bấm lại đúng loại đang cầm = nhả. */
  setLevelsOngHut(diem) {
    set((s) => (s.tat === 'levels' && s.levelsOngHut === diem
      ? { tat: null, tatMau: null }
      : { tat: 'levels', levelsOngHut: diem, tatMau: s.tat === 'levels' ? s.tatMau : null,
          maskGroup: null, liquifyOn: false, wbPick: false }));
  },
  setLevelsBan(ban) {
    set({ levelsBan: ban });
  },
  setLevelsNote(note) {
    set({ levelsNote: note });
  },
  setMakeupFaceIndex(index) {
    set({ makeupFaceIndex: index });
  },
}));
