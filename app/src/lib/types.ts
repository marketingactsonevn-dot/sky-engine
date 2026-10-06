/**
 * CÂY THAM SỐ VÀ CÁC KIỂU CỦA PHIÊN LÀM VIỆC.
 *
 * File này là bản dịch 1-1 của `engine/retouch/params.py` sang TypeScript, cộng thêm các kiểu mô
 * tả một phiên làm việc (ảnh, preview, job export). Không có logic UI ở đây, và không có lời gọi
 * mạng nào — `lib/api.ts` giữ phần đó.
 *
 * ============================================================================================
 * VÌ SAO MỘT FILE "types" LẠI CHỨA CẢ GIÁ TRỊ MẶC ĐỊNH VÀ VÀI HÀM THUẦN
 * ============================================================================================
 * Vì mặc định LÀ một phần của schema. `SkinParams.high_frequency` mặc định 10, `low_frequency`
 * mặc định 50, `sculpt_features`/`sculpt_contours` mặc định 80 — bốn slider KHÔNG khởi điểm ở 0.
 * `resetGroup()` phải trả chúng về đúng những số đó. Nếu bảng mặc định nằm ở
 * một file khác với khai báo kiểu, hai bên sẽ lệch nhau trong im lặng, và triệu chứng là một nút
 * Reset trả slider về 0 thay vì về 10.
 *
 * `SUBJECT_PRESETS` ("giá trị mặc định theo nhóm chủ thể") thì KHÔNG chép tay: nó sinh từ bảng của
 * `params.py` vào `presetChuThe.sinh.ts` — engine là chủ, Auto và chip đọc cùng bộ số (`TAY-A2`).
 *
 * ============================================================================================
 * HAI KIỂU SLIDER — QUY ƯỚC LẤY TỪ EVOTO, KHÔNG ĐƯỢC TRỘN
 * ============================================================================================
 *   unipolar   0 … 100     retouch (xoá mụn, giảm quầng thâm, làm mịn) — núm nằm bên TRÁI
 *   bipolar  -100 … 100    warp   (bóp mặt, chỉnh dáng)                — núm nằm GIỮA
 *
 * Kiểu của từng trường KHÔNG suy ra được từ file này (một `number` là một `number`); nó nằm ở
 * `PARAM_MAP` bên phía panel, dựng theo bảng §8. Ở đây chỉ có hình dạng và mặc định.
 */

/* ══════════════════════════════════════════════════════════════════════════════════════════
   «§» ANCHORS IN THIS FILE — TWO SPECS, BOTH DELETED, NO COPY LEFT TO READ
   ══════════════════════════════════════════════════════════════════════════════════════════
   This file mirrors `engine/retouch/params.py` 1:1, so it cites both original specs. Both are
   deleted and not in Git history. The anchors stay as topic labels:

     · LETTER anchors — «§A.4», «§B.7», «§B.8», «§C-3», «§D.16», «§D.19», «§D.23», «§D.24»,
       «§E.25», «§E.26» → the original Makeup-tab spec
       (§A scope · §B LIPS · §C the other groups · §D UI & behaviour 13–24 · §E engineering &
        acceptance 25–27 · §F LUT session · §G rollout order)

     · NUMBER anchors — «§1.2», «§3.2», «§3.3», «§3.4», «§4», «§5.4», «§7.1», «§8», «§8.1»
       → the original screen spec (index at the top of `src/App.tsx`); §8 is the **UI ↔
       `params.py` mapping table** — the very table this file mirrors

   ⚠ Never attach a live doc name to them: an anchor that names a rule file (`docs/BAY-*.md`) is graded
   by `check:anchor` against that file's real headings, and these old numbers would fail it.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

import type { Analysis, JobOutput, JobState } from './api';
/* CHỈ kiểu — `lib/collage.ts` không import ngược lại file này, nên không có vòng nào; và
   `verbatimModuleSyntax` xoá dòng import type lúc build nên lúc chạy cũng không có cạnh nào. */
import type { CollageDoc } from './collage';
/* HM-RT-14: snapshot có tên của một ảnh — kiểu sống ở `lib/snapshot.ts` (import KIỂU, không vòng lúc chạy). */
import type { PhotoSnapshot } from './snapshot';
/* CHỈ kiểu (HM-KT-15) — `HistoryEntry.design` mang ảnh chụp doc Thiết kế; `lib/design.ts` không
   import file này nên không có vòng nào, và dòng này bị xoá lúc build như dòng trên. */
import type { DesignDoc } from './design';
/* HM-RT-11 — `lib/levelsXepChong.ts` chỉ `import type` từ file này ⇒ không có cạnh vòng lúc chạy. */
import { chuanHoaLevels, chuanHoaLevelsTrong, laDangCu } from './levelsXepChong';
/* CHỈ kiểu (HM-AI-04) — `Photo.goiY`; `lib/goiYLoc.ts` chỉ import KIỂU từ file này, xoá lúc build. */
import type { GoiYLoc } from './goiYLoc';
/* FILE SINH từ `params.py` (`TAY-A2`) — không import gì, không cạnh vòng. */
import { SUBJECT_PRESETS_SINH } from './presetChuThe.sinh';

/* Ba kiểu này đã được khai báo đúng một lần trong `lib/api.ts` — nơi biết hình dạng của service.
 * Khai lại ở đây là tạo ra hai định nghĩa sẽ lệch nhau sau lần đầu tiên Python đổi một trường. */
export type { Analysis, Health, JobOutput, JobState, TuningKnob } from './api';

/* ================================================================================================
 * 1. CÂY THAM SỐ — mirror của `retouch/params.py`
 * ============================================================================================== */

/** Camera-Raw. Chạy trên float32 linear, TRƯỚC mọi thao tác chân dung. */
export interface ColorParams {
  temperature: number;
  tint: number;
  /** EV, bipolar −5…+5 bước 0.05 — khoảng riêng, không phải −100…100. */
  exposure: number;
  /**
   * Brilliance kiểu iPhone. Bipolar −100…100, mặc định 0.
   *
   * KHÔNG phải một đường cong toàn ảnh. Đo từ video Đại ca quay màn hình iPhone (08/2026, chân
   * dung studio 1206×2622, khớp khung ±0,05 px): ở +100, cùng một độ sáng vào 0,66 cho ra
   * 0,651 khi xung quanh tối nhưng 0,511 khi xung quanh sáng — biên độ 0,140 CỦA VÙNG lớn hơn
   * cả hiệu ứng toàn ảnh 0,053. Nên nó là phép nắn tông CỤC BỘ, bán kính hiệu dụng 6–10% cạnh
   * dài; nếu ai đó cài nó thành một đường cong toàn ảnh thì thanh này trùng y hệt
   * Highlights/Shadows đã có ngay bên dưới, tức thêm một thanh vô nghĩa.
   *
   * Ở 0 engine phải trả ảnh TRÙNG BIT với khi không có trường này — đó là điều kiện để
   * `color.touched()` bên engine vẫn nói "chưa ai động vào" trên ảnh mặc định.
   */
  brilliance: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  /** KHÔNG phải `skin.texture`. Cùng nhãn, khác trường, khác section. Xem §8.1. */
  texture: number;
  /** KHÔNG phải `skin.clarity`. Như trên. */
  clarity: number;
  dehaze: number;
  vibrance: number;
  saturation: number;
  /** Đường dẫn file `.cube`. */
  lut_path: string;
  /**
   * LUT strength 0..100 — the APP default is 50 (Boss order, replacing the old 100: the bundled
   * LUTs were built for log footage, so full strength on a JPEG is too heavy).
   *
   * Sinh đôi của `ColorParams.lut_amount` bên `engine/retouch/params.py` — bên đó default vẫn
   * 100 và KHÔNG cần khớp: app luôn gửi params đầy đủ từ TEMPLATE nên khoá này không bao giờ
   * vắng mặt trong payload; default engine chỉ chạm tới khi dict THIẾU khoá. Ở 100 engine đi
   * nhánh thoát sớm của `apply_cube()` nên ảnh TRÙNG BIT với hành vi trước khi có trường này —
   * đã đo, 0/5.121.600 kênh lệch; ảnh KHÔNG chọn LUT thì lut_amount không có tác dụng nào.
   */
  lut_amount: number;
  /**
   * «Bảo vệ da & đỏ» của Saturation (HM-RT-06), 0..100. Sinh đôi của `ColorParams.saturation_skin_protect`
   * bên `engine/retouch/params.py`. 0 = nhân đều như trước (TRÙNG BIT); chỉ có tác dụng khi `saturation`
   * DƯƠNG — trường PHỤ (`color.TRUONG_PHU` bên engine): một mình nó không mở chuỗi Camera Raw.
   */
  saturation_skin_protect: number;
  /**
   * GIAI ĐOẠN ÁP LOOK (HM-RT-31) — sinh đôi của `ColorParams.lut_stage` bên `engine/retouch/params.py`.
   * `'mau'` (mặc định) = LUT đứng cuối chuỗi màu như mọi bản trước, TRƯỚC son / nhuộm tóc / phông (trùng bit);
   * `'cuoi'` = LUT áp ở bước hoàn thiện muộn (sau phông, trước làm nét) nên son/tóc/phông cũng ăn look.
   * Giá trị lạ ⇒ `'mau'` (engine `color.giai_doan_look`). Công tắc ở tab LUT.
   */
  lut_stage: LutStage;
  /* ── TÔNG CỤC BỘ (HM-RT-07) — `engine/retouch/tong_cuc_bo.py`. Bảy thanh bipolar −100…100, 0 = engine bỏ qua
     bước (trùng bit). KHÔNG GIAN (mặt nạ đọc độ sáng NỀN) ⇒ `laNhomMauLut` cho cú kéo đi khung nét, không đi khối
     LUT (bản khai sinh `khaiLoaiPhep.ts`). Vắng cờ `/health` `toneLocal` ⇒ tab Màu giấu cả nhóm. */
  /** Vùng sáng theo VÙNG — cùng thang với `highlights`, giữ khối. */
  local_highlights: number;
  /** Vùng tối theo VÙNG — cùng thang với `shadows`, giữ khối. */
  local_shadows: number;
  /** Cân tông, dải −8 EV tính từ trắng (và mọi thứ tối hơn). */
  toneeq_m8: number;
  toneeq_m6: number;
  toneeq_m4: number;
  toneeq_m2: number;
  /** Dải 0 EV (trắng) và sáng hơn. */
  toneeq_0: number;
}

/** Hai giai đoạn áp look — bản sao của `color.GIAI_DOAN_LOOK` (engine), phần tử đầu là mặc định. */
export const LUT_STAGES = ['mau', 'cuoi'] as const;
export type LutStage = (typeof LUT_STAGES)[number];

/**
 * ĐEN TRẮNG sáu kênh kiểu Photoshop + phủ màu (HM-RT-05) — khớp một-một `BwParams` bên `engine/retouch/params.py`.
 * Engine chạy nó ở bước HOÀN THIỆN MUỘN (sau phông, sau look «cuối chuỗi», trước làm nét) — không trong chuỗi
 * màu, nên kéo nhóm này đi khung nét. `on = false` ⇒ trùng bit mọi bản trước.
 */
export interface BwParams {
  on: boolean;
  /** Sáu trọng số, % — khoảng −200…300; mặc định Photoshop 40/60/40/60/20/80. */
  reds: number;
  yellows: number;
  greens: number;
  cyans: number;
  blues: number;
  magentas: number;
  /** Phủ màu: sắc 0..360°, độ đậm 0..100 (0 = xám thuần). Độ sáng giữ đúng mức xám. */
  tint_hue: number;
  tint_sat: number;
  /** Cường độ 0..100 — pha ảnh xám với ảnh màu ngay trước bước này. */
  amount: number;
}

/** Sáu kênh theo thứ tự `bw.KENH` bên engine (gate `check:retouch:bw` so hai bản). */
export const BW_CHANNELS = ['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas'] as const;
export type BwChannel = (typeof BW_CHANNELS)[number];

/** Cờ `/health.features` của engine biết nhóm `bw` + `color.lut_stage` (HM-RT-05 + HM-RT-31). */
export const HOAN_THIEN_MUON_FEATURE = 'hoanThienMuon';

/** Cờ `/health.features` của engine biết bảy trường tông cục bộ + `POST /tone/bands` (HM-RT-07). */
export const TONE_LOCAL_FEATURE = 'toneLocal';

/** Cờ `/health.features` của engine biết `local.layers` — lớp chỉnh cục bộ gradient/tròn (HM-RT-08). */
export const LOCAL_ADJ_FEATURE = 'localAdj';

/**
 * PHỤC HỒI TÓC (05/09, feedback R2 §3.2) — hai núm của `engine/retouch/hairrestore.py`, unipolar
 * 0..100, mặc định 0. Khớp một-một với `HairRestoreParams` bên `engine/retouch/params.py`.
 * PHẢI có mặt ở CẢ BA chỗ (interface này · `PARAM_GROUPS` · `TEMPLATE`), nếu không `toPlainParams`
 * không chép và hai thanh câm — đúng ca `restore` từ 04/09 tới 05/09 ghi ngay trên `RestoreParams`.
 */
export interface HairRestoreParams {
  /** Mượt: trải nhiễu ngang sợi dọc hướng sợi đo được. */
  smooth: number;
  /** Dày: lấp da đầu lộ bằng màu tóc lân cận; tự tắt khi tóc cùng màu da. */
  fullness: number;
}

export interface SkinToneParams {
  unify_face: number;
  unify_body: number;
  temperature: number;
  tint: number;
  radiance: number;
  rosy: number;
}

export interface BlemishParams {
  /** Tóc con (thanh «Stray Hair Removal», nhóm panel 'cleanup' — vẫn là trường của `blemish`
   *  bên engine, xem `params.py`). RÀNG BUỘC SỐNG CÒN: trường phải có mặt CẢ Ở ĐÂY lẫn trong
   *  `TEMPLATE.blemish`, vì `toPlainParams` chỉ chép các khoá của TEMPLATE — thiếu một trong
   *  hai là slider kéo được, lưu được, mà giá trị KHÔNG BAO GIỜ rời khỏi app (lỗi đã bắt
   *  09/08/2026: engine nhận 0.0 ở mọi vị trí thanh). */
  stray_hair: number;
  blemish_amount: number;
  /** Trọng số, không phải cường độ: chỉ có nghĩa khi `blemish_amount > 0`. */
  acne_weight: number;
  freckle_weight: number;
  /** MẶC ĐỊNH TẮT và phải giữ nguyên như vậy — nốt ruồi là đặc điểm nhận diện của một người. */
  remove_moles: boolean;
  reduce_shine: number;
  dark_circles: number;
  eye_bags: number;
  nostril_cleanup: number;
  lip_flakes: number;
  /** CHỌN TỪNG ĐỐM (SPOT-01, 18/09) — những đốm bộ dò định xoá mà Boss đã TẮT bằng tay. Mảng
   *  phẳng `[x, y, r, …]` ở hệ chuẩn hoá của KHUNG CHƯA BIẾN ĐỔI (r theo cạnh dài): danh tính
   *  HÌNH HỌC, không bao giờ là chỉ số danh sách dò. Luật ghép: `lib/chonDom.ts` ↔
   *  `engine/retouch/spotpick.py`. ĐI THEO ẢNH, KHÔNG THEO PRESET (luật §C-3, cùng `heal.strokes`)
   *  — xem `SECTION_SCOPE.portrait` và `applySubjectPreset`. */
  spots_off: number[];
}

export interface WrinkleParams {
  forehead: number;
  eleven_lines: number;
  eye_wrinkles: number;
  nasal: number;
  smile_line_l: number;
  smile_line_r: number;
  cheek: number;
  marionette: number;
  perioral: number;
  neck: number;
}

export interface SkinParams {
  freq_sep: number;
  /** Mặc định 10, KHÔNG phải 0. */
  high_frequency: number;
  /** Mặc định 50, KHÔNG phải 0. */
  low_frequency: number;
  textured_smoothing: number;
  skin_softening: number;
  /**
   * Phương pháp của thanh `freq_sep` (HM-RT-21): tách tần số hai dải (mặc định, hành vi cũ) hoặc tháp à trous
   * sáu tầng (`engine/retouch/cbdl.py`). Ba thanh `cbdl_*` chỉ được đọc ở `'cbdl'`.
   */
  smooth_method: SkinSmoothMethod;
  /** Tầng 1–2 (lỗ chân lông) — mặc định 0 = giữ. */
  cbdl_fine: number;
  /** Tầng 3–4 (đốm, thâm) — mặc định 70. */
  cbdl_mid: number;
  /** Tầng 5–6 (loang lớn) — mặc định 30. */
  cbdl_coarse: number;
  even: number;
  sculpt: number;
  /** Mặc định 80. */
  sculpt_features: number;
  /** Mặc định 80. */
  sculpt_contours: number;
  /** Chuỗi, không phải số: `none | matte | satin | dewy`. */
  texture_preset: TexturePreset;
  glossiness: number;
  texture: number;
  clarity: number;
  /** Mặc định BẬT. */
  grain_match: boolean;
  /** 0 nghĩa là "tự động khớp", KHÔNG phải "tắt grain". Tắt hẳn là `grain_match`. */
  grain_amount: number;
}

export type TexturePreset = 'none' | 'matte' | 'satin' | 'dewy';

/**
 * PHỤC HỒI CHI TIẾT (04/09) — mirror `RestoreParams` bên `engine/retouch/params.py`.
 *
 * ⚠️ NỐI DÂY 05/09 (feedback vòng 2, mục 3.7). Hai thanh «Detail Restoration» của tab Chân dung
 * ghi vào `restore.*` từ 04/09, nhưng nhóm này CHƯA CÓ MẶT ở đây, ở `PARAM_GROUPS` lẫn `TEMPLATE`
 * — mà `toPlainParams` chỉ chép những nhóm có tên trong `PARAM_GROUPS`. Hậu quả đo được: kéo thanh,
 * số nhảy, engine nhận preset KHÔNG có khoá `restore`, ảnh không đổi một pixel, không dòng log nào.
 * Đúng lớp hỏng «thanh trượt câm» mà ghi chú trên `BlemishParams.stray_hair` đã cảnh báo, chỉ khác
 * là lần này rụng CẢ NHÓM chứ không phải một trường. `check:facerestore` xanh suốt vì nó chỉ đo
 * engine. Gate mới `check:retouch` §NN canh đúng chuyện này: mọi nhóm của engine phải đi qua dây.
 */
export interface RestoreParams {
  /** Hoà toàn khuôn mặt với bản mạng dựng lại, unipolar 0..100. Mặc định 0 — mạng không tự bật. */
  face_detail: number;
  /** Chỉ vùng DA, pha yếu một nửa — cùng MỘT lượt suy diễn với thanh trên. */
  skin_detail: number;
}

/**
 * ÁNH SÁNG 3D (04/09) — mirror `LightParams` bên `engine/retouch/params.py`.
 *
 * Cùng bệnh và cùng ngày chữa với `RestoreParams` ngay trên: `NHOM_ANH_SANG` của PortraitPanel ghi
 * `light.*` từ 04/09 mà nhóm chưa hề có mặt trên dây — năm thanh kéo được, lưu được vào phiên, và
 * engine chưa từng nhận một giá trị nào. `check:relight` 25 phép xanh cũng chỉ đo engine.
 *
 * Hai thanh HƯỚNG là bipolar −100..100, quy ra độ ở MỘT chỗ (`pipeline.GOC_TOI_DA`): preset lưu
 * con số của thanh, đổi biên góc không làm preset cũ đọc ra hướng đèn khác.
 */
export interface LightParams {
  /** Cường độ ngọn đèn ảo, unipolar. 0 = không đụng một bit nào. */
  relight: number;
  /** Đèn sang trái/phải khung, bipolar. 0 = trùng trục ống kính. */
  light_yaw: number;
  /** Đèn cao/thấp, bipolar. 0 = ngang tầm mắt. */
  light_pitch: number;
  /** Độ mềm đường chuyển sáng-tối. Mặc định 30 ≈ một softbox cỡ vừa — khớp engine. */
  light_softness: number;
  /** Khử bóng đổ trên da, unipolar. */
  shadow_removal: number;
  /**
   * LÀM DỊU ĐÈN CÓ SẴN (05/09, mục 3.6) — unipolar 0..100. Nửa còn lại của việc «dời đèn»: phần
   * sáng-tối theo hướng mà ngọn đèn của buổi chụp để lại trên khối chủ thể được ước lượng (mô hình
   * Lambert trên pháp tuyến suy từ chiều sâu) rồi san phẳng theo TỈ LỆ ở tần số thấp; kết cấu da,
   * bóng cứng và điểm loá giữ nguyên. Kéo cùng «Cường độ đèn» là dời được ngọn đèn.
   */
  neutralize: number;
}

/* ── MAKEUP — schema contract with the engine: one sub-dataclass PER FACIAL PART, like the
 * HSLParams pattern (`lips`, cheek, brow, eyes, hair, lens, sculpt). Adding a part never breaks old
 * presets because `from_dict` drops unknown keys. */

/** `full` phủ cả môi · `ombre` = son Hàn, đậm từ lõi quanh khe miệng tan dần ra viền (§B.7). */
export type LipStyle = 'full' | 'ombre';
/** Bốn finish của §B.8. `tint` là mặc định: giữ nguyên L* gốc nên "nhẹ tay" nhất. */
export type LipFinish = 'tint' | 'matte' | 'gloss' | 'velvet';

export interface MakeupLipsParams {
  /** Cường độ son, unipolar 0..100. 100 = trần "tự nhiên" (§D.19) — trần nới ở Control Center. */
  amount: number;
  /** BGR 0..1 — CÙNG convention `background.color`, engine đọc thẳng không parse (§[30]). */
  color: number[];
  style: LipStyle;
  /**
   * Độ lan của ombre 0..100 — chỉ có nghĩa khi `style='ombre'`, như `acne_weight` chỉ có nghĩa
   * khi master > 0. Mặc định 50 chứ KHÔNG phải 0: bấm sang ombre phải thấy ombre ngay, chứ
   * không phải thấy một thanh trượt nữa đang chờ được kéo.
   */
  spread: number;
  finish: LipFinish;
  /** Cường độ shine map khi `finish='gloss'`, 0..100. Mặc định 50 — cùng lý do với `spread`. */
  gloss: number;
  /**
   * Feather của CHÍNH BIÊN mask son, lan ra NGOÀI mép môi, 0..100. Mặc định 35 chứ không phải 0:
   * một viền son cắt đúng đường landmark là đường cắt của máy chứ không phải của cây son — mép
   * son thật luôn có một quãng chuyển. Lệnh gốc của Đại ca (31/07): "cần có cho feadthe mờ mờ
   * lan nhẹ ra ở phần viền cho tự nhiên".
   *
   * ĐỪNG NHẦM VỚI `spread`: `spread` là ombre BÊN TRONG môi (lõi quanh khe miệng đậm, tan dần ra
   * viền — chỉ có nghĩa khi `style='ombre'`), còn `edge_soft` là độ nhoè của đường biên và có
   * nghĩa với CẢ HAI kiểu. Feather đo theo IPD như mọi mask khác (§E.26), nên nó không đổi tỉ lệ
   * giữa ảnh 1080px và ảnh 5464px.
   */
  edge_soft: number;
  reduce_colour: number;

}

/**
 * MÁ (§D.16 — "má + mắt tách trái/phải, kèm khoá đồng bộ như wrinkle"): hai BIÊN ĐỘ riêng, MỘT
 * màu chung.
 *
 * Tách hai bên vì mặt không đối xứng và vì đèn studio hiếm khi rọi đều hai gò má — bên gần key
 * light đã hồng sẵn thì phải đánh nhẹ hơn. Màu để chung vì không ai đánh hai màu má trên một
 * khuôn mặt: tách nốt màu là thêm một trường chỉ để làm sai.
 *
 * Nút khoá đồng bộ hai bên sống HOÀN TOÀN ở UI (`PairSlider`), y như cặp `wrinkle.smile_line_*`.
 * Engine chỉ thấy hai con số và không bao giờ biết chúng có đang bị khoá hay không.
 */
export interface MakeupBlushParams {
  amount_l: number;
  amount_r: number;
  /** BGR 0..1, DÙNG CHUNG cho cả hai bên. */
  color: number[];
  reduce_l: number;
  reduce_r: number;

}

/**
 * PHẤN MẮT — hai bên chỉnh riêng, cùng khuôn với má hồng và mascara.
 *
 * Riêng chứ không chung vì đây là thứ người ta hay chỉnh lệch có chủ ý: mắt phía xa ống kính
 * cần đậm hơn để cân lại phối cảnh, và mắt bị tóc che một phần thì tô như bên kia là lộ.
 */
export interface MakeupEyeshadowParams {
  amount_l: number;
  amount_r: number;
  /** BGR 0..1, DÙNG CHUNG cho cả hai bên. */
  color: number[];
  reduce_l: number;
  reduce_r: number;

}

/** MÀY: một biên độ cho cả hai bên (§D.16 xếp mày cùng nhóm "chung" với môi và tóc). */
export interface MakeupBrowParams {
  amount: number;
  color: number[];
}

/**
 * BẮT SÁNG và TẠO KHỐI (§A.4) KHÔNG phải hai hệ vùng mới: chúng là KÊNH SẮC MÀU cộng thêm vào
 * Sculpt (Dodge & Burn) của tab Portrait — "một hệ khối duy nhất". Vì thế mỗi nhóm chỉ có đúng
 * amount + color: hình dạng vùng đã do `skin.sculpt_*` quyết định, ở đây chỉ trả lời "chỗ sáng
 * đó sáng bằng sắc gì" và "chỗ tối đó tối bằng sắc gì".
 */
export interface MakeupHighlightParams {
  amount: number;
  color: number[];
}

export interface MakeupContourParams {
  amount: number;
  color: number[];
}

/**
 * MASCARA (tab Mắt — engine `retouch/mascara.py`, matte sợi mi EyelashNet): mi TRÊN tách
 * L/R có khoá đồng bộ như má (§D.16 "má + mắt tách trái/phải"); mi DƯỚI cũng L/R nhưng
 * MẶC ĐỊNH 0 — Đại ca chốt "làm luôn, tắt sẵn": chuốt mi dưới là look có chủ ý, không
 * phải mặc định ảnh studio. MỘT màu chung cho cả bốn thanh — không ai chuốt hai màu
 * mascara trên một khuôn mặt.
 */
export interface MakeupMascaraParams {
  amount_l: number;
  amount_r: number;
  lower_l: number;
  lower_r: number;
  /** BGR 0..1 — "Đen mềm" #1A1614, KHÔNG phải #000000: mi đen tuyệt đối là mảng dán. */
  color: number[];
}

/**
 * HAIR DYE — one colour for the WHOLE head, strands kept (engine `makeup.apply_hair`, §C.12).
 *
 * Only two fields, on purpose: "dye everything one colour". No left/right split — §D.16 puts hair
 * in the "shared" group with lips and brows.
 *
 * ĐỔI ĐƯỢC SẮC, KHÔNG ĐỔI ĐƯỢC ĐỘ SÁNG: engine trộn trong Lab và giữ nguyên L* để từng sợi
 * tóc, ánh sáng viền và bóng đổ còn sống. Vì thế bảng màu của tab Tóc không có bạch kim —
 * nhuộm sáng lên tóc đen cần một bước tẩy mà engine chưa có.
 */
export interface MakeupHairParams {
  amount: number;
  /** BGR 0..1 — "Nâu hạt dẻ" #6A4632, khớp TỪNG n/255 với `HairParams.color` bên engine. */
  color: number[];
}

/**
 * CONTACT LENS — changes iris colour, keeps the real iris texture (engine `makeup._lens`, §C.13).
 *
 * HAI biên độ, MỘT màu — cùng lệ với má và mi: §D.16 tách trái/phải (nút khoá đồng bộ sống ở
 * UI, engine chỉ thấy hai con số), còn màu thì chung vì không ai đeo hai màu lens khác nhau
 * trên một khuôn mặt trong ảnh chân dung studio.
 *
 * `limbal` là ĐỘ ĐẬM của vành tối quanh mép mống mắt, không phải bề rộng — bề rộng suy từ bán
 * kính mống nên nó bất biến theo khổ ảnh. Mặc định 35: có mặt nhưng chưa thành vòng kẻ.
 */
export interface MakeupLensParams {
  amount_l: number;
  amount_r: number;
  /** BGR 0..1 — "Nâu hạt dẻ" #6E4B32, khớp TỪNG n/255 với `LensParams.color` bên engine. */
  color: number[];
  /** 0..100 — độ đậm vành limbal. */
  limbal: number;
}

/**
 * KẺ MẮT MÍ TRÊN — nhóm THỨ MƯỜI (05/09, feedback vòng 2 mục 3.5). Mirror `EyelinerParams`.
 *
 * Hai biên độ L/R như phấn mắt, một màu, và `wing` = độ dài ĐUÔI mắt 0..100 (mặc định 0 — đuôi
 * là một look, không phải mặc định studio; cùng lệ mi dưới của mascara «làm luôn, tắt sẵn»).
 * Bề dày, độ vuốt, độ mềm là núm engine `makeup_liner_*` trong Trung tâm cấu hình.
 */
export interface MakeupEyelinerParams {
  amount_l: number;
  amount_r: number;
  /** BGR 0..1 — "Đen mềm" #1A1614, CÙNG swatch mặc định với mascara. */
  color: number[];
  /** 0..100 — độ dài đuôi mắt. */
  wing: number;
}

/**
 * LÀM TRẮNG RĂNG TỰ NHIÊN — nhóm THỨ MƯỜI MỘT (MK-02, 18/09). Mirror `TeethParams`.
 *
 * Nằm trong makeup (không ở Portrait) vì yêu cầu «chỉ răng của người ĐƯỢC CHỌN đổi» cần per-face,
 * mà chỉ `MakeupGroupSet` có. Hai thanh đơn cực 0..100, mặc định 0 = không đổi một bit. Trần biên
 * độ và ngưỡng tin cậy mặt nạ là núm engine `makeup_teeth_*` trong Trung tâm cấu hình.
 */
export interface MakeupTeethParams {
  /** 0..100 — giảm ố vàng (co b*, có sàn: không ngả xanh/xám). L* không đổi. */
  whiten: number;
  /** 0..100 — nâng sáng (cộng L* có trần mềm: đốm bắt sáng không cháy). */
  brighten: number;
}

/**
 * MẮT — nhóm THỨ MƯỜI HAI (MK-03, 18/09). Mirror `EyeParams`.
 *
 * Two tools, each with ONE SLIDER PER SIDE («Brightness L/R»): two eyes in one photo are rarely
 * equally bright. Four unipolar sliders 0..100, default 0 = not one bit changed. The amplitude cap
 * is the engine knob `makeup_eye_*` in Config Hub — «easy to overdo → keep the amplitude tight».
 */
export interface MakeupEyeParams {
  /** 0..100 — làm sáng lòng trắng mắt TRÁI của mẫu: co chroma + nâng L* rất nhẹ, không chạm mống. */
  white_l: number;
  /** 0..100 — như trên, mắt PHẢI. */
  white_r: number;
  /** 0..100 — độ sáng mắt TRÁI: cộng L* trên cả khe mắt (lòng trắng + mống). */
  bright_l: number;
  /** 0..100 — như trên, mắt PHẢI. */
  bright_r: number;
  red_eye_l: number;
  red_eye_r: number;
  iris_detail_l: number;
  iris_detail_r: number;
  catchlight_l: number;
  catchlight_r: number;
  catchlight_style: 'round' | 'softbox' | 'window' | 'ring' | 'strip' | 'double';
}

/**
 * MƯỜI HAI NHÓM + công tắc — phần được LẶP LẠI CHO TỪNG KHUÔN MẶT. (Con số đã trôi nhiều lần:
 * 8 → 9 `eyeshadow` → 10 `eyeliner` → 11 `teeth` → 12 `eye`; đếm trường bên dưới, đừng tin câu chữ.)
 *
 * Mirror của `MakeupGroups` bên `params.py`, và tồn tại vì CÙNG một lý do: bộ riêng của một
 * khuôn mặt là bộ ĐẦY ĐỦ, nên nếu tám nhóm nằm thẳng trong `MakeupParams` thì bản per-face
 * phải chép tay lại cả tám tên trường — và ngày thêm nhóm thứ chín, ai đó khai ở một chỗ mà
 * quên chỗ kia. Đúng hình dạng của lỗi từ-điển-nuốt-khoá đã trả giá 31/07.
 */
export interface MakeupGroupSet {
  /**
   * Công tắc CẢ NHÓM makeup (§D.23): tắt là engine BỎ QUA stage, mọi giá trị slider GIỮ NGUYÊN
   * — để so "có/không trang điểm" một chạm. Mặc định BẬT: mọi amount đều 0 nên bật sẵn vẫn giữ
   * bất biến preset-rỗng ⇒ maxΔ=0, còn mặc định tắt là cái bẫy "kéo Cường độ mà ảnh câm".
   *
   * Ở mức MỘT MẶT nó nghĩa là "bỏ qua trang điểm cho riêng người này".
   */
  enabled: boolean;
  lips: MakeupLipsParams;
  blush: MakeupBlushParams;
  eyeshadow: MakeupEyeshadowParams;
  brow: MakeupBrowParams;
  highlight: MakeupHighlightParams;
  contour: MakeupContourParams;
  mascara: MakeupMascaraParams;
  hair: MakeupHairParams;
  lens: MakeupLensParams;
  /** Nhóm thứ mười (05/09) — CUỐI, cùng luật «chèn vào cuối» của `MakeupGroups` bên engine. */
  eyeliner: MakeupEyelinerParams;
  /** Nhóm thứ mười một (MK-02, 18/09) — CUỐI, cùng luật «chèn vào cuối». */
  teeth: MakeupTeethParams;
  /** Nhóm thứ mười hai (MK-03, 18/09) — CUỐI, cùng luật «chèn vào cuối». */
  eye: MakeupEyeParams;
}

/**
 * BỘ TRANG ĐIỂM RIÊNG CỦA MỘT KHUÔN MẶT (quyết định G2 của Đại ca, 01/08).
 *
 * `index` là thứ tự khuôn mặt trong `landmarks.detect()` — danh sách đã sắp theo IPD giảm dần,
 * nên mặt 0 luôn là mặt to nhất khung. Khoá này ổn định qua MỌI khổ ảnh (xem trước 900px,
 * duyệt 1600px, xuất 44MP đều dò một lần rồi thu phóng), còn toạ độ pixel thì không.
 *
 * Một entry là bộ ĐẦY ĐỦ, không phải bản vá đè lên bộ chung: `from_dict` bên engine không phân
 * biệt được "khoá vắng mặt" với "khoá bằng mặc định", nên một bản vá thưa sẽ mất đúng những chỗ
 * người dùng cố tình đặt về 0. UI vì thế tạo entry bằng cách CHÉP bộ "mọi mặt" tại thời điểm bắt
 * đầu tinh chỉnh riêng — xem `FaceStrip` trong `MakeupPanel.tsx`.
 */
export interface MakeupFaceParams extends MakeupGroupSet {
  index: number;
}

export interface MakeupParams extends MakeupGroupSet {
  /**
   * Bộ RIÊNG của từng mặt. RỖNG = mọi mặt dùng tám nhóm chung ở trên — đó là mặc định (§D.24
   * "mặc định áp mọi mặt") và cũng là đường đọc preset cũ: file lưu trước 01/08 không có khoá
   * này, nạp lên ra ảnh trùng bit với bản chưa từng có per-face.
   *
   * Trùng `index` thì entry ĐẦU TIÊN thắng (`makeup.for_face`), nên UI không bao giờ được thêm
   * entry thứ hai cho cùng một mặt.
   */
  faces: MakeupFaceParams[];
}

/** Bóp mặt. TẤT CẢ bipolar −100…100, mặc định 0 — trừ `symmetrize`, xem ghi chú. */
export interface ReshapeParams {
  /**
   * Xoay CẢ KHỐI ĐẦU, không phải kéo một vùng: `engine/retouch/headpose.py` dựng ba trục quanh
   * một tâm ở lỗ tai từ toạ độ 3D của lưới 478 điểm. Dấu dương = ngẩng · quay sang phải ảnh ·
   * nghiêng theo chiều kim đồng hồ.
   */
  head_pitch: number;
  head_yaw: number;
  head_roll: number;

  face_l: number;
  face_r: number;
  temple_l: number;
  temple_r: number;
  cheekbone_l: number;
  cheekbone_r: number;
  jaw_l: number;
  jaw_r: number;
  face_size: number;
  v_shape_l: number;
  v_shape_r: number;
  jaw_length: number;
  face_width_l: number;
  face_width_r: number;
  chin_taper: number;
  chin_length: number;
  chin_shape_l: number;
  chin_shape_r: number;
  double_chin: number;

  forehead_height: number;
  midface_length: number;
  lower_face_length: number;
  feature_spacing: number;

  eye_size_l: number;
  eye_size_r: number;
  eye_height_l: number;
  eye_height_r: number;
  eye_width_l: number;
  eye_width_r: number;
  /**
   * TÁCH ĐÔI 04/08 từ MỘT thanh `eye_distance` cũ. Tách KHÔNG đổi ảnh: thanh chung khai
   * `mirror_pair=True` nên mỗi nửa vốn đã nhận trọn `max_disp` chứ không phải nửa nó — ở +100
   * thanh cũ cho nửa `l` 0.02800 IPD và nửa `r` 0.03500, hai thanh tách đo lại đúng hai con số
   * đó. Preset đã lưu trên đĩa chỉ có khoá cũ ⇒ `LEGACY_SPLIT` ở `applySectionValues`; thiếu
   * bảng đó thì `if (!allowed.has(path)) continue` bỏ IM LẶNG khoá cũ và người dùng mở preset
   * lên là mất trắng chỉnh sửa Eye Distance, không một dòng báo.
   */
  eye_distance_l: number;
  eye_distance_r: number;
  /**
   * Position trượt DỌC, Distance trượt NGANG — cùng nhóm giải `eye_place` bên engine, cùng cơ
   * chế, chỉ khác `direction`. Kẹp THẬT của hai thanh này là `reshape._KEP` (±100), không phải
   * `max_disp`. Trần thẩm mỹ ±60 cũ (±100 dời con mắt 4.7–5.9 px @1600 trong khi lệch mắt tự
   * nhiên hiếm khi quá 1–2 px) đã bỏ hẳn 23/09 — đừng kẹp thêm ở lớp app, hai chỗ kẹp là hai con
   * số sẽ lệch nhau.
   */
  eye_position_l: number;
  eye_position_r: number;
  eye_corner_in_l: number;
  eye_corner_in_r: number;
  eye_corner_out_l: number;
  eye_corner_out_r: number;
  /**
   * ĐỢT 2 — khai TỪ ĐỢT 1 để preset không phải di trú hai lần. Chừng nào `protect.py` chưa có
   * `IRIS_SCALES` thì hai thanh này chạy ra 0 thay đổi trên mống mắt, IM LẶNG: `keep_for` nhân
   * `_ramp(d_iris, 0, fh)` = đúng 0 bên trong mống mắt (đo thật: keep@iris = 0.0000, trong khi
   * `eye_distance_l` = 0.9923). Đo ở tầng landmark nó vẫn "sống" 3.27 px — đừng lấy con số đó
   * làm bằng chứng thanh chạy được.
   */
  eyeball_size_l: number;
  eyeball_size_r: number;
  eye_tilt_l: number;
  eye_tilt_r: number;

  eye_symmetry: number;
  brow_length_l: number;
  brow_length_r: number;
  brow_height_l: number;
  brow_height_r: number;
  brow_tilt_l: number;
  brow_tilt_r: number;
  /**
   * Thickness: MỘT thanh trên UI, HAI field ở đây — mỗi bờ mày một field, vì không `direction`
   * nào diễn tả được «đẩy hai bờ của một dải CONG ra xa nhau». Không gộp được bằng `split_v`:
   * hai bờ mày có khoảng v CHỒNG NHAU (bờ dưới [−0.305,−0.198], bờ trên [−0.394,−0.261]) nên
   * không tồn tại mặt phẳng ngang nào tách chúng — `split_v` đo được cho 282 (ĐỈNH bờ dưới) hệ
   * số −0.052 và 300 (đuôi bờ trên) +0.377, NGƯỢC dấu, tức thanh "dày lên" sẽ làm MỎNG ĐI đúng
   * ở đỉnh vòm. Lớp UI ghi CÙNG một giá trị vào cả hai; mỗi field đi ±0.016 IPD nên tổng
   * ±0.032 IPD = ±2.0 mm. Ai sửa panel nhớ: ghi một field thôi là dịch TÂM dải mày 0.8 mm ở
   * +100, tức mượn 13% tầm của `brow_height`.
   */
  brow_thick_lo_l: number;
  brow_thick_lo_r: number;
  brow_thick_up_l: number;
  brow_thick_up_r: number;
  brow_distance_l: number;
  brow_distance_r: number;
  brow_arch_l: number;
  brow_arch_r: number;

  nose_width: number;
  nose_bridge_width: number;
  nose_length: number;
  nose_tip_size: number;
  nose_tip_lift: number;

  mouth_size: number;
  mouth_width: number;
  upper_lip: number;
  lower_lip: number;
  mouth_corner_lift: number;
  /**
   * Evoto gọi thanh này là «Vertical». GIỮ KHOÁ, chỉ đổi NHÃN ở panel: `mouth_position` nằm
   * trong preset trên đĩa, trong `bench/corpus/baseline/latest.json` 6 chỗ, trong
   * `protect.TEETH_FOLLOWS` và trong xô `mouth_place` — đổi key là hỏng preset và toàn bộ mốc
   * đo corpus. `mouth_shift` ngay dưới là trục NGANG, hai thanh VUÔNG GÓC chứ không chồng nhau.
   */
  mouth_position: number;
  /**
   * Ba thanh miệng mới KHÔNG tách L/R — một cái miệng là MỘT vật vắt qua đường giữa, tách đôi
   * nó sinh ra mối nối ngay trên nhân trung. Dấu dương, đo thật, để panel khỏi đoán:
   * `mouth_shift` + = sang TRÁI người trong ảnh (= nửa PHẢI màn hình);
   * `mouth_tilt` + = DÌM khoé phải người và NHẤC khoé trái, đơn vị ĐỘ (±3.0°, không phải IPD);
   * `cupid_bow` + = NHẤC hai đỉnh cung, khuyết giữa bị ghim nên độ sâu tăng 1.53 → 2.35 mm.
   */
  mouth_shift: number;
  mouth_tilt: number;
  cupid_bow: number;

  /**
   * NGOẠI LỆ DUY NHẤT trong nhóm reshape: `uni` chứ không `bi`.
   * `reshape.control_points` dùng `np.clip(p.symmetrize, 0, 100)` — số âm bị kẹp về 0, nên nửa
   * trái của một thanh bipolar sẽ không làm gì cả.
   */
  symmetrize: number;
}

export interface BackgroundParams {
  clean_backdrop: number;
  unify_lighting: number;
  debanding: number;
  /** 0..100 — khử bóng NGƯỜI hắt lên phông (04/09). Không phải bóng trên da: bóng trên da là
   *  `relight.khu_bong_do`, nằm ở tab Chân dung. Engine `retouch/backdrop_shadow.py`; mặc định
   *  0 và đường không-bật TRÙNG BIT. Không chạy khi đang đổi nền. */
  shadow_backdrop: number;
  blur: number;
  /** Bốn thanh con của Background Blur (17/08): CÓ trong engine từ đầu nhưng thiếu ở đây, mà
   *  `toPlainParams` chỉ chép khoá của TEMPLATE — nên bốn thanh kéo được, số nhảy, engine không
   *  bao giờ nghe thấy. Mặc định trùng từng bit với engine/retouch/params.py. */
  blur_depth: number;
  blur_grain: number;
  blur_bokeh: number;
  blur_highlights: number;

  /**
   * `keep` giữ phông gốc · `color` màu phẳng · `image` ảnh nền khác.
   *
   * Khác `keep` là engine phải chạy BiRefNet — **~9 giây cho ảnh đầu tiên**, rồi cache. Đó là
   * lý do bốn thanh trên KHÔNG kéo theo chi phí đó: chúng dùng mask MediaPipe 256², thừa cho
   * việc khớp một mặt sáng nhưng bệt hết biên tóc.
   */
  mode: 'keep' | 'color' | 'gradient' | 'image' | 'transparent';
  /** BGR 0..1 — thứ tự của OpenCV, KHÔNG phải RGB. Đổi ở đây là đổi màu sai kênh. */
  color: number[];
  image_path: string;
  fit: 'cover' | 'contain' | 'stretch';
  /** Dịch ảnh nền theo % khung, [x, y] bipolar. Chỉ có tác dụng khi có phần thừa để dịch. */
  image_offset: number[];
  /** Phóng thêm TRÊN NỀN của phép khớp `fit`, %. 100 = đúng như fit. */
  image_zoom: number;
  /** Điểm chấm xoá thêm trên phông: danh sách PHẲNG [x,y,r, x,y,r, …], toạ độ 0..1. */
  spots: number[];

  /** Phông studio thật không bao giờ phẳng tuyệt đối — luôn có một độ dốc sáng từ đèn. */
  gradient_kind: 'linear' | 'radial';
  /** BGR 0..1, cùng quy ước với `color`. */
  gradient_from: number[];
  gradient_to: number[];
  gradient_angle: number;
  gradient_center: number[];
  gradient_scale: number;

  /** bipolar — âm co biên vào (ăn bớt viền nền còn sót), dương nở ra. */
  edge_shift: number;
  edge_feather: number;
  /** Khử ÁM MÀU nền cũ bám trên chủ thể, bằng cách giải ngược phương trình trộn. */
  spill: number;
  /** Cho ÁNH SÁNG của nền mới tràn vào rìa chủ thể — thứ phân biệt bản ghép với bản dán. */
  light_wrap: number;
}

export interface SharpenParams {
  /** 0..150 */
  amount: number;
  /** 0.5..3.0 — theo TỈ LỆ ẢNH, không phải pixel tuyệt đối */
  radius: number;
  detail: number;
  /** Che vùng PHẲNG. Núm quan trọng nhất trong chân dung — không có nó thì da bị làm nét. */
  masking: number;
  /** HM-RT-20 — `usm` mặc định (trùng bit preset cũ); `rld` = giải chập Richardson–Lucy: radius thành σ PSF
   *  bằng pixel ẢNH GỐC (khung xem 1600 của ảnh 45 MP không thấy — soi 100%), detail thành số vòng.
   *  Engine coi giá trị lạ là `usm`. Vắng cờ `sharpenRld` ⇒ UI giấu. */
  method: SharpenMethod;
  /** HM-RT-20 — ngưỡng 0..100: bỏ qua biên độ chi tiết nhỏ (nhiễu, vân da mịn). 0 = tắt. */
  threshold: number;
  /** HM-RT-20 — khống chế quầng 0..100 (chỉ USM): kẹp phần vượt khoảng sáng–tối láng giềng. 0 = tắt. */
  halo: number;
}

/** Hai phương pháp của thanh Frequency Separation — bản sao của `SkinParams.smooth_method` (engine, HM-RT-21). */
export type SkinSmoothMethod = 'freqsep' | 'cbdl';

/** Cờ `/health.features` của engine biết `skin.smooth_method` + `skin.cbdl_*` (HM-RT-21). */
export const SKIN_CBDL_FEATURE = 'skinCbdl';

/** Hai phương thức làm nét — bản sao của `sharpen.METHODS` (engine). */
export type SharpenMethod = 'usm' | 'rld';

/** Cờ `/health.features` của engine biết `sharpen.method/threshold/halo` (HM-RT-20). */
export const SHARPEN_RLD_FEATURE = 'sharpenRld';

export interface NoiseParams {
  luminance: number;
  luminance_detail: number;
  color: number;
  color_detail: number;
  /** HM-RT-22 — cách khử màu của thanh Color. `guided` mặc định (trùng bit preset cũ); `wavelet` = à trous +
   *  ngưỡng MAD từng tầng cho ảnh ISO cao. Engine coi giá trị lạ là `guided`. Vắng cờ `nrWavelet` ⇒ UI giấu. */
  chroma_method: NoiseChromaMethod;
  /** HM-RT-22 — khử điểm xung 0..100 (pixel nóng, bụi li ti trên phông tối). 0 = tắt. */
  impulse: number;
  /** film · digital · mono */
  grain_kind: 'film' | 'digital' | 'mono';
  grain_amount: number;
  grain_size: number;
  grain_roughness: number;
}

/** Hai cách khử nhiễu màu — bản sao của `noise.CHROMA_METHODS` (engine). */
export type NoiseChromaMethod = 'guided' | 'wavelet';

/** Cờ `/health.features` của engine biết `noise.chroma_method` + `noise.impulse` (HM-RT-22). */
export const NR_WAVELET_FEATURE = 'nrWavelet';

export interface VignetteParams {
  /** bipolar — âm làm tối góc, dương làm sáng. Chiều dương YẾU hơn hẳn: vượt 1.0 là cháy trắng. */
  amount: number;
  midpoint: number;
  /** bipolar — âm bám hình khung cắt, dương về phía tròn. Đúng 0 là ê-líp thật. */
  roundness: number;
  feather: number;
  highlights: number;
}

/** Một bánh xe Color Grading. `hue` là GÓC tuyệt đối 0..360, không bipolar. */
export interface GradeWheel {
  hue: number;
  sat: number;
  lum: number;
}

export interface ColorGradingParams {
  shadows: GradeWheel;
  midtones: GradeWheel;
  highlights: GradeWheel;
  /** Phủ đều mọi vùng tông, không qua mặt nạ. Lightroom gọi là "Global". */
  master: GradeWheel;
  blending: number;
  balance: number;
}

export interface CalibrationParams {
  shadow_tint: number;
  red_hue: number;
  red_sat: number;
  green_hue: number;
  green_sat: number;
  blue_hue: number;
  blue_sat: number;
}

/** Nhóm chủ thể — chỉ dùng để nạp preset mặc định, không có model riêng cho từng nhóm. */
export type Subject = 'female' | 'male' | 'child' | 'elderly_female' | 'elderly_male';

export const SUBJECTS: readonly Subject[] = [
  'female',
  'male',
  'child',
  'elderly_female',
  'elderly_male',
] as const;

/** Gốc của cây tham số. Đây là thứ được lưu ra file preset và gửi cho `/preview` + `/jobs`. */
/** Một bộ Levels của riêng một kênh (HM-RT-11) — `params.LevelsKenh` bên engine. */
export interface LevelsKenh {
  in_black: number;
  in_white: number;
  gamma: number;
  out_black: number;
  out_white: number;
}

/** Điểm đen / trắng / gamma trên thang 0..255, kiểu Photoshop. Xem `LevelsParams` bên engine.
 *  Năm trường đầu = bộ CHUNG (áp cho `channel`); `r`/`g`/`b` = ba bộ kênh, áp TRƯỚC (HM-RT-11 —
 *  quy ước + chuẩn hoá dạng cũ ở `lib/levelsXepChong.ts`). */
export interface LevelsParams extends LevelsKenh {
  channel: 'rgb' | 'r' | 'g' | 'b';
  r: LevelsKenh;
  g: LevelsKenh;
  b: LevelsKenh;
}

/** Điểm điều khiển PHẲNG [x0,y0,x1,y1,…] trong 0..1. Mặc định [0,0,1,1] = đường chéo. */
export interface CurveParams {
  rgb: number[];
  r: number[];
  g: number[];
  b: number[];

  /**
   * Đường cong THAM SỐ — bốn thanh thay cho việc kéo điểm.
   *
   * Không phải bản rút gọn của đường cong điểm mà là công cụ KHÁC, và Lightroom có cả hai vì
   * chúng dùng cho hai việc. Đường cong điểm cho toàn quyền, kể cả quyền làm hỏng ảnh; bốn
   * thanh này ĐƠN ĐIỆU DO CẤU TẠO — kéo hết cỡ ở mọi tổ hợp vẫn không đảo tông được.
   */
  para_highlights: number;
  para_lights: number;
  para_darks: number;
  para_shadows: number;
  /** Ba mốc chia bốn vùng, 0..1 — ba tay cầm dưới khung đường cong trong Lightroom. */
  split_shadow: number;
  split_mid: number;
  split_highlight: number;
  /**
   * CHẾ ĐỘ ÁP (HM-RT-04) cho đường RGB + đường tham số: `standard` từng kênh như trước (mặc định, trùng bit) ·
   * `filmlike` giữ sắc độ · `luminance` chỉ đổi độ sáng. Ba đường R/G/B luôn áp từng kênh. Engine đọc giá trị lạ
   * là `standard` (`tonecurve.curve_mode`); danh sách + thứ tự ở `CURVE_MODES` (`CurveEditor.tsx`).
   */
  mode: CurveMode;
}

/** Ba chế độ áp đường cong — cùng bộ với `tonecurve.CURVE_MODES` bên engine (gate `check:retouch:curve:mode`). */
export type CurveMode = 'standard' | 'filmlike' | 'luminance';

export interface HSLBand {
  hue: number;
  saturation: number;
  luminance: number;
}

/** Tám dải của Lightroom Color Mixer. `orange` là tông da — tách riêng là có chủ đích. */
export interface HSLParams {
  red: HSLBand;
  orange: HSLBand;
  yellow: HSLBand;
  green: HSLBand;
  aqua: HSLBand;
  blue: HSLBand;
  purple: HSLBand;
  magenta: HSLBand;
}

export interface SelectiveBand {
  cyan: number;
  magenta: number;
  yellow: number;
  black: number;
}

/** Chín dải Selective Color. Có `whites`/`neutrals`/`blacks` — thứ HSL không với tới được. */
export interface SelectiveColorParams {
  reds: SelectiveBand;
  yellows: SelectiveBand;
  greens: SelectiveBand;
  cyans: SelectiveBand;
  blues: SelectiveBand;
  magentas: SelectiveBand;
  whites: SelectiveBand;
  neutrals: SelectiveBand;
  blacks: SelectiveBand;
  mode: 'relative' | 'absolute';
}

/**
 * Hình học. `rect` = [x, y, w, h] theo TỈ LỆ 0..1, không phải pixel — người dùng cắt trên proxy
 * 1600px rồi xuất ở 5464px, ghi bằng pixel là cắt sai chỗ.
 */
export interface CropParams {
  rect: number[];
  angle: number;
  quarter_turns: number;
  flip_h: boolean;
  flip_v: boolean;
  aspect: string;
  eye_alignment: boolean;
  subject_locate: boolean;
  /** Biến đổi XẠ ẢNH — đổi cả điểm tụ, không phải affine như xoay/lật/cắt. Bipolar. */
  perspective_v: number;
  perspective_h: number;
}

/** Một nét vá. `source` chỉ có ở `clone`, `offset` chỉ có ở `patch` — xem `lib/healTools.ts`. */
export interface HealParams {
  strokes: unknown[];
}

/** Nét nắn tay. Xem `lib/brushStrokes.ts`. */
export interface LiquifyParams {
  strokes: unknown[];
}

/**
 * Một nét cọ tô thêm/bớt HIỆU ỨNG cục bộ — khớp 1-1 `MaskStroke` bên `engine/retouch/localmask.py`.
 * Schema PHẲNG dùng chung cho MỌI nhóm: tên nhóm nằm trong TỪNG nét, không phải mỗi nhóm một mảng.
 */
export interface LocalMaskStroke {
  /** Id nhóm hiệu ứng ('sharpen', 'noise', …) — đúng `GroupDef.id` của panel. */
  group: string;
  /** Bán kính cọ theo tỉ lệ CẠNH DÀI ảnh — cùng đơn vị heal/liquify. */
  radius: number;
  /** [x0,y0, x1,y1, …] tỉ lệ 0..1. */
  points: number[];
  enabled: boolean;
  /** Nét TÔ BỚT — khoét hiệu ứng ra khỏi vùng. */
  erase: boolean;
}

/**
 * MỘT LỚP CHỈNH CỤC BỘ (HM-RT-08) — khớp 1-1 `LocalLayer` bên `engine/retouch/localadj.py` (`test_localadj.py`
 * cửa 7 đọc khối này, thiếu tên là đỏ). Phẳng như `LocalMaskStroke`. Toạ độ ở khung CHƯA biến đổi hình học:
 * tâm/điểm theo tỉ lệ W/H, bán trục theo tỉ lệ CẠNH DÀI (cùng đơn vị `radius` của nét cọ).
 */
export interface LocalAdjLayer {
  /** Id ổn định do app cấp — chọn lớp trên UI. Engine không đọc. */
  id: string;
  kind: 'linear' | 'radial';
  enabled: boolean;
  /** radial: áp NGOÀI elip; linear: áp phía B. */
  invert: boolean;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Độ, quay trục rx trong hệ pixel (y xuống ⇒ dương = thuận chiều kim đồng hồ). */
  angle: number;
  /** 0..100 — phần bán kính dành cho dải chuyển tiếp. */
  feather: number;
  /** Điểm A (hiệu ứng đầy đủ) và B (hết hiệu ứng). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Bộ thanh riêng của lớp (pha 1). Khẩu −5..5. */
  exposure: number;
  temperature: number;
  tint: number;
  saturation: number;
}

export interface LocalMaskParams {
  strokes: LocalMaskStroke[];
  /** Lớp chỉnh cục bộ (HM-RT-08) — theo TỪNG ẢNH như nét cọ, không có tên trong `SECTION_SCOPE`. */
  layers: LocalAdjLayer[];
}

export interface RetouchParams {
  color: ColorParams;
  levels: LevelsParams;
  curve: CurveParams;
  hsl: HSLParams;
  selective: SelectiveColorParams;
  grading: ColorGradingParams;
  calibration: CalibrationParams;
  /** Đen trắng (HM-RT-05) — sống ở tab Màu, CHẠY ở bước hoàn thiện muộn của engine. */
  bw: BwParams;
  sharpen: SharpenParams;
  noise: NoiseParams;
  vignette: VignetteParams;
  crop: CropParams;
  /** Phục hồi chi tiết — engine chạy nó TRƯỚC mọi bước chân dung (`pipeline._portrait`). */
  restore: RestoreParams;
  tone: SkinToneParams;
  blemish: BlemishParams;
  wrinkle: WrinkleParams;
  skin: SkinParams;
  /** Phục hồi tóc — engine chạy SAU vòng lặp mặt, TRƯỚC nhuộm tóc (`pipeline._portrait`). */
  hair_restore: HairRestoreParams;
  makeup: MakeupParams;
  /** Ánh sáng 3D — engine chạy nó SAU vòng lặp mặt, TRƯỚC bóp mặt (`pipeline._anh_sang_3d`). */
  light: LightParams;
  reshape: ReshapeParams;
  /* Hai nhóm nét cọ. CẠNH `blemish`/`reshape`, không nằm trong chúng: `blemish` là bộ dò khuyết
     điểm TỰ ĐỘNG còn `heal` là việc làm tay, và `liquify` là hệ warp thứ hai độc lập với 48
     thanh trượt giải phẫu. Khớp một-một với `RetouchParams` bên `engine/retouch/params.py`. */
  heal: HealParams;
  liquify: LiquifyParams;
  /** Nét cọ tô thêm/bớt hiệu ứng CỤC BỘ, mọi nhóm chung một danh sách — xem `LocalMaskStroke`. */
  local: LocalMaskParams;
  background: BackgroundParams;
  subject: Subject;
  /** Blend cuối với ảnh gốc. Mặc định 100. */
  master_amount: number;
  /**
   * PHIÊN BẢN NGỮ NGHĨA XỬ LÝ — công thức này được dựng theo LUẬT CHUỖI nào (CORE-01b, 19/09). Không
   * phải thanh trượt. `1` = thứ tự bản 1.9; `2` = vá cụm mụn lớn trước màu + một nguồn dò mask. Xem
   * khối `PIPELINE_VERSION_*` ngay dưới và `params.py` bên engine (cùng tên, cùng số).
   */
  pipeline_version: number;
}

/* ================================================================================================
 * 1b. PHIÊN BẢN NGỮ NGHĨA XỬ LÝ — thứ tự chuỗi là DỮ LIỆU của công thức, không phải công tắc
 * ================================================================================================
 *
 * VÌ SAO (CORE-01b, 19/09). Dời trạm LaMa vá cụm mụn lớn lên TRƯỚC bước màu cứu ~1 s mỗi cú chốt
 * màu, nhưng ĐỔI PIXEL bản xuất (đo demo_train_19: max 32,19/255 · TB 0,024/255). Nếu thứ tự là một
 * công tắc của tiến trình thì hoặc mọi công thức ĐÃ LƯU của Boss xuất lại ra pixel khác lần trước,
 * hoặc không công thức mới nào được lãi. Nên câu trả lời nằm TRONG công thức:
 *
 *   · công thức MỚI TINH (ảnh vừa nhập — `defaultParams()`/`TEMPLATE`) mang bản HIỆN HÀNH;
 *   · dữ liệu ĐÃ LƯU (phiên, preset, mọi JSON) THIẾU trường ⇒ bản CŨ (`mergeParams`) — cùng luật với
 *     engine (`RetouchParams.from_dict` điền mặc định = bản cũ);
 *   · mọi thao tác trên một ảnh (kéo thanh, preset, look, dán, AI, xoá hết…) GIỮ bản của ảnh ấy —
 *     `commitParams` trong store là cửa duy nhất canh việc đó; chỉ lệnh NÂNG CẤP tường minh
 *     (`upgradePipeline`) mới đổi được nó.
 *
 * Hệ quả cho ô đệm: `toPlainParams` chép trường này lên dây, nên mọi khoá dựng từ bản plain (bộ điều
 * phối, lô xuất, album…) và mọi khoá đoạn bên engine (`khoa_doan` duyệt `fields(params)`) đều tự mang
 * nó — hai công thức chỉ khác phiên bản không bao giờ trúng ô của nhau.
 *
 * Nhưng «ĐÃ CHỈNH GÌ CHƯA» thì KHÔNG hỏi trường này (`isIdentityParams`, `isIdentityExceptCrop`):
 * một công thức không có bước nào thì hai thứ tự cho cùng một ảnh gốc, và một ảnh cũ chưa chỉnh gì
 * không được sáng chấm «đã sửa» chỉ vì nó mang số 1.
 */

/** Thứ tự bản 1.9 — mặc định của MỌI dữ liệu đã lưu thiếu trường. */
export const PIPELINE_VERSION_LEGACY = 1;
/** Vá cụm mụn lớn (LaMa) TRƯỚC màu + preview/xuất dò mask trên cùng ảnh nguồn + đuôi LaMa giảm nếp đọc
 *  ramp đúng chỗ, không dựng lớp LaMa khi mọi thanh nếp (trừ mắt) ≤ 50 (`wrinkle.reduce(lama_dung_cho)`). */
export const PIPELINE_VERSION_VA_MUN_TRUOC_MAU = 2;
/** Bản 2 + Phục hồi chi tiết (Restore) chạy TRƯỚC màu (19/09 chiều) — kéo màu khi Restore bật không chạy lại
 *  mạng mỗi nấc (đo engine ấm: 1 573 → 351 ms/khung). Xem `PIPELINE_VERSION_PHUC_HOI_TRUOC_MAU` bên `params.py`. */
export const PIPELINE_VERSION_PHUC_HOI_TRUOC_MAU = 3;
/** Bản 3 + lớp LaMa của GIẢM NẾP (rãnh sâu, thanh > 50) dựng và đắp TRƯỚC màu (19/09 tối, feedback PRO-NEXT §4 B2) — chốt
 *  màu khi nếp nặng không chạy lại mạng mỗi nấc (bản cài 2.1: 1 622–1 657 ms). Mọi thanh nếp (trừ mắt) ≤ 50 ⇒ trùng
 *  bit bản 3. Xem `PIPELINE_VERSION_NEP_TRUOC_MAU` bên `params.py`. */
export const PIPELINE_VERSION_NEP_TRUOC_MAU = 4;
/** Bản 4 + Face Size giữ hậu cảnh ngoài 0.45 IPD đứng yên; công thức cũ chỉ đổi khi nâng cấp rõ ràng. */
export const PIPELINE_VERSION_FACE_SIZE_LOCAL = 5;
/** Bản 5 + đường tư thế đầu ổn định cho preview/xuất; công thức đã lưu chỉ sang bản này khi người dùng
 *  chủ động nâng cấp. */
export const PIPELINE_VERSION_HEADPOSE_CANONICAL = 6;
/** Bản 6 + ảnh > 4 mặt giữ các mặt LỚN nhất + RAW không cháy vùng sáng / nguồn 16-bit giữ float (26/09, TAY-A20).
 *  «Bảo vệ da & đỏ» vẫn mặc định 0, đường cong vẫn «Chuẩn». Xem `PIPELINE_VERSION_MAT_LON_RAW_SAU` bên `params.py`. */
export const PIPELINE_VERSION_MAT_LON_RAW_SAU = 7;
/** Bản 7 + bóp mặt không kéo phông xa (đuôi trường tắt ở 0,45 IPD ngoài mép da/tóc) + nhóm khe mi giao đúng biên độ khai
 *  + tóc lạc nhánh trán nối khe nhỏ + «Đa tầng» mức cực giữ trọn dải chân tóc (26–27/09, lô sau 3.5).
 *  Xem `PIPELINE_VERSION_BAN_8` bên `params.py`. */
export const PIPELINE_VERSION_BAN_8 = 8;
/** Bản app đóng dấu lên công thức MỚI TINH. Phải bằng `PIPELINE_VERSION_CURRENT` của `params.py`
 *  (`engine/tests/test_phien_ban_xu_ly.py` so hai con số). */
export const PIPELINE_VERSION_CURRENT = PIPELINE_VERSION_BAN_8;

/** Chuẩn hoá — cùng luật với `pipeline_version_of` bên engine: thiếu / không phải số / < 1 ⇒ bản CŨ;
 *  lớn hơn bản mới nhất app biết ⇒ bản mới nhất. */
export function pipelineVersionOf(raw: unknown): number {
  if (typeof raw === 'boolean') return PIPELINE_VERSION_LEGACY;
  const v = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(v)) return PIPELINE_VERSION_LEGACY;
  const n = Math.trunc(v);
  if (n < PIPELINE_VERSION_LEGACY) return PIPELINE_VERSION_LEGACY;
  return Math.min(n, PIPELINE_VERSION_CURRENT);
}

/** Công thức này có chạy theo thứ tự CŨ (bản 1.9) không — thứ UI cần để mời nâng cấp. */
export function isLegacyPipeline(params: RetouchParams): boolean {
  return pipelineVersionOf(params.pipeline_version) < PIPELINE_VERSION_CURRENT;
}

/** `params` mang phiên bản `version` — trả ĐÚNG tham chiếu cũ khi đã khớp (không đẻ lượt render). */
export function withPipelineVersion(params: RetouchParams, version: unknown): RetouchParams {
  const v = pipelineVersionOf(version);
  return params.pipeline_version === v ? params : { ...params, pipeline_version: v };
}

/* ================================================================================================
 * 2. NHÓM VÀ ĐƯỜNG DẪN THAM SỐ
 * ============================================================================================== */

/** Các nhóm con của cây tham số, THEO ĐÚNG THỨ TỰ PIPELINE CHẠY. */
export const PARAM_GROUPS = [
  'color',
  'levels',
  'curve',
  'hsl',
  'selective',
  // `grading` và `calibration` nằm ở đây dù `calibration` CHẠY SỚM NHẤT trong cả chuỗi màu —
  // ngay sau cân bằng trắng, trước cả `exposure`. Thứ tự của mảng này là thứ tự ĐỌC của con
  // người và là thứ tự panel xếp nhóm; thứ tự chạy thật nằm trong `color.apply()` bên engine,
  // và hai thứ đó không buộc phải trùng nhau. Xem đầu `retouch/grading.py`.
  'grading',
  'calibration',
  // `bw` (HM-RT-05): nhóm của tab Màu nhưng engine CHẠY nó muộn — sau phông, trước làm nét
  // (`pipeline._hoan_thien_muon`). Vắng tên ở đây là `toPlainParams` không chép và nhóm Đen trắng câm.
  'bw',
  'sharpen',
  'noise',
  // `vignette` chạy SAU bước hình học — bước duy nhất trong cả engine đứng sau nó. Xếp cạnh
  // `crop` ở đây để thứ tự mảng này vẫn đọc được theo thứ tự chạy.
  'vignette',
  'crop',
  // `restore` (05/09 — nối dây, xem `RestoreParams`): chạy TRƯỚC mọi bước da trong `_portrait`.
  // Vắng tên ở đây là hai thanh Phục hồi chi tiết câm — đó đúng là tình trạng từ 04/09 tới 05/09.
  'restore',
  'tone',
  'blemish',
  'wrinkle',
  'skin',
  // `hair_restore` (05/09): sau vòng lặp mặt, trước nhuộm tóc. Cùng điều kiện sống còn: vắng tên
  // ở đây là `toPlainParams` không chép và hai thanh Tóc & lông mi câm.
  'hair_restore',
  // `makeup` chạy TRONG vòng lặp mặt: SAU skintone.tone (bước da cuối — son nằm trên nền đã
  // hoàn thiện), TRƯỚC grain-match (grain phủ LÊN son chống "dán decal") và trước reshape
  // (màu đi theo môi khi bóp mặt) — §E.25. Vị trí trong mảng đọc là "sau da, trước bóp".
  'makeup',
  // `light` (05/09 — nối dây, xem `LightParams`): `_anh_sang_3d` đứng đầu `_after_portrait`,
  // tức sau vòng lặp mặt và trước bóp mặt. Cùng câu chuyện câm với `restore` ở trên.
  'light',
  'reshape',
  // `heal` chạy SỚM NHẤT trong cả chuỗi (trước cả màu — xem `pipeline.apply`), `liquify` chạy
  // cùng chỗ với `reshape`. Xếp chúng ở đây theo thứ tự ĐỌC của con người: hai công cụ cọ nằm
  // cạnh hai nhóm mà chúng bổ sung. CÓ MẶT TRONG MẢNG NÀY LÀ ĐIỀU KIỆN SỐNG CÒN: `toPlainParams`
  // chỉ chép những nhóm có tên ở đây, nên thiếu một dòng là nét cọ không bao giờ rời khỏi app.
  'heal',
  'liquify',
  // Cọ tô thêm/bớt hiệu ứng (P0 đợt 9) — cùng điều kiện sống còn với hai dòng trên: thiếu tên
  // ở đây là `toPlainParams` không chép, nét cọ vẽ xong không bao giờ bay sang engine.
  'local',
  'background',
] as const;

export type ParamGroupId = (typeof PARAM_GROUPS)[number];

/**
 * Nhóm ĐÃ có lời gọi `localmask.build()` ở stage tương ứng trong `pipeline.apply` bên engine —
 * nút Cọ trên tiêu đề nhóm chỉ mở cho các tên này. Mở nút cho một nhóm engine chưa nối là nét
 * vẽ xong nằm im không ai đọc: đúng loại «bấm mà không thấy gì xảy ra» phải tránh.
 * Nối thêm nhóm = 3 dòng bên `pipeline.py` (chép khuôn của sharpen) + 1 tên vào đây.
 *
 * Tên ở đây là `GroupDef.id` của PANEL (nét cọ mang đúng tên này sang engine), nên hai nhóm
 * nhiễu là 'noise.reduce'/'noise.grain' — panel tách khử nhiễu và hạt phim thành hai nhóm dù
 * bên engine chung một file. Nhóm mà id panel ≠ tên stage engine (vd 'color.tone') cần quyết
 * định ánh xạ riêng trước khi mở — đừng thêm tên vào đây khi engine chưa có lời gọi khớp.
 */
export const MASKABLE_GROUPS: ReadonlySet<string> = new Set([
  'sharpen',
  'noise.reduce',
  'noise.grain',
  /* BỐN NHÓM DA (đợt 9, vế hai) — chúng chạy TRONG vòng lặp khuôn mặt bên engine, nên bên đó
     không phải khuôn ba dòng mà là mask hộp-bao dựng một lần cho cả ảnh rồi cắt theo từng mảnh
     mặt (`localmask.build_boxed` + `blend_win`). Ở phía app thì không có gì khác: nét vẫn mang
     đúng id nhóm panel, vẫn là toạ độ tỉ lệ của CẢ ảnh.
     Nhóm có nhiều lời gọi rời nhau trong chuỗi đều được nối ĐỦ, không nối nửa vời:
       · 'blemish' → vá đốm + dưỡng môi + cánh mũi, và cả bóng nhờn + quầng mắt ở bước sau;
       · 'skin'    → làm mịn (freqsep), và cả Even/Sculpt dodge&burn ở bước sau;
       · 'tone'    → đều màu mặt, nhiệt/sắc/rạng rỡ, VÀ đều màu thân (lời gọi toàn khung);
       · 'wrinkle' → một lời gọi duy nhất, khớp 1:1.
     HAI nhóm cuối vào ngày 18/09 (HAIR-01), và chúng KHÔNG cùng một loại:
       · 'texture' → cọ hiệu ứng như bảy nhóm trên: engine bọc `lmask("texture")` quanh
         `freqsep.local_contrast` (Surface · Glossiness · Texture · Clarity) và quanh nhánh hạt
         TAY. Ngoại lệ đã ghi từ đầu vẫn đúng: nhánh grain TỰ KHỚP đi theo cọ của 'skin', vì nó
         chỉ là phần BÙ cho thứ bước làm mịn lấy đi — xem `pipeline`.
       · 'cleanup' → KHÔNG phải cọ hiệu ứng mà là cọ SỬA MASK (xem `ORDERED_MASK_GROUPS`).
         Nét của nó cộng/trừ vào chính mask detector tóc con ở CẢ HAI nhánh engine (mảnh cắt +
         khung đầy đủ) qua một hàm duy nhất `localmask.apply_edits`. Vì thế «tô bớt» ở đây
         nghĩa là «đây không phải tóc con, giữ lại» chứ không phải «đừng áp hiệu ứng ở đây». */
  'blemish',
  'wrinkle',
  'skin',
  'tone',
  'cleanup',
  'texture',
]);

/**
 * Nhóm cọ SỬA MASK DETECTOR (mask tóc con) chứ không trộn hiệu ứng — khớp `localmask.CLEANUP_GROUP`
 * bên engine. Thanh cọ đổi cặp chữ theo nhóm này (`MASK_BRUSH_LABELS` bên `panels/Group.tsx`: «Add
 * hair / Keep hair» thay «Add / Subtract»), lớp phủ đổi câu hướng dẫn (`MaskOverlay`); nét của nó
 * CÓ THỨ TỰ như cọ Bảo vệ (`ORDERED_MASK_GROUPS`).
 */
export const CLEANUP_GROUP = 'cleanup';

/**
 * Id nhóm GIẢ của CỌ BẢO VỆ (MASK-01, 18/09) trong `local.strokes` — khớp `PROTECT_GROUP` bên
 * `engine/retouch/localmask.py`. `erase: true` nghĩa là BỎ bảo vệ. Không có `GroupDef` nào mang
 * id này: nó không phải một hiệu ứng mà là mặt nạ engine nhân vào các nhóm dọn da
 * (`PROTECT_SCOPE` bên đó: blemish · wrinkle · skin · cleanup · texture — KHÔNG gồm 'tone').
 */
export const PROTECT_GROUP = 'protect';

/**
 * Nhóm cọ mà engine dựng CÓ THỨ TỰ (`localmask.build_edits`: nét sau thắng nét trước) — lớp phủ
 * vẽ chúng bằng `canvas/LopNetThuTu` thay cho hai lớp mờ không thứ tự của cọ hiệu ứng.
 *
 * VÌ SAO 'cleanup' PHẢI Ở ĐÂY (18/09): người dùng tô một sợi detector bỏ sót, thấy quá tay nên
 * tô bớt một góc, rồi tô lại. Hai lớp mờ không thứ tự vẽ ra tím-đè-đỏ-đè-tím và không trả lời
 * được câu duy nhất cần trả lời — «góc ấy RỐT CUỘC có nằm trong mask sẽ vá không». Engine trả
 * lời bằng thứ tự, lớp phủ phải trả lời y hệt.
 */
export const ORDERED_MASK_GROUPS: ReadonlySet<string> = new Set([PROTECT_GROUP, CLEANUP_GROUP]);

/**
 * NHÓM CỌ NÀO SỐNG Ở TAB NÀO — một bảng cho CẢ HAI người hỏi (SHARED-C, 18/09):
 *   · `App.tsx` → cổng gắn/gỡ `MaskOverlay` trên khung xem;
 *   · `store/nhaCo.ts::coCuaTab` → «cọ của tab đang mở» cho `skipCropNow()`/`uncroppedFrame`.
 *
 * Trước đây cả hai thử `SECTION_SCOPE[section].some(e => e.group === maskGroup)`, mà phép thử
 * đó chỉ khớp khi id nhóm PANEL trùng id nhóm THAM SỐ. 'noise.reduce'/'noise.grain' (id panel)
 * không bao giờ bằng 'noise' (id tham số) ⇒ bấm nút Cọ của hai nhóm nhiễu mà lớp phủ không
 * bao giờ gắn; nhóm giả 'protect' (không có tham số nào) đâm đúng bức tường ấy. Và `coCuaTab`
 * trả về SỚM ở tab Chân dung (`return co.heal`) nên bốn cọ da chưa bao giờ được tính là «cọ của
 * tab» — ở ca phép cắt không chiếu ngược được (bám mắt / bám chủ thể) khung xem vẫn là khung ĐÃ
 * CẮT trong khi nét được ghi như toạ độ ảnh gốc.
 *
 * Id ở đây là id nhóm PANEL (thứ nét cọ mang sang engine). 'cleanup'/'texture' có mặt sẵn cho
 * HAIR-01 — nút Cọ của chúng vẫn do `MASKABLE_GROUPS` quyết, bảng này chỉ nói «nếu cầm thì ở
 * tab nào». Cọ của tab AI (`AI_ERASE_GROUP`) KHÔNG nằm đây: nét của nó không vào cây params và
 * hai người hỏi đã có cổng riêng cho nó.
 */
export const MASK_GROUP_SECTION: Readonly<Record<string, SectionId>> = {
  sharpen: 'color',
  'noise.reduce': 'color',
  'noise.grain': 'color',
  blemish: 'portrait',
  wrinkle: 'portrait',
  skin: 'portrait',
  tone: 'portrait',
  cleanup: 'portrait',
  texture: 'portrait',
  [PROTECT_GROUP]: 'portrait',
};

/** Tab mà một nhóm cọ sống ở đó; `null` = không cầm cọ, hoặc nhóm lạ (không gắn lớp phủ ở đâu cả). */
export function sectionOfMaskGroup(group: string | null | undefined): SectionId | null {
  if (!group) return null;
  return Object.prototype.hasOwnProperty.call(MASK_GROUP_SECTION, group)
    ? MASK_GROUP_SECTION[group]
    : null;
}

/** `'root'` là chỗ của hai trường gốc `subject` và `master_amount` — chúng không thuộc nhóm nào. */
export type GroupId = ParamGroupId | 'root';

/**
 * Đường dẫn CÓ KIỂU tới một trường lá, không phải `string` trần.
 *
 * Nhờ đó bảng ánh xạ ở §8 kiểm được bằng compiler: gõ sai một tên trường là lỗi build, chứ không
 * phải một slider im lặng không nối vào đâu cả.
 */
export type ParamPath =
  | `color.${keyof ColorParams & string}`
  | `tone.${keyof SkinToneParams & string}`
  | `blemish.${keyof BlemishParams & string}`
  | `wrinkle.${keyof WrinkleParams & string}`
  | `skin.${keyof SkinParams & string}`
  // Hai nhóm nối dây 05/09 — `RowDef.path` của PortraitPanel nay được KIỂM KIỂU thay vì đi qua
  // một chuỗi trần mà không ai bắt được lúc `tsc`.
  | `restore.${keyof RestoreParams & string}`
  | `light.${keyof LightParams & string}`
  // Makeup sâu BA cấp như HSL (`makeup.lips.amount`) — `writeParam` đi theo từng đoạn nên độ
  // sâu không phải vấn đề; riêng `enabled` là trường lá cấp hai của cả nhóm.
  | 'makeup.enabled'
  | `makeup.lips.${keyof MakeupLipsParams & string}`
  | `makeup.blush.${keyof MakeupBlushParams & string}`
  | `makeup.eyeshadow.${keyof MakeupEyeshadowParams & string}`
  | `makeup.brow.${keyof MakeupBrowParams & string}`
  | `makeup.highlight.${keyof MakeupHighlightParams & string}`
  | `makeup.contour.${keyof MakeupContourParams & string}`
  | `makeup.mascara.${keyof MakeupMascaraParams & string}`
  | `makeup.hair.${keyof MakeupHairParams & string}`
  | `makeup.lens.${keyof MakeupLensParams & string}`
  | `makeup.eyeliner.${keyof MakeupEyelinerParams & string}`
  | `makeup.teeth.${keyof MakeupTeethParams & string}`
  | `makeup.eye.${keyof MakeupEyeParams & string}`
  // ĐƯỜNG CÓ CHỈ SỐ MẢNG — bộ trang điểm riêng của MỘT khuôn mặt (G2, 01/08). Bốn cấp:
  // `makeup.faces.0.lips.amount`. `writeParam` đi được từ lâu (nó tách theo TỪNG đoạn và có
  // nhánh `Array.isArray` → `slice()`, thêm từ vụ `background.image_offset.0`); thứ còn thiếu
  // đúng là mấy dòng KHAI KIỂU này.
  //
  // `makeup.faces` trần là đường ghi CẢ MẢNG — cửa duy nhất để thêm/bớt một bộ riêng, vì
  // `ctx.set` ghi mỗi lần một lá còn một entry mới là bộ ĐẦY ĐỦ chín nhóm. Cùng lệ với
  // `heal.strokes` / `liquify.strokes`.
  | 'makeup.faces'
  | `makeup.faces.${number}.enabled`
  | `makeup.faces.${number}.lips.${keyof MakeupLipsParams & string}`
  | `makeup.faces.${number}.blush.${keyof MakeupBlushParams & string}`
  | `makeup.faces.${number}.eyeshadow.${keyof MakeupEyeshadowParams & string}`
  | `makeup.faces.${number}.brow.${keyof MakeupBrowParams & string}`
  | `makeup.faces.${number}.highlight.${keyof MakeupHighlightParams & string}`
  | `makeup.faces.${number}.contour.${keyof MakeupContourParams & string}`
  | `makeup.faces.${number}.mascara.${keyof MakeupMascaraParams & string}`
  | `makeup.faces.${number}.hair.${keyof MakeupHairParams & string}`
  | `makeup.faces.${number}.lens.${keyof MakeupLensParams & string}`
  | `makeup.faces.${number}.eyeliner.${keyof MakeupEyelinerParams & string}`
  | `makeup.faces.${number}.teeth.${keyof MakeupTeethParams & string}`
  | `makeup.faces.${number}.eye.${keyof MakeupEyeParams & string}`
  | `makeup.faces.${number}.eye.${keyof MakeupEyeParams & string}`
  | `reshape.${keyof ReshapeParams & string}`
  | `background.${keyof BackgroundParams & string}`
  | `levels.${keyof LevelsParams & string}`
  // Ba bộ kênh (HM-RT-11) sâu BA cấp như HSL (`levels.r.in_black`).
  | `levels.${'r' | 'g' | 'b'}.${keyof LevelsKenh & string}`
  | `curve.${keyof CurveParams & string}`
  | `calibration.${keyof CalibrationParams & string}`
  | `sharpen.${keyof SharpenParams & string}`
  | `noise.${keyof NoiseParams & string}`
  | `vignette.${keyof VignetteParams & string}`
  | `crop.${keyof CropParams & string}`
  // HSL và Selective Color sâu BA cấp (`hsl.orange.saturation`), nên chúng cần một tầng lồng
  // nữa. `writeParam` đi theo TỪNG đoạn nên độ sâu không giới hạn — xem ghi chú ở đó.
  | `hsl.${keyof HSLParams & string}.${keyof HSLBand & string}`
  | `selective.${Exclude<keyof SelectiveColorParams, 'mode'> & string}.${keyof SelectiveBand & string}`
  | 'selective.mode'
  // Bốn bánh xe cũng sâu ba cấp, đúng như HSL.
  | `grading.${Exclude<keyof ColorGradingParams, 'blending' | 'balance'> & string}.${keyof GradeWheel & string}`
  | 'grading.blending'
  | 'grading.balance'
  | 'subject'
  | 'master_amount';

/** Ba kiểu giá trị lá mà `params.py` dùng: float, bool (`remove_moles`, `grain_match`), str. */
export type ParamValue = number | boolean | string;

/** Nhóm mà một đường dẫn thuộc về. Đây là thứ `debounceFor()` ở §3.2 nhìn vào. */
export function groupOf(path: ParamPath): GroupId {
  const dot = path.indexOf('.');
  return dot === -1 ? 'root' : (path.slice(0, dot) as GroupId);
}

export function readParam(params: RetouchParams, path: ParamPath): ParamValue {
  if (path === 'subject') return params.subject;
  if (path === 'master_amount') return params.master_amount;
  // Đi theo TỪNG đoạn, không phải hai mức. Xem ghi chú ở `writeParam`.
  let node: unknown = params;
  for (const key of path.split('.')) {
    if (node == null || typeof node !== 'object') return undefined as unknown as ParamValue;
    node = (node as Record<string, unknown>)[key];
  }
  return node as ParamValue;
}

/**
 * Ghi một trường lá và trả về cây MỚI.
 *
 * Bất biến chứ không mutate: zustand v5 so sánh bằng tham chiếu, và một `set()` mutate tại chỗ là
 * một panel không render lại — lỗi kinh điển "kéo slider mà con số không đổi".
 */
export function writeParam(
  params: RetouchParams,
  path: ParamPath,
  value: ParamValue,
): RetouchParams {
  if (path === 'subject') return { ...params, subject: value as Subject };
  if (path === 'master_amount') return { ...params, master_amount: Number(value) };

  // SÂU BAO NHIÊU CẤP CŨNG ĐƯỢC, không phải đúng hai.
  //
  // Bản trước tách đúng một dấu chấm: nhóm là phần đầu, tên trường là TOÀN BỘ phần còn
  // lại. Với `color.exposure` thì đúng, nhưng HSL và Selective Color sâu BA cấp —
  // `hsl.orange.saturation` bị ghi thành khoá rác `params.hsl["orange.saturation"]`, còn
  // `params.hsl.orange.saturation` thật thì không bao giờ đổi. Tức là toàn bộ 24 thanh HSL và
  // 36 thanh Selective Color kéo mà ảnh không đổi gì — cùng một kiểu hỏng "ghi vào hư không"
  // đã gặp ở `texture_preset`.
  //
  // Sao chép từng cấp trên đường đi, không mutate: zustand v5 so bằng tham chiếu, mutate tại
  // chỗ là panel không render lại.
  /* LEVELS DẠNG CŨ (HM-RT-11): ghi một lá `levels.*` lên bộ cũ `channel` ∈ r/g/b thì ĐỔI DẠNG trước (không đổi
     pixel — `lib/levelsXepChong.ts`), để thanh của bộ kênh R sửa đúng bộ đang áp cho R thay vì chồng bộ thứ hai. */
  if (path.startsWith('levels.') && laDangCu(params.levels)) {
    params = { ...params, levels: chuanHoaLevels(params.levels) };
  }
  const keys = path.split('.');
  const clone = (node: unknown, depth: number): unknown => {
    // MẢNG phải sao chép bằng `slice()`, không phải spread vào `{}`. Spread một mảng ra object
    // cho `{0: x, 1: y}` — vẫn đọc được phía TS nên không có lỗi nào kêu, nhưng `to_json` gửi
    // sang engine một dict thay vì list, và `background.image_offset` (đường dẫn dạng
    // `….image_offset.0` của hai thanh Position) là đường đầu tiên đi qua nhánh này.
    if (Array.isArray(node)) {
      const copy = node.slice();
      const idx = Number(keys[depth]);
      copy[idx] = depth === keys.length - 1 ? value : clone(node[idx], depth + 1);
      return copy;
    }
    if (depth === keys.length - 1) {
      return { ...(node as Record<string, unknown>), [keys[depth]]: value };
    }
    const child = (node as Record<string, unknown>)[keys[depth]];
    return { ...(node as Record<string, unknown>), [keys[depth]]: clone(child, depth + 1) };
  };
  return clone(params, 0) as RetouchParams;
}

/* ================================================================================================
 * 3. MẶC ĐỊNH
 * ============================================================================================== */

const TEMPLATE: RetouchParams = {
  levels: {
    in_black: 0, in_white: 255, gamma: 1, out_black: 0, out_white: 255, channel: 'rgb',
    r: { in_black: 0, in_white: 255, gamma: 1, out_black: 0, out_white: 255 },
    g: { in_black: 0, in_white: 255, gamma: 1, out_black: 0, out_white: 255 },
    b: { in_black: 0, in_white: 255, gamma: 1, out_black: 0, out_white: 255 },
  },
  curve: {
    rgb: [0, 0, 1, 1], r: [0, 0, 1, 1], g: [0, 0, 1, 1], b: [0, 0, 1, 1],
    para_highlights: 0, para_lights: 0, para_darks: 0, para_shadows: 0,
    split_shadow: 0.25, split_mid: 0.5, split_highlight: 0.75, mode: 'standard',
  },
  grading: {
    shadows: { hue: 0, sat: 0, lum: 0 }, midtones: { hue: 0, sat: 0, lum: 0 },
    highlights: { hue: 0, sat: 0, lum: 0 }, master: { hue: 0, sat: 0, lum: 0 },
    blending: 50, balance: 0,
  },
  calibration: {
    shadow_tint: 0, red_hue: 0, red_sat: 0, green_hue: 0, green_sat: 0, blue_hue: 0, blue_sat: 0,
  },
  bw: {
    on: false, reds: 40, yellows: 60, greens: 40, cyans: 60, blues: 20, magentas: 80,
    tint_hue: 40, tint_sat: 0, amount: 100,
  },
  sharpen: { amount: 0, radius: 1, detail: 25, masking: 0, method: 'usm', threshold: 0, halo: 0 },
  vignette: { amount: 0, midpoint: 50, roundness: 0, feather: 50, highlights: 0 },
  noise: {
    luminance: 0, luminance_detail: 50, color: 0, color_detail: 50, chroma_method: 'guided', impulse: 0,
    grain_kind: 'film', grain_amount: 0, grain_size: 25, grain_roughness: 50,
  },
  hsl: {
    red: { hue: 0, saturation: 0, luminance: 0 }, orange: { hue: 0, saturation: 0, luminance: 0 }, yellow: { hue: 0, saturation: 0, luminance: 0 }, green: { hue: 0, saturation: 0, luminance: 0 },
    aqua: { hue: 0, saturation: 0, luminance: 0 }, blue: { hue: 0, saturation: 0, luminance: 0 }, purple: { hue: 0, saturation: 0, luminance: 0 }, magenta: { hue: 0, saturation: 0, luminance: 0 },
  },
  selective: {
    reds: { cyan: 0, magenta: 0, yellow: 0, black: 0 }, yellows: { cyan: 0, magenta: 0, yellow: 0, black: 0 }, greens: { cyan: 0, magenta: 0, yellow: 0, black: 0 }, cyans: { cyan: 0, magenta: 0, yellow: 0, black: 0 }, blues: { cyan: 0, magenta: 0, yellow: 0, black: 0 },
    magentas: { cyan: 0, magenta: 0, yellow: 0, black: 0 }, whites: { cyan: 0, magenta: 0, yellow: 0, black: 0 }, neutrals: { cyan: 0, magenta: 0, yellow: 0, black: 0 }, blacks: { cyan: 0, magenta: 0, yellow: 0, black: 0 }, mode: 'relative',
  },
  crop: {
    rect: [0, 0, 1, 1], angle: 0, quarter_turns: 0, flip_h: false, flip_v: false,
    aspect: '', eye_alignment: false, subject_locate: false,
    perspective_v: 0, perspective_h: 0,
  },
  color: {
    temperature: 0,
    tint: 0,
    exposure: 0,
    /* BẮT BUỘC có dòng này, không phải trang trí: `toPlainParams` lặp theo `Object.keys(TEMPLATE)`,
       nên khoá vắng ở đây là khoá KHÔNG BAO GIỜ xuống engine — không lỗi, không toast, thanh kéo
       mà ảnh đứng im. */
    brilliance: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    texture: 0,
    clarity: 0,
    dehaze: 0,
    vibrance: 0,
    saturation: 0,
    lut_path: '',
    /* 50 theo lệnh B.6 (31/07 khuya) — xem doc của trường phía trên. KHÔNG đặt 0: preset cũ
       nạp lên sẽ mất sạch LUT. Preset đã lưu mang số riêng của nó nên không bị đè. */
    lut_amount: 50,
    saturation_skin_protect: 0,
    lut_stage: 'mau',
    /* HM-RT-07 — bảy thanh tông cục bộ. Phải đứng trong TEMPLATE để `toPlainParams` chép lên dây. */
    local_highlights: 0,
    local_shadows: 0,
    toneeq_m8: 0,
    toneeq_m6: 0,
    toneeq_m4: 0,
    toneeq_m2: 0,
    toneeq_0: 0,
  },
  /* Hai thanh mặc định 0 — mạng dựng lại mặt KHÔNG được tự bật (xem `RestoreParams` bên engine).
     Phải đứng trong TEMPLATE để `toPlainParams` chép nó lên dây — cùng luật với `blemish` dưới. */
  restore: { face_detail: 0, skin_detail: 0 },
  tone: { unify_face: 0, unify_body: 0, temperature: 0, tint: 0, radiance: 0, rosy: 0 },
  blemish: {
    /* Phải đứng trong TEMPLATE để `toPlainParams` chép nó lên dây — xem chú ở BlemishParams. */
    stray_hair: 0,
    blemish_amount: 0,
    acne_weight: 100,
    freckle_weight: 100,
    remove_moles: false,
    reduce_shine: 0,
    dark_circles: 0,
    eye_bags: 0,
    nostril_cleanup: 0,
    lip_flakes: 0,
    spots_off: [],
  },
  wrinkle: {
    forehead: 0,
    eleven_lines: 0,
    eye_wrinkles: 0,
    nasal: 0,
    smile_line_l: 0,
    smile_line_r: 0,
    cheek: 0,
    marionette: 0,
    perioral: 0,
    neck: 0,
  },
  skin: {
    freq_sep: 0,
    high_frequency: 10,
    low_frequency: 50,
    textured_smoothing: 0,
    skin_softening: 0,
    smooth_method: 'freqsep',
    cbdl_fine: 0,
    cbdl_mid: 70,
    cbdl_coarse: 30,
    even: 0,
    sculpt: 0,
    sculpt_features: 80,
    sculpt_contours: 80,
    texture_preset: 'none',
    glossiness: 0,
    texture: 0,
    clarity: 0,
    grain_match: true,
    grain_amount: 0,
  },
  hair_restore: { smooth: 0, fullness: 0 },
  makeup: {
    enabled: true,
    lips: {
      reduce_colour: 0,
      amount: 0,
      /* Đỏ gạch #A8402F — swatch đầu bảng son app, theo THỨ TỰ BGR và viết dạng n/255 để
         `bgrToHex` round-trip về ĐÚNG mã hex đó (0.18 làm tròn sẽ lệch 1/255 và swatch "Đỏ
         gạch" không bao giờ hiện trạng thái đang-chọn với giá trị mặc định). */
      color: [47 / 255, 64 / 255, 168 / 255],
      style: 'full',
      spread: 50,
      finish: 'tint',
      gloss: 50,
      /* 35, không phải 0 — xem `MakeupLipsParams.edge_soft`. Bất biến preset-rỗng vẫn nguyên vẹn
         vì `amount` mới là cái nhân với mọi thứ: amount = 0 thì feather rộng bao nhiêu cũng ra
         maxΔ = 0.0. */
      edge_soft: 35,
    },
    /* Bốn nhóm dưới đây MẶC ĐỊNH amount = 0 và có sẵn một màu hợp lý. Màu viết dạng n/255 theo
       thứ tự BGR đúng như son: swatch đầu mỗi bảng phải tự sáng trạng thái đang-chọn lúc mở app,
       mà `bgrToHex` làm tròn 0.54 sẽ lệch 1/255 và không swatch nào khớp. */
    blush: {
      reduce_l: 0,
      reduce_r: 0,
      amount_l: 0,
      amount_r: 0,
      // Hồng đào #EF9E8A
      color: [138 / 255, 158 / 255, 239 / 255],
    },
    eyeshadow: {
      reduce_l: 0,
      reduce_r: 0,
      amount_l: 0,
      amount_r: 0,
      // Nâu tây #9A6E5A — PHẢI khớp từng bit với `EyeshadowParams.color` bên engine, nếu không
      // swatch đầu bảng không tự sáng lúc mở app (xem ghi chú thứ tự BGR ở đầu khối này).
      color: [90 / 255, 110 / 255, 154 / 255],
    },
    brow: {
      amount: 0,
      // Nâu lạnh #6B5A4E
      color: [78 / 255, 90 / 255, 107 / 255],
    },
    highlight: {
      amount: 0,
      // Champagne #F2E2C8
      color: [200 / 255, 226 / 255, 242 / 255],
    },
    contour: {
      amount: 0,
      // Nâu lạnh #8A7566
      color: [102 / 255, 117 / 255, 138 / 255],
    },
    mascara: {
      amount_l: 0,
      amount_r: 0,
      /* Mi dưới mặc định 0 — "làm luôn, tắt sẵn" (chốt của Đại ca): bốn thanh đều 0 nên
         bất biến preset-rỗng giữ nguyên, và mi dưới chỉ chạy khi được kéo có chủ ý. */
      lower_l: 0,
      lower_r: 0,
      // Đen mềm #1A1614 — khớp từng n/255 với MascaraParams.color bên engine.
      color: [20 / 255, 22 / 255, 26 / 255],
    },
    hair: {
      amount: 0,
      // Nâu hạt dẻ #6A4632 — khớp TỪNG n/255 với HairParams.color bên engine, để swatch đầu
      // bảng "Chestnut Brown" tự sáng trạng thái đang-chọn ngay lần mở app đầu tiên.
      color: [50 / 255, 70 / 255, 106 / 255],
    },
    lens: {
      amount_l: 0,
      amount_r: 0,
      // Nâu hạt dẻ #6E4B32 — khớp TỪNG n/255 với LensParams.color bên engine.
      color: [50 / 255, 75 / 255, 110 / 255],
      /* 35 chứ không 0: lens thật LUÔN có vành tối quanh mống mắt. Thiếu nó thì mống mắt đổi
         màu trông như một đĩa màu dán. Không phá bất biến preset-rỗng — `amount_l/r` = 0 là
         cả nhóm không chạy, vành đậm bao nhiêu cũng ra maxΔ = 0. */
      limbal: 35,
    },
    eyeliner: {
      amount_l: 0,
      amount_r: 0,
      // Đen mềm #1A1614 — CÙNG swatch mặc định với mascara, khớp TỪNG n/255 với engine.
      color: [20 / 255, 22 / 255, 26 / 255],
      /* Đuôi mắt 0: đuôi là một look, không phải mặc định studio. `amount_l/r` = 0 nên đuôi bao
         nhiêu cũng ra maxΔ = 0 — bất biến preset-rỗng giữ nguyên. */
      wing: 0,
    },
    /* Răng (MK-02, 18/09): hai thanh 0 ⇒ `_teeth` trả đúng mảng vào — bất biến preset-rỗng. */
    teeth: {
      whiten: 0,
      brighten: 0,
    },
    /* Mắt (MK-03, 18/09): bốn thanh 0 ⇒ `_eye_enhance` trả đúng mảng vào — bất biến preset-rỗng. */
    eye: {
      white_l: 0,
      white_r: 0,
      bright_l: 0,
      bright_r: 0,
      red_eye_l: 0,
      red_eye_r: 0,
      iris_detail_l: 0,
      iris_detail_r: 0,
      catchlight_l: 0,
      catchlight_r: 0,
      catchlight_style: 'round',
    },
    /* RỖNG = mọi mặt dùng tám nhóm chung ở trên. Đây vừa là mặc định (§D.24) vừa là hình dạng
       của mọi preset lưu trước 01/08 — xem `MakeupParams.faces`. */
    faces: [],
  },
  /* `light_softness` 30 chứ không 0 — khớp TỪNG SỐ với `LightParams` bên engine: đèn cứng tuyệt đối
     gần như không ai dùng cho chân dung. Bốn thanh còn lại 0 nên bất biến preset-rỗng giữ nguyên
     (`relight` = `neutralize` = `shadow_removal` = 0 là cả bước `_anh_sang_3d` không chạy). */
  light: { relight: 0, light_yaw: 0, light_pitch: 0, light_softness: 30, shadow_removal: 0, neutralize: 0 },
  reshape: {
    head_pitch: 0,
    head_yaw: 0,
    head_roll: 0,
    face_l: 0,
    face_r: 0,
    temple_l: 0,
    temple_r: 0,
    cheekbone_l: 0,
    cheekbone_r: 0,
    jaw_l: 0,
    jaw_r: 0,
    face_size: 0,
    v_shape_l: 0,
    v_shape_r: 0,
    jaw_length: 0,
    face_width_l: 0,
    face_width_r: 0,
    chin_taper: 0,
    chin_length: 0,
    chin_shape_l: 0,
    chin_shape_r: 0,
    double_chin: 0,
    forehead_height: 0,
    midface_length: 0,
    lower_face_length: 0,
    feature_spacing: 0,
    eye_size_l: 0,
    eye_size_r: 0,
    eye_height_l: 0,
    eye_height_r: 0,
    eye_width_l: 0,
    eye_width_r: 0,
    eye_distance_l: 0,
    eye_distance_r: 0,
    eye_position_l: 0,
    eye_position_r: 0,
    eye_corner_in_l: 0,
    eye_corner_in_r: 0,
    eye_corner_out_l: 0,
    eye_corner_out_r: 0,
    eyeball_size_l: 0,
    eyeball_size_r: 0,
    eye_tilt_l: 0,
    eye_tilt_r: 0,
    eye_symmetry: 0,
    brow_length_l: 0,
    brow_length_r: 0,
    brow_height_l: 0,
    brow_height_r: 0,
    brow_tilt_l: 0,
    brow_tilt_r: 0,
    brow_thick_lo_l: 0,
    brow_thick_lo_r: 0,
    brow_thick_up_l: 0,
    brow_thick_up_r: 0,
    brow_distance_l: 0,
    brow_distance_r: 0,
    brow_arch_l: 0,
    brow_arch_r: 0,
    nose_width: 0,
    nose_bridge_width: 0,
    nose_length: 0,
    nose_tip_size: 0,
    nose_tip_lift: 0,
    mouth_size: 0,
    mouth_width: 0,
    upper_lip: 0,
    lower_lip: 0,
    mouth_corner_lift: 0,
    mouth_position: 0,
    mouth_shift: 0,
    mouth_tilt: 0,
    cupid_bow: 0,
    symmetrize: 0,
  },
  // Mảng RỖNG là mặc định, nên `isIdentityParams` của một ảnh chưa rà vẫn đúng.
  heal: { strokes: [] },
  liquify: { strokes: [] },
  local: { strokes: [], layers: [] },
  background: {
    clean_backdrop: 0, unify_lighting: 0, debanding: 0, shadow_backdrop: 0,
    blur: 0, blur_depth: 100, blur_grain: 15, blur_bokeh: 0, blur_highlights: 0,
    mode: 'keep', color: [1, 1, 1], image_path: '', fit: 'cover',
    image_offset: [0, 0], image_zoom: 100, spots: [],
    gradient_kind: 'linear', gradient_from: [1, 1, 1], gradient_to: [0.45, 0.45, 0.45],
    gradient_angle: 90, gradient_center: [0.5, 0.42], gradient_scale: 100,
    edge_shift: 0, edge_feather: 0, spill: 0, light_wrap: 0,
  },
  subject: 'female',
  master_amount: 100,
  /* CÔNG THỨC MỚI TINH mang bản HIỆN HÀNH — đây là chỗ DUY NHẤT app đóng dấu bản mới lên một công
     thức mà không qua lệnh nâng cấp. Khác engine CÓ CHỦ Ý: `RetouchParams()` bên Python mặc định bản
     CŨ vì ở đó «mặc định» nghĩa là «dữ liệu thiếu trường»; ở đây nó nghĩa là «ảnh vừa nhập». */
  pipeline_version: PIPELINE_VERSION_CURRENT,
};

/** `RetouchParams()` của Python: một cây MỚI mỗi lần gọi, không phải một singleton dùng chung. */
export function defaultParams(): RetouchParams {
  return structuredClone(TEMPLATE);
}

/** Mặc định của MỘT nhóm — thứ `resetGroup()` ghi đè lên. */
export function defaultGroup<G extends ParamGroupId>(group: G): RetouchParams[G] {
  return structuredClone(TEMPLATE[group]);
}

export function cloneParams(params: RetouchParams): RetouchParams {
  return structuredClone(params);
}

/* ================================================================================================
 * 4. PRESET THEO NHÓM CHỦ THỂ — SINH từ `params.py` (`presetChuThe.sinh.ts`), không chép tay
 * ============================================================================================== */

type PresetPatch = Partial<{
  [G in ParamGroupId]: Partial<Record<string, number>>;
}>;

/* MỘT NGUỒN (`TAY-A2`, Codex chốt 26/09 theo quyền Boss giao): bảng engine là chủ — đường Auto (`preset_for`) và chip chủ thể
   đọc cùng bộ số. Không khai lại ở đây; sửa `SUBJECT_PRESETS` của `params.py` rồi sinh lại file (lệnh ở đầu
   `presetChuThe.sinh.ts`). Chỉ áp ở cú bấm chip / Auto — số đã lưu trong ảnh không bị đọc lại theo bảng. */
export const SUBJECT_PRESETS: Record<Subject, PresetPatch> = SUBJECT_PRESETS_SINH;

/** `preset_for(subject)` của Python. Người dùng chỉnh tiếp từ đây. */
export function presetFor(subject: Subject): RetouchParams {
  const p = defaultParams();
  p.subject = subject;
  const patch = SUBJECT_PRESETS[subject] ?? {};
  for (const gid of PARAM_GROUPS) {
    const values = patch[gid];
    if (!values) continue;
    const group = p[gid] as unknown as Record<string, number>;
    for (const [key, value] of Object.entries(values)) {
      if (key in group) group[key] = Number(value);
    }
  }
  return p;
}

/**
 * Các nhóm mà chip Nhóm chủ thể ĐƯỢC PHÉP ghi — suy từ chính `SUBJECT_PRESETS` (blemish / wrinkle /
 * skin / tone), không liệt kê tay để preset thêm nhóm mới là danh sách tự theo.
 */
export const SUBJECT_GROUPS: readonly ParamGroupId[] = PARAM_GROUPS.filter((gid) =>
  Object.values(SUBJECT_PRESETS).some((patch) => patch[gid] !== undefined),
);

/**
 * Chọn chip Nhóm chủ thể TRÊN một cây params đang có (UX-02, 22/08).
 *
 * Chỉ các nhóm chân dung trong `SUBJECT_GROUPS` về mặc định rồi nhận patch của chủ thể; MỌI THỨ
 * KHÁC GIỮ NGUYÊN — nét vá Heal, Liquify, mask cọ cục bộ, crop, màu, LUT, phông. Bản cũ
 * `commitParams(presetFor(subject))` dựng cây mới từ `defaultParams()`, nên bấm «Male» ở giữa
 * Skin Tone là 20 phút vá mụn + màu + crop bay sạch không hỏi. «Chọn loại da» chỉ được đụng tới
 * da.
 */
export function applySubjectPreset(params: RetouchParams, subject: Subject): RetouchParams {
  const next = cloneParams(params);
  next.subject = subject;
  const patch = SUBJECT_PRESETS[subject] ?? {};
  for (const gid of SUBJECT_GROUPS) {
    const group = defaultGroup(gid) as unknown as Record<string, number>;
    const values = patch[gid];
    if (values) {
      for (const [key, value] of Object.entries(values)) {
        if (key in group) group[key] = Number(value);
      }
    }
    (next as unknown as Record<string, unknown>)[gid] = group;
  }
  /* ĐỐM TẮT BẰNG TAY SỐNG QUA CÚ ĐỔI CHIP (SPOT-01, 18/09). Vòng lặp trên dựng lại CẢ nhóm
     `blemish` từ mặc định, mà `spots_off` không phải «mức chỉnh của loại da» — nó là toạ độ trên
     mặt của đúng tấm ảnh này, cùng loại với nét vá (`heal` vốn nằm ngoài `SUBJECT_GROUPS`). */
  next.blemish.spots_off = [...params.blemish.spots_off];
  return next;
}

/**
 * Người dùng đã tự tay chỉnh thanh nào trong các nhóm chủ thể chưa — để vỏ panel HỎI LẠI trước khi
 * chip mới ghi đè chúng. So với đúng preset của chủ thể đang chọn: cây bằng preset thì chưa có
 * gì của người dùng trong đó, ghi đè không cần hỏi.
 */
export function hasSubjectGroupEdits(params: RetouchParams): boolean {
  const base = presetFor(params.subject);
  for (const gid of SUBJECT_GROUPS) {
    const a = params[gid] as unknown as Record<string, unknown>;
    const b = base[gid] as unknown as Record<string, unknown>;
    for (const key of Object.keys(b)) {
      /* Lá MẢNG (`blemish.spots_off`, SPOT-01): `[] !== []` luôn đúng nên so tham chiếu là hỏi
         lại ở MỌI cú bấm chip; mà nó cũng không phải thứ chip ghi đè (`applySubjectPreset`
         giữ nguyên nó) — không có gì để hỏi. */
      if (Array.isArray(b[key])) continue;
      if (a?.[key] !== b[key]) return true;
    }
  }
  return false;
}

/* ================================================================================================
 * 5. SO SÁNH VÀ SERIALIZE
 * ============================================================================================== */

/**
 * Cây tham số ở dạng gửi được lên dây, KHOÁ THEO ĐÚNG THỨ TỰ CỦA `TEMPLATE`.
 *
 * Thứ tự khoá cố định là thứ làm cho `paramsEqual` dưới đây so sánh được bằng `JSON.stringify`:
 * `writeParam` giữ nguyên thứ tự, nhưng một preset nạp từ file thì không, và một cây có cùng nội
 * dung mà khác thứ tự khoá sẽ bị đọc thành "đã chỉnh sửa" → chấm dirty sáng lên trên một ảnh chưa
 * ai động vào.
 */
export function toPlainParams(params: RetouchParams): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const gid of PARAM_GROUPS) {
    const src = params[gid] as unknown as Record<string, ParamValue>;
    const tpl = TEMPLATE[gid] as unknown as Record<string, ParamValue>;
    const group: Record<string, ParamValue> = {};
    for (const key of Object.keys(tpl)) group[key] = src[key];
    out[gid] = group;
  }
  out.subject = params.subject;
  out.master_amount = params.master_amount;
  /* LÊN DÂY LUÔN, kể cả khi là bản cũ: engine đọc «thiếu trường» là bản cũ nên bỏ đi cũng ra cùng
     pixel — nhưng khi đó HAI công thức khác phiên bản có CÙNG bản plain, và mọi khoá app dựng từ
     plain (bộ điều phối, B′, lô xuất) sẽ trúng ô của nhau. Trường nào đổi pixel thì phải có mặt ở
     mọi nơi khoá được dựng. */
  out.pipeline_version = pipelineVersionOf(params.pipeline_version);
  return out;
}

/** So CHÍNH XÁC — kể cả phiên bản xử lý (nó đổi pixel, nên một cú nâng cấp là một thay đổi thật). */
export function paramsEqual(a: RetouchParams, b: RetouchParams): boolean {
  return JSON.stringify(toPlainParams(a)) === JSON.stringify(toPlainParams(b));
}

/** Bản plain BỎ phiên bản xử lý — cho những câu hỏi «đã chỉnh gì chưa», xem khối 1b. */
function plainBoPhienBan(params: RetouchParams): Record<string, unknown> {
  const out = toPlainParams(params);
  delete out.pipeline_version;
  return out;
}

const IDENTITY_KHONG_PHIEN_BAN = JSON.stringify(plainBoPhienBan(TEMPLATE));

/** `is_identity()` của Python: pipeline trả thẳng ảnh gốc, nên `/preview` có thể bỏ qua một lượt.
 *  KHÔNG hỏi phiên bản xử lý — công thức rỗng cho cùng ảnh gốc ở mọi thứ tự (khối 1b). */
export function isIdentityParams(params: RetouchParams): boolean {
  return JSON.stringify(plainBoPhienBan(params)) === IDENTITY_KHONG_PHIEN_BAN;
}

/* ── Chữ ký crop của slot `before` ─────────────────────────────────────────────────────────────
 *
 * Ảnh `before` giờ render VỚI nhóm `crop` của chính tấm ảnh — không phải `params: {}` — để hai
 * nửa của thanh so sánh cùng một khung hình. Trước đây before giữ khổ gốc chưa cắt, còn after đã
 * cắt; Viewer ép cả hai vào một hộp nên một trong hai LUÔN bị bóp méo — đúng lỗi "hình bên trong
 * bị bóp méo scale từ tỉ lệ đã chọn ở tab crop".
 *
 * Chữ ký trả lời một câu hỏi duy nhất: "ảnh before đang cache được render với hình học nào?".
 * `null` = không có phép cắt nào (params mặc định, HOẶC render dưới cờ `skipCrop`) — hai trường
 * hợp cho ra cùng pixel nên cùng một chữ ký, nhờ vậy vào/ra tab Crop khi CHƯA cắt gì không tốn
 * lượt render nào. `aspect` bị loại khỏi chữ ký vì `geometry.py` cố ý không đọc nó — nó là ràng
 * buộc của UI lúc kéo tay nắm, đổi nó không đổi một pixel.
 */
const CROP_SIG_IDENTITY = (() => {
  const crop = { ...(toPlainParams(TEMPLATE).crop as Record<string, unknown>) };
  delete crop.aspect;
  return JSON.stringify(crop);
})();

export function cropSignature(params: RetouchParams): string | null {
  const crop = { ...(toPlainParams(params).crop as Record<string, unknown>) };
  delete crop.aspect;
  const sig = JSON.stringify(crop);
  return sig === CROP_SIG_IDENTITY ? null : sig;
}

/**
 * Chữ ký của những nét cọ mà MẶT NẠ engine trả về phụ thuộc vào — `''` khi không có nét nào
 * (HAIR-01, 18/09).
 *
 * Lớp `stray` của `/hair/masks` KHÔNG còn chỉ là đầu ra của detector: từ 18/09 nó là mask ĐÃ
 * SỬA bằng nét cọ 'cleanup' và đã trừ vùng 'protect' (`hairrestore.mask_overlay` gọi đúng
 * `localmask.apply_edits` mà pipeline gọi). Cái gì vào kết quả thì phải vào KHOÁ CACHE: thiếu
 * dòng này thì tô xong một nét, lớp phủ trúng cache cũ và hiện lại mask TRƯỚC khi tô — người
 * dùng đọc ra «cọ không ăn» rồi tô tiếp, tô tiếp nữa.
 *
 * Bốn nhóm cọ da còn lại KHÔNG vào đây: chúng không đổi một pixel nào của ba mặt nạ ấy, và
 * nhét chúng vào là mỗi nét sharpen cũng đánh rơi cache của một lượt hỏi 1,3–2,8 s.
 */
export function maskStrokeSignature(params: RetouchParams): string {
  const strokes = (params as { local?: { strokes?: unknown } }).local?.strokes;
  if (!Array.isArray(strokes)) return '';
  const song = (strokes as LocalMaskStroke[]).filter(
    (s) => s && s.enabled !== false && (s.group === CLEANUP_GROUP || s.group === PROTECT_GROUP),
  );
  /* Thứ tự nét CÓ NGHĨA với hai nhóm này (`ORDERED_MASK_GROUPS`) nên chữ ký giữ nguyên thứ tự
     danh sách, không sắp xếp lại. */
  return song.length
    ? JSON.stringify(song.map((s) => [s.group, s.erase ? 1 : 0, s.radius, s.points]))
    : '';
}

/**
 * Lớp mask do ENGINE vẽ sẵn (`/hair/masks`) có dán đúng chỗ trên khung xem hiện tại không?
 *
 * PNG ấy ở khổ ĐÃ RENDER, tức ĐÃ CẮT. Khung xem thì có lúc là khung CHƯA CẮT: đang biên tập
 * crop, hoặc phép cắt không chiếu ngược được (bám mắt / bám chủ thể) — lúc đó `App.tsx` truyền
 * `chieu = null` và `Viewer` chiếu đồng nhất. Ảnh CÓ phép cắt + chiếu đồng nhất = hai hệ toạ
 * độ, và lớp mask dán lệch đúng bằng phép cắt.
 *
 * `daChieu` = `Viewer` đang có một phép chiếu thật (`!laChieuDay(chieu)`).
 */
export function maskLayerAligned(params: RetouchParams, daChieu: boolean): boolean {
  return daChieu || cropSignature(params) === null;
}

/** Nhóm crop dạng plain để gửi cho engine, hoặc `null` khi nó không đổi pixel nào. */
export function cropGroupForBefore(params: RetouchParams): Record<string, unknown> | null {
  return cropSignature(params) === null ? null : (toPlainParams(params).crop as Record<string, unknown>);
}

/**
 * "Mọi thứ NGOÀI crop đều là mặc định" — điều kiện để `after` trùng pixel với một `before` đã
 * render cùng crop, tức là điều kiện được phép alias hai objectURL thay vì render thêm một lượt.
 * (`isIdentityParams` cũ quá chặt cho việc này: chỉ cần cắt ảnh là nó false, và chuỗi mở ảnh
 * trả thêm một lượt render cho ra đúng những pixel đã có.)
 */
export function isIdentityExceptCrop(params: RetouchParams): boolean {
  const a = plainBoPhienBan(params);
  const b = plainBoPhienBan(TEMPLATE);
  delete a.crop;
  delete b.crop;
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * BỘ THAM SỐ NÀY CÓ CẦN MẶT NẠ TÓC KHÔNG — tức có phải trả ~9 giây BiRefNet cho ảnh này không.
 *
 * BẢN SAO ĐÚNG TỪNG DÒNG của `background.needs_matte()` bên engine (`replaces()` cộng thêm
 * đúng một ca: thanh Background Blur). Hai đầu của MỘT quyết định, và cả hai phải nói cùng một
 * câu — lệch theo chiều "app tưởng không cần" là app bắn một lượt `/preview` mà engine trả về
 * ảnh chưa đổi nền; lệch theo chiều kia là app bắt người dùng chờ chín giây cho một việc engine
 * không hề làm.
 *
 * `BackgroundPanel` đã có một bản sao thứ ba viết bằng `ctx.get(...)`; nó gọi hàm này thay vì
 * tự tính, để chỉ còn ĐÚNG MỘT câu trả lời trong cả app.
 */
export function needsMatte(params: RetouchParams): boolean {
  const bg = params.background;
  if (!bg) return false;
  const mode = String(bg.mode ?? 'keep').toLowerCase();
  if (mode === 'color' || mode === 'gradient' || mode === 'transparent') return true;
  if (mode === 'image' && String(bg.image_path ?? '') !== '') return true;
  return Number(bg.blur ?? 0) > 0;
}

function laObjectThuong(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Trộn một nhóm con lồng của `mergeParams` VÀO bản mặc định `dich` (đã là bản sao riêng của `defaultParams()`):
 * lá number/boolean/string đúng kiểu; nhóm con sâu hơn thì đệ quy; lá MẢNG SỐ (màu `[r,g,b]` của Makeup) nhận khi
 * cùng độ dài và toàn số hữu hạn. Mảng ở CẤP NHÓM (nét cọ) vẫn không đi qua đây — luật §C-3 giữ nguyên.
 */
function tronNhomCon(dich: Record<string, unknown>, nguon: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(nguon)) {
    if (!(key in dich)) continue;
    const current = dich[key];
    if (typeof current === 'number' && typeof value === 'number') dich[key] = value;
    else if (typeof current === 'boolean' && typeof value === 'boolean') dich[key] = value;
    else if (typeof current === 'string' && typeof value === 'string') dich[key] = value;
    else if (laObjectThuong(current) && laObjectThuong(value)) tronNhomCon(current, value);
    else if (Array.isArray(current) && Array.isArray(value) && value.length === current.length
      && current.every((x) => typeof x === 'number')
      && value.every((x) => typeof x === 'number' && Number.isFinite(x))) dich[key] = value.slice();
  }
}

/**
 * `RetouchParams.from_dict` của Python: BỎ QUA khoá lạ, tự điền khoá thiếu.
 *
 * Preset lưu từ bản cũ phải mở được ở bản mới và ngược lại — một app chỉnh ảnh làm hỏng preset của
 * người dùng sau mỗi lần cập nhật là app không dùng được.
 */
export function mergeParams(data: unknown): RetouchParams {
  const out = defaultParams();
  if (typeof data !== 'object' || data === null) return out;
  const src = data as Record<string, unknown>;

  for (const gid of PARAM_GROUPS) {
    const patch = src[gid];
    if (typeof patch !== 'object' || patch === null) continue;
    const group = out[gid] as unknown as Record<string, ParamValue>;
    for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
      if (!(key in group)) continue; // khoá lạ — bỏ qua, y như phía Python
      const current = group[key];
      if (typeof current === 'number' && typeof value === 'number') group[key] = value;
      else if (typeof current === 'boolean' && typeof value === 'boolean') group[key] = value;
      else if (typeof current === 'string' && typeof value === 'string') group[key] = value;
      /* NHÓM CON LỒNG (sửa ở HM-RT-11): dải HSL, dải Selective, bánh xe Grading, nhóm con Makeup, bộ kênh
         Levels. Bản cũ chỉ chép lá cấp hai nên mọi nhóm con rơi về mặc định IM LẶNG — đo 24/09: lưu phiên với
         `hsl.red.saturation` 33 · `grading.shadows.sat` 44 rồi mở lại ⇒ cả hai về 0 (mất chỉnh HSL / Selective /
         Grading / Makeup mỗi lần mở lại app, từ bản tự lưu phiên 19/08). Python `_build` vốn đệ quy — đây là bản
         đối xứng của nó, cùng luật lá (đúng kiểu mặc định mới nhận, khoá lạ bỏ). */
      else if (laObjectThuong(current) && laObjectThuong(value)) tronNhomCon(current, value);
    }
  }
  if (typeof src.subject === 'string' && (SUBJECTS as readonly string[]).includes(src.subject)) {
    out.subject = src.subject as Subject;
  }
  if (typeof src.master_amount === 'number') out.master_amount = src.master_amount;
  /* DỮ LIỆU ĐÃ LƯU thiếu trường ⇒ BẢN CŨ (khối 1b). `out` dựng từ `defaultParams()` nên đang mang bản
     HIỆN HÀNH — dòng này là thứ ngăn một phiên/preset của bản 1.9 lặng lẽ đổi thứ tự khi mở lại. */
  out.pipeline_version = pipelineVersionOf(src.pipeline_version);
  return out;
}

/**
 * Cây tham số như engine sẽ THẤY khi có nhóm đang bị ẩn.
 *
 * Nút Ẩn/hiện của một nhóm (`GroupActions`, §1.2) KHÔNG xoá giá trị — nó chỉ gửi nhóm đó đi ở
 * trạng thái mặc định, để người dùng bật lại là thấy nguyên si những gì mình đã đặt. Vì thế phép
 * thay thế nằm ở đây, trên đường ra dây, chứ không phải ở `params`.
 */
export function withBypass(
  params: RetouchParams,
  bypassed: Readonly<Record<string, boolean>>,
): RetouchParams {
  const hidden = PARAM_GROUPS.filter((gid) => bypassed[gid]);
  if (hidden.length === 0) return params; // giữ nguyên tham chiếu — không nhóm nào bị ẩn
  const out: RetouchParams = { ...params };
  for (const gid of hidden) {
    (out as unknown as Record<string, unknown>)[gid] = defaultGroup(gid);
  }
  return out;
}

/** Chỉ NHÓM GỐC (khoá của RetouchParams) ẩn được bằng con mắt — `withBypass` ở trên thay CẢ
 *  NHÓM bằng mặc định theo đúng các khoá này. Id nhóm con của panel ('reshape.eyes'…) không
 *  phải khoá params nên con mắt ở đó là no-op — UI phải TẮT nút thay vì để bấm-mà-không-đổi-gì
 *  (17/08, ~28 nhóm trên 7 tab dính). Khi nào có map id-con → trường thì mở lại từng nhóm. */
export const BYPASSABLE_GROUPS: ReadonlySet<string> = new Set(PARAM_GROUPS);

/** Lỗi CHẶN render — phân biệt với cờ lành ('noface'…): ảnh không mặt vẫn được preview,
 *  /analyze, warm phiên nháp và đuổi LaMa như thường. Nguồn duy nhất từ 17/08 — Filmstrip và
 *  usePreviewScheduler cùng đọc bảng này, đừng chép thêm bản thứ ba. */
export const BROKEN_ERROR_KINDS: ReadonlySet<string> = new Set(['unreadable', 'timeout']);
export function isBrokenPhotoError(error: PhotoError | null | undefined): boolean {
  return !!error && BROKEN_ERROR_KINDS.has(error.kind);
}

/* ================================================================================================
 * 6. MỘT ẢNH TRONG PHIÊN LÀM VIỆC
 * ============================================================================================== */

/**
 * Header `X-Retouch-Meta` của `/preview`, đúng những trường service gửi.
 *
 * `width`/`height`/`mp`/`bytes` là của ẢNH GỐC, không phải của proxy. `scale` = proxy ÷ gốc.
 */
export interface PhotoMeta {
  path: string;
  name: string;
  width: number;
  height: number;
  mp: number;
  bytes: number;
  scale: number;
  orientation: number;
}

export type PhotoError =
  /** 500 từ `/preview` — thường là `imread` trả None: file hỏng, HEIC chưa có codec, mất quyền đọc. */
  | { kind: 'unreadable'; message: string }
  /** `meta.faces === 0`. KHÔNG phải lỗi — `apply()` trả nguyên ảnh và đó là hành vi đúng. */
  | { kind: 'no-face' }
  /**
   * Quá 8000 ms. Nguyên nhân khác `unreadable` thì cách sửa cũng khác — không gộp hai cái.
   *
   * `message` BẮT BUỘC, không phải trang trí: dải phim in `error.message` ra tooltip và rơi về
   * "không đọc được" khi thiếu — tức nói dối về một file đọc được hoàn hảo, chỉ vì một lượt
   * render lâu quá.
   */
  | { kind: 'timeout'; message: string };

export type Rating = 0 | 1 | 2 | 3 | 4 | 5;

/**
 * CỜ CHỌN-LỌC KIỂU LIGHTROOM (UX-11 cull, 22/08) — ba trạng thái, MỘT trường.
 *
 * Vì sao MỘT trường tri-state chứ không phải hai boolean (`flagged` + `rejected`): hai boolean
 * mã hoá được BỐN trạng thái, mà nghiệp vụ chỉ có ba — ô thứ tư («vừa giữ vừa loại») là một
 * trạng thái không ai định nghĩa và sớm muộn cũng có một đường ghi tạo ra nó. Một `union` thì
 * `tsc` không cho phép tồn tại ca đó, và mọi chỗ đọc chỉ cần một phép so.
 *
 * Trường này THAY CHO `Photo.flagged` cũ (boolean, phím P «đánh dấu»): `flagged === true` chính
 * là `'pick'`, nên đây là một phép NỚI nghĩa chứ không phải một khái niệm thứ hai chạy song
 * song. Đổi tên trường (chứ không thêm trường mới) là cố ý: `tsc` chỉ ra ĐỦ mọi chỗ đọc cờ cũ,
 * không chỗ nào lỡ đứng lại ở thế giới hai trạng thái mà build vẫn xanh (bản ghi nhớ của dải
 * phim `lib/filmstripList.ts` là đúng một chỗ như thế — nó so 9 trường để quyết định vẽ lại).
 *
 * BẤT BIẾN SỐNG CÒN: cờ này là một NHÃN TRONG PHIÊN. Không một đường nào của nó được chạm file
 * gốc trên đĩa — «loại» nghĩa là «đừng xuất tấm này», không bao giờ nghĩa là «xoá tấm này».
 * Nó cũng KHÔNG lọc lô xuất đang chạy: xem `StripFilter` và `exportBatchIds`.
 */
export type CullFlag = 'none' | 'pick' | 'reject';

/** Ba trạng thái theo đúng thứ tự người dùng đi qua — dùng cho thanh chip lọc và bảng phím. */
export const CULL_FLAGS: readonly CullFlag[] = ['none', 'pick', 'reject'];

/**
 * LOẠI TÀI LIỆU — ảnh đơn có file trên đĩa, hay một Blank Canvas không có file.
 *
 * Thiếu hẳn field (hoặc `'photo'`) = ảnh đơn NHƯ TRƯỚC NAY: bất biến `id === path === file trên
 * đĩa` giữ nguyên, mọi code cũ chạy y hệt. `'canvas'` là trường hợp MỚI: một tài liệu KHÔNG có
 * file — `path` để RỖNG để nếu chẳng may một endpoint nào lỡ được gọi thì nó ném ngay chứ không
 * `imread` nhầm một file lạ. Đây là "trường hợp N=0 của Collage" (§3.3): không ô, không phiên
 * engine, không tranh LRU — bậc thang đúng để làm trước Collage.
 */
export type PhotoKind = 'photo' | 'canvas';

/**
 * Blank Canvas BACKGROUND. All three are drawn by the APP (the HYBRID path, as for the Design tab):
 * the app builds and shows the canvas in the webview, and the engine only composites at EXPORT.
 *   · `white`       nền trắng đặc.
 *   · `transparent` app vẽ ô caro báo "vùng trong suốt" (như `background.checker_plate` của engine).
 *   · `color`       một mã màu CSS (`#rrggbb`).
 */
export type CanvasBackground =
  | { type: 'white' }
  | { type: 'transparent' }
  | { type: 'color'; color: string };

/**
 * Mô tả một Blank Canvas: khổ giấy (px) + nền. Người dùng chọn preset/px/đơn vị trong hộp thoại
 * New Document rồi mọi thứ quy về PIXEL ở đây — engine và trình duyệt đều làm việc trên pixel.
 */
export interface CanvasSpec {
  /** Cạnh ngang, px. */
  w: number;
  /** Cạnh dọc, px. */
  h: number;
  background: CanvasBackground;
}

/** Ảnh trong phiên làm việc. `params` là preset của RIÊNG ảnh này. */
export interface Photo {
  /** = `path`, chuẩn hoá. Với canvas: một khoá tổng hợp KHÔNG phải đường dẫn đĩa. */
  id: string;
  /** Đường dẫn file trên đĩa. Với `kind==='canvas'` thì RỖNG — canvas không có file. */
  path: string;
  name: string;
  /**
   * Loại tài liệu. Thiếu/`'photo'` = ảnh đơn (bất biến cũ). `'canvas'` = Blank Canvas không path:
   * mọi endpoint engine (`/preview` `/analyze` `/landmarks` `/matte` `/thumb` `/jobs`) đều
   * `imread` từ `path` nên KHÔNG được gọi cho canvas — app tự dựng, engine chỉ ghép lúc xuất.
   */
  kind?: PhotoKind;
  /** Chỉ có khi `kind==='canvas'`: khổ + nền. `null`/thiếu với ảnh đơn. */
  canvas?: CanvasSpec | null;
  /**
   * TÀI LIỆU COLLAGE (03/08) — chỉ có khi tài liệu là một collage; `null`/thiếu với ảnh đơn và
   * với Blank Canvas thường.
   *
   * Collage là MỘT CANVAS CÓ DOC, không phải một `kind` thứ ba — quyết định nền của cả đợt: giữ
   * `kind: 'canvas'` nghĩa là MỌI guard `isCanvas` đang có (không `/preview`, không `/analyze`,
   * không `/thumb`, không `/landmarks`) tự áp lên collage mà không ai phải sửa một dòng nào.
   * Doc chỉ giữ `photoId` trỏ vào thư viện (câu 5 — chung MỘT bộ tham số, không bản sao); xem
   * `lib/collage.ts` để biết toàn bộ hình học.
   */
  collage?: CollageDoc | null;
  /** null tới khi `/preview` đầu tiên trả header. */
  meta: PhotoMeta | null;
  /** null tới khi `/analyze` chạy. */
  analysis: Analysis | null;
  params: RetouchParams;
  rating: Rating;
  /**
   * CỜ GIỮ / LOẠI (UX-11) — thay cho `flagged: boolean` của bản trước; xem `CullFlag`.
   * `'none'` là mặc định «chưa xét», và đó là giá trị của mọi ảnh vừa nạp.
   */
  cull: CullFlag;
  /**
   * BUỔI CHỤP mà tấm này thuộc về (mục 7, phiên 2) — id của một `BuoiChup` (`lib/buoiChup.ts`).
   *
   * OPTIONAL, và THIẾU LÀ MẶC ĐỊNH: không có trường này nghĩa là «không buổi», tức đúng hành vi
   * của app trước tính năng này. Đây là trường DUY NHẤT mà lớp buổi chụp thêm vào `Photo` — mọi
   * thứ còn lại (tên khách, ngày, ghi chú, cờ cull nhớ theo buổi, khuôn xuất) sống trong
   * `BuoiChup` và được tra bằng chính id này.
   *
   * KIỂU `string` CHỨ KHÔNG `string | null`: «không buổi» đã có một cách biểu diễn là VẮNG MẶT,
   * và hai cách biểu diễn cho một trạng thái là hai nhánh `if` sẽ lệch nhau. Gỡ nhãn = `delete`
   * / gán `undefined`, không bao giờ gán `null`.
   *
   * Nó là một NHÃN: đổi nó không đụng một byte nào của file trên đĩa, y như `cull`.
   */
  buoiId?: string;
  /**
   * GỢI Ý LỌC ẢNH (HM-AI-04) — kết quả engine `POST /cull` cho tấm này; xem `lib/goiYLoc.ts`.
   * VẮNG = chưa chấm (hành vi cũ). Là NHÃN CỦA MÁY, tách hẳn khỏi `cull`: máy KHÔNG BAO GIỜ đặt cờ
   * Giữ/Loại, không vào undo, không làm `dirty`, không đổi một bit ảnh.
   */
  goiY?: GoiYLoc;
  /**
   * SNAPSHOT CÓ TÊN (HM-RT-14) — các phương án chỉnh đã chụp của RIÊNG tấm này. OPTIONAL, vắng = không có
   * (đúng hành vi cũ), cùng khuôn `buoiId`. Nằm NGOÀI `params` có chủ ý: undo, preset, «Chép chỉnh sửa», lô
   * xuất đều đi trên `params` nên không đường nào mang snapshot theo. Xem `lib/snapshot.ts`.
   */
  snapshots?: readonly PhotoSnapshot[];
  /**
   * LUẬT EXIF ĐÃ TỰ ÁP LÚC NHẬP (HM-RT-26) — tên các luật, theo thứ tự chồng. OPTIONAL, vắng =
   * không luật nào áp (hành vi cũ), cùng khuôn `buoiId`. Là một GHI NHẬN, không phải trạng thái: chip
   * trên khung xem chỉ hiện khi ảnh còn `dirty` (⌘Z về mặc định ⇒ chip tắt theo, không nói dối). Seri
   * hay thông số chụp KHÔNG nằm ở đây — chỉ tên luật người dùng tự đặt.
   */
  luatExif?: readonly string[];
  /** `params` khác mặc định của subject đang chọn. */
  dirty: boolean;
  /** objectURL của `/preview` với params CHỈ gồm nhóm crop. Ai tạo thì người đó phải revoke. */
  beforeUrl: string | null;
  /** `cropSignature()` của lượt render đã tạo ra `beforeUrl` — null khi chưa cắt gì / skipCrop. */
  beforeCropSig: string | null;
  /** objectURL của `/preview { params }`. Có thể TRÙNG `beforeUrl` khi params là mặc định. */
  afterUrl: string | null;
  /**
   * objectURL của `/thumb` — ảnh GỐC cỡ 160px cho filmstrip.
   *
   * Riêng một trường chứ không dùng lại `beforeUrl`: `beforeUrl` chỉ có ở ảnh ĐANG MỞ, nên
   * filmstrip sẽ chỉ hiện đúng một ô có ảnh và phần còn lại là các ô trống.
   */
  thumbUrl: string | null;
  /** Số khuôn mặt engine tìm thấy, từ `X-Retouch-Meta`. null = chưa render lần nào. */
  faces: number | null;
  /** `ms` của lần render gần nhất — tốc độ mà người dùng thực sự cảm thấy. */
  lastRenderMs: number | null;
  /**
   * SỐ HIỆU BẢN DỰNG — tăng một nấc MỖI LẦN thứ sinh ra pixel đổi (08/09, audit Astra R2-003).
   *
   * VÌ SAO KHÔNG DÙNG `lastRenderMs` LÀM KHOÁ CACHE, dù nó từng được dùng đúng như thế: nó là
   * THỜI LƯỢNG của lượt render (xem dòng ngay trên), không phải mốc thời gian và cũng không phải
   * số hiệu. Hai hệ quả, cái sau tệ hơn cái trước:
   *   · hai lượt render khác nhau có thể trùng số mili giây ⇒ khoá không đổi;
   *   · và nó chỉ đổi khi CHÍNH tấm ấy được render lại ở khung xem — mà sửa hàng loạt, dán chỉnh
   *     sửa, undo/redo thì tấm trong album KHÔNG đi qua khung xem lần nào. Ô album và ô ghép ảnh
   *     cứ thế giữ hình cũ, và lỗi khó tái hiện vì «đôi lúc lại đúng» (số ms tình cờ đổi).
   *
   * Tăng ở ĐÚNG bốn cửa ghi `params` trong `store/useStore.ts` (một cửa lẻ, undo/redo, và hai
   * cửa lô). Đó là chỗ tài liệu đổi — không phải chỗ ảnh được vẽ.
   */
  renderRev: number;
  error: PhotoError | null;
}

export function makePhoto(path: string): Photo {
  const name = path.split(/[\\/]/).pop() || path;
  return {
    id: path,
    path,
    name,
    meta: null,
    analysis: null,
    params: defaultParams(),
    rating: 0,
    cull: 'none',
    /* Ảnh mới nạp KHÔNG thuộc buổi nào. Khai thẳng `undefined` thay vì bỏ trắng là cố ý: dòng
       này là chỗ duy nhất một người đọc `makePhoto` thấy được rằng trường ấy tồn tại, và
       «không buổi» là mặc định — thiếu nó thì lớp buổi chụp vô hình với người đọc mã. */
    buoiId: undefined,
    dirty: false,
    beforeUrl: null,
    beforeCropSig: null,
    afterUrl: null,
    thumbUrl: null,
    faces: null,
    lastRenderMs: null,
    renderRev: 0,
    error: null,
  };
}

/**
 * MỘT BLANK CANVAS — một `Photo` KHÔNG có file trên đĩa.
 *
 * Dựng trên nền `makePhoto('')` để mọi trường (params mặc định, rating, cờ…) có sẵn giá trị hợp lệ
 * — code cũ đọc `Photo` không bao giờ gặp `undefined`. Chỉ ba thứ khác đi: `path` để RỖNG (bất kỳ
 * lần lỡ gọi endpoint nào cũng ném ngay), `kind='canvas'`, và `canvas` mang khổ+nền. `id` là một
 * khoá tổng hợp do người gọi cấp (`canvas:<timestamp>`), KHÔNG phải đường dẫn — nhưng vẫn là một
 * khoá hợp lệ trong `photos`/`photoIds` nên mọi selector cũ (`s.photos[s.photoId]`) đọc được.
 */
export function makeCanvas(id: string, spec: CanvasSpec): Photo {
  return {
    ...makePhoto(''),
    id,
    path: '',
    name: 'Blank Canvas',
    kind: 'canvas',
    canvas: spec,
  };
}

/**
 * Canvas = tài liệu không có file. Dùng ở MỌI cửa engine để né: `/preview` `/analyze` `/landmarks`
 * `/matte` `/thumb` `/jobs` đều đọc file từ `path`, mà canvas không có path. Một hàm một chỗ để chỗ
 * nào quên guard thì grep ra ngay, thay vì rải `photo.kind === 'canvas'` khắp nơi.
 */
export function isCanvas(photo: Photo | null | undefined): boolean {
  return !!photo && photo.kind === 'canvas';
}

/**
 * MỘT COLLAGE — một `Photo` canvas MANG THEO một `CollageDoc`.
 *
 * Dựng trên `makeCanvas` một cách CỐ Ý: mọi bất biến của canvas (path rỗng nên endpoint nào lỡ
 * gọi cũng ném ngay, params mặc định, các cờ hợp lệ) được thừa hưởng nguyên vẹn, chỉ thêm doc.
 * `dirty: true` NGAY TỪ LÚC TẠO — khác canvas thường: một collage là thứ người dùng dựng để
 * XUẤT, nó phải lọt vào lô «Đã sửa» (`exportBatchIds` đếm `dirty`) từ giây đầu tiên, kể cả khi
 * chưa kéo thanh trượt nào. Nền spec để `white` vì nền THẬT của collage nằm trong
 * `doc.background` — `CanvasSpec.background` chỉ còn là chỗ đứng cho các đường vẽ canvas cũ.
 */
export function makeCollage(id: string, doc: CollageDoc): Photo {
  return {
    ...makeCanvas(id, { w: doc.w, h: doc.h, background: { type: 'white' } }),
    name: 'Collage',
    collage: doc,
    dirty: true,
  };
}

/**
 * Collage = canvas CÓ doc. Dùng ở những cửa cần phân biệt collage với canvas thường (đường xuất:
 * canvas thường bị bỏ khỏi lô, collage có ô ảnh thì đi payload riêng). Mọi cửa engine thì KHÔNG
 * cần hỏi hàm này — `isCanvas` đã che cả hai, vì collage vẫn là `kind === 'canvas'`.
 */
export function isCollage(p: Photo | null | undefined): boolean {
  return !!p && p.kind === 'canvas' && !!p.collage;
}

/* ================================================================================================
 * 7. PREVIEW
 * ============================================================================================== */

export type PreviewState =
  | { phase: 'idle' }
  /** Phiên đầu tiên của ảnh — đo được 640 ms…1.0 s. Đây là lúc DUY NHẤT stage được phép trống. */
  | { phase: 'warming' }
  | { phase: 'rendering'; since: number }
  /**
   * `reason` (RT-05, 22/08): `'unreachable'` = engine không trả lời (ApiError status 0 — tiến
   * trình chết/ chưa dậy) → khung xem hiện câu riêng + nút «Khởi động lại engine». `'timeout'` =
   * quá 8 s. Không có = engine trả lỗi có thân (4xx/5xx) — `message` là lời của engine.
   */
  | { phase: 'error'; message: string; reason?: 'unreachable' | 'timeout' };

/**
 * Vì sao một lượt `/preview` được yêu cầu. `changed` quyết định debounce — xem §3.2.
 *
 *   drag    kéo slider, pointer đang xuống       → debounce theo nhóm bị đụng
 *   commit  nhả slider / bàn phím / gõ số / switch / undo / preset → 0 ms
 *   open    đổi ảnh                              → 0 ms, và là chuỗi HAI request (§3.4)
 *   tuning  vừa lưu Control Center               → 0 ms, nonce mới, hai request
 *   warm    làm ấm ảnh KẾ TIẾP trong filmstrip   → chỉ khi app đã idle 1200 ms
 */
export type PreviewReason =
  | { kind: 'drag'; changed: ReadonlySet<GroupId> }
  | { kind: 'commit'; changed: ReadonlySet<GroupId> }
  | { kind: 'open'; photoId: string }
  | { kind: 'tuning' }
  | { kind: 'warm'; photoId: string };

/** Mọi nhóm cùng lúc — dùng cho undo, nạp preset, Clear all: không biết gì đã đổi thì coi như tất cả. */
export const ALL_GROUPS: ReadonlySet<GroupId> = new Set<GroupId>([...PARAM_GROUPS, 'root']);

/* ================================================================================================
 * 8. EXPORT
 * ============================================================================================== */

export interface ExportJob {
  id: string;
  state: JobState;
  done: number;
  total: number;
  error: string | null;
  outputs: JobOutput[];
  currentPath: string | null;
  startedAt: number;
  /** Rơi về `poll` khi luồng SSE đứt. Đừng giấu chuyện đã tụt xuống đường dự phòng — §5.4. */
  transport: 'sse' | 'poll';
  /** Người dùng đã bấm Huỷ; worker chỉ dừng GIỮA HAI ẢNH nên ảnh đang chạy vẫn ghi xong. */
  cancelling: boolean;
}

/**
 * Định dạng file xuất (EN-APP, 22/08). `'tiff'` = TIFF 16-bit LZW + ICC sRGB — engine đọc đúng
 * chuỗi «tiff» (`render_file` quy «tiff» → đuôi `.tif`), và CHỈ engine công bố cờ `'tiff16'` ở
 * `/health.features` mới hiểu; hộp thoại Xuất giấu lựa chọn khi vắng cờ. Khai một kiểu tên riêng
 * để ba bản (types · ExportDialog · exportPrefs) không mỗi nơi liệt kê một bộ chuỗi.
 */
export type ExportFormat = 'jpg' | 'png' | 'tiff';

/**
 * Chroma subsampling JPEG — `settings.jpegChroma` của engine (EN-07, 22/08): `'444'` giữ nguyên
 * kênh màu (in ấn/giao khách), `'420'` thu 1/2 mỗi chiều (file nhẹ hơn ~25%). Vắng = engine tự
 * chọn theo quality (≥ 90 → 4:4:4). Chỉ có nghĩa với jpg.
 */
export type JpegChroma = '444' | '420';

/**
 * MỨC EXIF CỦA FILE XUẤT — `settings.exifOut` của engine (mũi X, 23/08). Cần cờ `'exifOut'` ở
 * `/health.features`; engine cũ bỏ qua trường lạ và chép EXIF nguyên văn.
 *
 * VÌ SAO CÓ KHÁI NIỆM NÀY. Ảnh xuất chở nguyên khối EXIF của ảnh gốc: đo trên ảnh demo Canon
 * EOS R5m2 là **30 920 byte**, trong đó 29 698 byte là MakerNote — blob riêng của hãng máy,
 * và bên trong nó có **số seri thân máy** đọc thẳng ra bằng exiftool, cạnh firmware, số lần
 * chụp, tình trạng pin. Cộng thêm hai trường EXIF chuẩn `BodySerialNumber` + `LensSerialNumber`.
 * Ảnh giao khách thì đi lên Facebook, vào Drive, sang Zalo — số seri là định danh duy nhất của
 * một máy vật lý, nó nối mọi tấm ảnh của studio lại với nhau, và đã ra ngoài thì không thu về.
 *
 *   `copy`   nguyên văn — HÀNH VI CŨ và mặc định của đường xuất thường (đường đã nghiệm thu,
 *            có thước «xuất ảnh trùng bit» canh; đổi mặc định là đổi mọi file mọi người xuất).
 *   `sach`   giữ ngày chụp + thông số phơi sáng + đời máy/ống + ICC + bản quyền; BỎ MakerNote,
 *            mọi số seri, GPS. Đo: EXIF 30 920 → 800 byte; thumb 320 px nhẹ đi 72%.
 *   `strip`  chỉ còn Orientation (ICC vẫn ở lại — hồ sơ màu không bao giờ nằm trong diện bỏ).
 */
export type ExifOut = 'copy' | 'sach' | 'strip';

/**
 * LÀM NÉT ĐẦU RA — `settings.lamNetXuat` / `kenh[i].lamNetXuat` của engine (HM-RT-03). Cần
 * cờ `'lamNetXuat'` ở `/health.features`; engine cũ bỏ qua trường lạ và giao ảnh mềm như cũ.
 *
 * Bù độ mềm của phép THU về khổ xuất (45 MP → 2048 là trung bình hộp 4×4): USM trên kênh sáng L,
 * σ theo PIXEL ĐẦU RA, nhân mặt nạ cạnh để da phẳng không lộ hạt. CHỈ chạy khi file thật sự nhỏ
 * hơn ảnh đã xử lý, và KHÔNG có trên khung xem (khung xem đã là ảnh thu 1600 px).
 *
 *   `tat`  mặc định — file trùng bit bản trước HM-RT-03 (quyết định 27 của Boss: bật mặc định là đổi lô cũ).
 *   `web`  σ 0,6 px — mắt/mi +10,5% năng lượng gradient, ngang thu Lanczos3; da +2,7% (12 ảnh 45 MP).
 *   `in`   σ 0,8 px — mắt/mi +17%, cho bản in (giấy ăn bớt nét); da +3,9%.
 */
export type LamNetXuat = 'tat' | 'web' | 'in';

export interface ExportSettings {
  format: ExportFormat;
  /** `cv2.IMWRITE_JPEG_QUALITY`. Chỉ có nghĩa với jpg. */
  quality: number;
  /** Xem `JpegChroma`. Optional: vắng = để engine tự chọn theo quality. */
  jpegChroma?: JpegChroma;
  /**
   * Xem `ExifOut`. Optional: vắng = `copy` = payload `POST /jobs` trùng TỪNG BYTE bản trước
   * mũi X. Chỉ gửi lên dây khi người dùng chọn khác `copy` VÀ engine có cờ.
   */
  exifOut?: ExifOut;
  suffix: string;
  /*
   * BỐN TRƯỜNG DƯỚI ĐÂY KHAI Ở ĐÂY TỪ 22/08 (UX-05/RT-08) — trước đó chỉ bản «sinh đôi» trong
   * `components/ExportDialog.tsx` có, và store phải ép kiểu tại chỗ đọc (`tuned = exportSettings
   * as {...}`) để biết khổ/«Nhanh». Nay store lưu chúng qua phiên (lib/exportPrefs.ts) nên phải
   * biết tên thật. Vẫn optional để mọi chỗ đọc giữ `?? mặc định`; nghĩa từng trường xem ở
   * bản ExportDialog (nguồn tài liệu đầy đủ hơn).
   */
  nameTemplate?: string;
  customer?: string;
  withDesign?: boolean;
  size?: 'medium' | 'large' | 'full';
  fast?: boolean;
  /**
   * PHÓNG TO BẰNG AI (04/09) — `2` | `4`; vắng = không phóng to (payload trùng bit bản cũ).
   * Chạy SAU `size`, nên khổ file cuối = khổ của `size` nhân lên. Nghĩa đầy đủ ở bản
   * ExportDialog; hợp đồng dây ở `JobSettings.upscale` (`lib/api.ts`).
   */
  upscale?: 2 | 4;
  /**
   * LÀM NÉT ĐẦU RA (HM-RT-03) — xem `LamNetXuat`. Optional: vắng = `tat` = payload trùng TỪNG
   * BYTE bản trước. Chỉ gửi lên dây khi khác `tat` VÀ engine có cờ.
   */
  lamNetXuat?: LamNetXuat;
}

/* `SECONDS_PER_PHOTO` từng nằm ở đây — 0 nơi dùng (ước tính thật sống trong ExportDialog với
 * cặp LOW/HIGH 8–34 s và 2–4 s khi bật «Xuất nhanh»). Xoá 02/08 để hai con số hết trôi khỏi
 * nhau giữa hai file. */

/* ================================================================================================
 * 9. VẶT
 * ============================================================================================== */

export type ToastTone = 'ok' | 'warn' | 'error';

export interface Toast {
  id: string;
  tone: ToastTone;
  text: string;
  /**
   * NÚT HÀNH ĐỘNG trên toast (RT-11, 22/08): «Đã xuất 12 ảnh vào Album A — [Mở thư mục]». Toast
   * không có nút thì người dùng ⌘E không biết ảnh rơi vào đâu và phải mở Finder tự tìm. `label`
   * đi qua `t()` ở chỗ vẽ như `text`; `onClick` chạy rồi toast tự đóng.
   */
  action?: { label: string; onClick: () => void };
  /**
   * DÒNG PHỤ MỜ dưới câu chính (05/09, mục 1.5 — «thông báo sau khi xuất quá to, nặng nề, quá
   * nhiều chữ»). Trước, mọi chi tiết («1 file mang tên « (2)» vì thư mục đã có file trùng tên —
   * không file nào bị đè») bị NỐI bằng « — » vào chính `text`, thành một khối ba dòng cùng một
   * cỡ chữ. Nay câu chính nói KẾT QUẢ (đã xuất mấy ảnh, vào đâu), còn thứ người dùng chỉ cần
   * biết khi đi tìm file thì xuống dòng này, `text-caption` xám. Đi qua `t()` ở chỗ vẽ như `text`.
   */
  detail?: string;
}

/**
 * CHÍN mục của Rail. `lut` chèn dưới `reshape` theo lệnh B.7 — xem `RAIL_SECTIONS` bên Rail.tsx.
 *
 * `ai` là mục thứ CHÍN, đứng SAU `design` (lệnh 01/08). Nó đứng cuối vì nó chạy cuối thật: tab AI
 * nhận ẢNH ĐÃ QUA toàn bộ chuỗi (màu → chân dung → … → thiết kế) rồi mới gửi đi sinh lại — đi từ
 * trên xuống vẫn là đi cùng chiều xử lý, đúng luật thứ tự mà Rail.tsx đặt ra từ đầu.
 */
export type SectionId =
  | 'color' | 'portrait' | 'makeup' | 'reshape' | 'lut' | 'bg' | 'crop' | 'design' | 'ai';

/* ================================================================================================
 * PHẠM VI THAM SỐ CỦA TỪNG TAB — nút Lưu preset và nút Đặt lại của mỗi tab đọc từ đây
 * ==============================================================================================
 * Cả hai nút mới trên tiêu đề panel đều phải trả lời ĐÚNG MỘT câu hỏi: "những thanh trượt nào
 * thuộc về tab đang mở". Bảng dưới là câu trả lời DUY NHẤT cho câu đó — nếu mỗi nút tự đoán lấy
 * thì có ngày lưu preset ở tab Màu mà bấm dùng lại kéo theo cả nhóm da.
 *
 * VÌ SAO KHÔNG PHẢI "MỘT TAB = MỘT NHÓM THAM SỐ". Vì có đúng một chỗ nó sai, và nó sai nặng:
 * tab LUT và tab Màu DÙNG CHUNG nhóm `color`. Tab LUT chỉ sở hữu ba trường `lut_path`,
 * `lut_amount` (và `lut` là id nhóm giao diện, không phải trường). Cho tab LUT "reset cả nhóm
 * color" là bấm Đặt lại ở tab LUT xoá sạch phơi sáng, tương phản, nhiệt độ màu người dùng vừa
 * chỉnh ở tab bên cạnh — đúng thứ mà nút "chỉ reset tab này" sinh ra để tránh.
 *
 * HAI TRƯỜNG GỐC `subject` VÀ `master_amount` KHÔNG THUỘC TAB NÀO. `subject` không phải một
 * thanh trượt của tab Chân dung: chọn nó GHI ĐÈ toàn bộ cây tham số bằng `presetFor(subject)`
 * (xem `setSubject` ở store), tức là nó động tới mọi tab. Nhét nó vào preset của tab Chân dung
 * nghĩa là bấm một preset chân dung có thể thay đổi cả tab Màu — không đoán được, nên bỏ ra.
 *
 * HAI TAB KHÔNG CÓ Ô NÀO Ở ĐÂY, và đó là sự thật chứ không phải thiếu sót:
 *   · `design` — nội dung thiết kế nằm ở `useDesignStore` (layer, ảnh, chữ), KHÔNG nằm trong
 *                cây `RetouchParams`. Preset cho nó là một việc khác hẳn và chưa được đặt hàng.
 *   · `ai`     — tab AI không có lấy một trường tham số nào; nó gửi ảnh đi và nhận ảnh về.
 * Giao diện đọc mảng rỗng ở đây và TẮT hai nút, thay vì hiện hai cái nút bấm không xảy ra gì.
 */

/** Một mảnh phạm vi: cả nhóm, hoặc vài trường trong nhóm, hoặc cả nhóm trừ vài trường. */
export interface SectionScopeEntry {
  group: ParamGroupId;
  /** CHỈ những trường này. Vắng mặt = mọi trường của nhóm. */
  only?: readonly string[];
  /** Trừ những trường này. Vắng mặt = không trừ gì. */
  except?: readonly string[];
}

export const SECTION_SCOPE: Record<SectionId, readonly SectionScopeEntry[]> = {
  color: [
    // Cả nhóm `color` TRỪ hai trường của tab LUT — xem khối ghi chú ngay trên.
    { group: 'color', except: ['lut_path', 'lut_amount', 'lut_stage'] },
    { group: 'levels' }, { group: 'curve' }, { group: 'hsl' }, { group: 'selective' },
    { group: 'grading' }, { group: 'calibration' }, { group: 'bw' }, { group: 'sharpen' }, { group: 'noise' },
    { group: 'vignette' },
  ],
  portrait: [
    // `restore` và `light` (05/09): hai nhóm của tab Chân dung từng vắng mặt ở đây, nên «Đặt lại
    // tab» và preset tab bỏ sót bảy thanh — cùng lượt nối dây với `PARAM_GROUPS`.
    { group: 'restore' },
    // `except: ['spots_off']` (SPOT-01, 18/09): đốm Boss tắt bằng tay là TOẠ ĐỘ trên mặt của
    // ĐÚNG tấm ảnh này — cùng luật §C-3 với `heal.strokes` ngay dưới. Preset tab / chép chỉnh
    // sửa mang nó sang ảnh khác là tắt một đốm vô can (hoặc xoá sạch lựa chọn của ảnh đích).
    { group: 'tone' }, { group: 'blemish', except: ['spots_off'] }, { group: 'wrinkle' },
    { group: 'skin' },
    { group: 'light' },
    // Nét cọ xoá khuyết điểm vẽ trên khung xem, nhưng cái nút bật nó nằm ở tab Chân dung.
    // `except: ['strokes']` (17/08): NÉT CỌ ĐI THEO ẢNH, KHÔNG THEO PRESET — luật §C-3. Preset
    // tab từng đóng gói nguyên mảng nét vá của ảnh A rồi dán toạ độ đó lên mặt ảnh B; chiều
    // ngược còn tệ hơn: preset lưu từ ảnh chưa vá mang strokes rỗng, áp lên ảnh đã vá là XOÁ
    // SẠCH nét người dùng vừa vẽ. Cùng lý do cho liquify/background ngay dưới.
    { group: 'heal', except: ['strokes'] },
  ],
  // `except: ['faces']`: Boss decision G2 (`docs/BAY-RETOUCH.md` §M1) — a batch apply copies
  // only the all-faces default set; per-face tweaks do NOT travel. Face index 1 in another photo
  // is ANOTHER PERSON; a wedding preset pasting the bride's lipstick onto the groom is this case.
  makeup: [{ group: 'makeup', except: ['faces'] }],
  reshape: [{ group: 'reshape' }, { group: 'liquify', except: ['strokes'] }],
  // `lut_stage` (HM-RT-31): công tắc «Áp look cuối chuỗi» nằm ở tab LUT — đi theo look, không theo tab Màu.
  lut: [{ group: 'color', only: ['lut_path', 'lut_amount', 'lut_stage'] }],
  bg: [{ group: 'background', except: ['spots'] }],
  crop: [{ group: 'crop' }],
  design: [],
  ai: [],
};

/** Tên đầy đủ `"nhóm.trường"` của mọi trường thuộc một tab, theo đúng thứ tự của bảng trên. */
export function sectionFieldPaths(section: SectionId): string[] {
  const out: string[] = [];
  for (const entry of SECTION_SCOPE[section]) {
    const group = TEMPLATE[entry.group] as unknown as Record<string, unknown>;
    const fields = entry.only ?? Object.keys(group);
    for (const f of fields) {
      if (entry.except?.includes(f)) continue;
      out.push(`${entry.group}.${f}`);
    }
  }
  return out;
}

/** Các nhóm mà một tab đụng tới — thứ `requestPreview({changed})` cần để vẽ lại đúng phần. */
export function sectionGroupIds(section: SectionId): GroupId[] {
  return SECTION_SCOPE[section].map((e) => e.group);
}

/**
 * Cắt ra phần cây tham số thuộc về một tab, thành bảng phẳng `"nhóm.trường" → giá trị`.
 *
 * Phẳng chứ không lồng, và đó là chủ ý: một preset cũ mở lại sau khi engine thêm/bớt trường thì
 * những khoá lạ bị bỏ qua từng cái một, thay vì cả nhóm bị ghi đè bằng hình dạng cũ.
 * `structuredClone` vì có lá là MẢNG (`heal.strokes`, `makeup.faces`, `background.spots`) — chép
 * tham chiếu là preset và ảnh dùng chung một mảng, sửa ảnh thì preset đổi theo.
 */
export function pickSectionValues(
  goc: RetouchParams,
  section: SectionId,
): Record<string, unknown> {
  /* Levels dạng cũ (HM-RT-11) đi ra preset / bảng chép ở dạng CHUẨN (cùng pixel): «chép bộ R» luôn là bộ `levels.r`. */
  const params = chuanHoaLevelsTrong(goc);
  const out: Record<string, unknown> = {};
  for (const path of sectionFieldPaths(section)) {
    const [g, f] = path.split('.') as [ParamGroupId, string];
    const value = (params[g] as unknown as Record<string, unknown>)[f];
    if (value === undefined) continue;
    out[path] = structuredClone(value);
  }
  return out;
}

/** Cùng phép cắt, nhưng lấy giá trị MẶC ĐỊNH — thứ nút Đặt lại ghi đè lên. */
export function defaultSectionValues(section: SectionId): Record<string, unknown> {
  return pickSectionValues(TEMPLATE, section);
}

/**
 * KHOÁ CŨ → CÁC KHOÁ MỚI NHẬN CÙNG GIÁ TRỊ. Sinh đôi của `_LEGACY_SPLIT` ở
 * `engine/retouch/params.py`, và PHẢI có bản riêng ở đây chứ không dùng chung được: bảng bên
 * engine đọc cây LỒNG (`{"reshape": {"eye_distance": 40}}`), còn preset trên đĩa của app là bảng
 * PHẲNG (`"reshape.eye_distance": 40` — xem `pickSectionValues`), nên bảng bên kia không với tới
 * file này. Khoá ở đây là đường ĐẦY ĐỦ, đúng dạng `sectionFieldPaths()` sinh ra.
 *
 * CÁI GÌ HỎNG NẾU THIẾU: `applySectionValues` có `if (!allowed.has(path)) continue;` và
 * `allowed` dựng từ `Object.keys(TEMPLATE.reshape)` — sau khi tách, `reshape.eye_distance`
 * không còn trong TEMPLATE nên khoá cũ bị bỏ IM LẶNG. Người dùng mở preset lưu trước 04/08 và
 * mất trắng chỉnh sửa Eye Distance, không toast, không lỗi, không log.
 */
/* `export` (HM-KT-21): `scripts/retouch/sinh-lo-khong-app.ts` chép bảng này vào file sinh cho
   lệnh lô không mở app (`engine/tools/sky_lo.py`) — cùng một bảng, không phải bản chép tay thứ ba. */
export const LEGACY_SPLIT: Readonly<Record<string, readonly string[]>> = {
  'reshape.eye_distance': ['reshape.eye_distance_l', 'reshape.eye_distance_r'],
};

/**
 * Bản SAO của `values` với mọi khoá cũ đã rải sang khoá mới. Không có khoá cũ nào ⇒ trả về ĐÚNG
 * đối tượng đã nhận, không tốn một lần chép.
 *
 * KHÔNG SỬA BẢNG CỦA NGƯỜI GỌI, và đó không phải chuyện phong cách: `applyTabPresetToSelected`
 * truyền cùng một `preset.values` qua vòng lặp cho TỪNG ảnh đã chọn, và `preset.values` là đối
 * tượng sống trong store. Mutate tại chỗ là preset "tự mọc khoá" sau lần áp đầu tiên.
 *
 * Kiểm TỪNG khoá mới chứ không kiểm cả cụm, y hệt `_split_legacy_keys` bên engine: một preset
 * sửa tay hoàn toàn có thể chỉ khai `eye_distance_l`, và khi đó nửa `_r` vẫn phải nhận giá trị
 * cũ thay vì rơi về 0. Điều kiện đọc trên `values` GỐC, không đọc trên `out` — nếu không, khoá
 * vừa rải ra sẽ tự chặn khoá kế tiếp trong cùng một cụm.
 *
 * Khoá cũ được GIỮ LẠI trong bản sao: `allowed` không chứa nó nên nó vô hại, và giữ thì so hai
 * file preset bằng mắt vẫn thấy được nó từng là thanh gì.
 */
function splitLegacyValues(values: Record<string, unknown>): Record<string, unknown> {
  let out = values;
  for (const [legacy, fresh] of Object.entries(LEGACY_SPLIT)) {
    if (!(legacy in values)) continue;
    for (const key of fresh) {
      if (key in values) continue;
      if (out === values) out = { ...values };
      /* Hai khoá mới trỏ CHUNG một tham chiếu ở đây — vô hại vì `applySectionValues` gọi
         `structuredClone(value)` cho từng đường, nên trong cây tham số chúng không dính nhau. */
      out[key] = values[legacy];
    }
  }
  return out;
}

/**
 * Ghi một bảng `"nhóm.trường" → giá trị` vào một cây tham số, TRẢ VỀ CÂY MỚI.
 *
 * Chỉ nhận những khoá NẰM TRONG phạm vi của tab: một file preset bị sửa tay (hoặc một preset
 * của tab khác truyền nhầm vào đây) không được phép với sang nhóm khác. Đây là lý do hàm nhận
 * `section` chứ không chỉ nhận bảng giá trị.
 *
 * ═══ KHOÁ THIẾU THÌ VỀ MẶC ĐỊNH, KHÔNG GIỮ GIÁ TRỊ CŨ ═══
 *
 * Vòng lặp chạy trên `sectionFieldPaths(section)` — DANH SÁCH ĐẦY ĐỦ của tab — chứ không chạy
 * trên các khoá có trong `values`. Đường nào `values` không nói tới thì lấy số của `TEMPLATE`.
 *
 * VÌ SAO ĐỔI (04/08, lúc thêm `color.brilliance`): bản cũ bắt đầu từ tham số của ẢNH ĐANG MỞ rồi
 * chỉ ghi đè khoá CÓ trong file. Preset lưu trước khi một trường ra đời thì không có khoá đó, nên
 * trường GIỮ NGUYÊN giá trị đang có trên ảnh. Hệ quả đo được: bấm cùng MỘT preset lên hai ảnh
 * khác nhau ra hai kết quả khác nhau, và bấm nó hai lần liên tiếp lên cùng một ảnh (có kéo tay ở
 * giữa) cũng ra hai kết quả khác nhau. Không nổ, không toast, không log — chỉ là "preset này lúc
 * ăn lúc không". Với `brilliance` thì đúng file `presets/color/soat-mau-kiem-tra.json` dính.
 *
 * VÌ SAO ĐƯỢC PHÉP LÀM VẬY: preset của tab LUÔN được lưu bằng `pickSectionValues`, mà hàm đó ghi
 * TOÀN BỘ trường của tab. Nghĩa là "preset = ảnh chụp đầy đủ trạng thái một tab" vốn đã là hợp
 * đồng; bản cũ chỉ vô tình không giữ đúng hợp đồng khi danh sách trường DÀI RA. Đã kiểm cả 5 file
 * preset trên đĩa (bg · color · crop · portrait · reshape): mỗi file đủ khoá cho mọi nhóm trong
 * phạm vi tab của nó, kể cả các lá MẢNG dễ mất (`heal.strokes`, `background.spots`) — nên thay
 * đổi này không đổi một pixel nào của chúng, trừ đúng chỗ nó phải đổi: `color.brilliance` nay về
 * 0 thay vì giữ số cũ.
 *
 * BA NGƯỜI GỌI, KHÔNG AI DÙNG HÀM NÀY NHƯ MỘT PHÉP VÁ MỘT PHẦN: `applyTabPreset`,
 * `applyTabPresetToSelected` (cả hai truyền `preset.values` đầy đủ) và `resetSection` (truyền
 * thẳng `defaultSectionValues`, tức đã là mặc định của mọi đường). Nếu về sau có người muốn ghi
 * ĐÈ MỘT PHẦN thì phải viết hàm khác, đừng nới hàm này ra — cái làm nó đáng tin là tính "áp
 * preset X luôn cho ra đúng X".
 */
export function applySectionValues(
  params: RetouchParams,
  section: SectionId,
  values: Record<string, unknown>,
): RetouchParams {
  const next = cloneParams(params);
  /* TRƯỚC vòng lặp, không phải trong nó: vòng lặp chỉ đọc những đường ĐANG CÓ trong TEMPLATE, nên
     khoá cũ (`reshape.eye_distance`) phải được rải sang khoá mới xong trước khi tới đó — nếu
     không, hai nửa `_l`/`_r` sẽ bị coi là "thiếu" và rơi về mặc định, tức preset cũ mất trắng. */
  const given = splitLegacyValues(values);
  for (const path of sectionFieldPaths(section)) {
    const [g, f] = path.split('.') as [ParamGroupId, string];
    /* `TEMPLATE` là hằng dùng chung cả app: `structuredClone` ở đây không phải cẩn thận thừa —
       lá mảng (`heal.strokes`, `crop.rect`, `background.spots`) mà chép tham chiếu thì ảnh và
       TEMPLATE dùng chung một mảng, vẽ một nét cọ là mặc định gốc của app đổi theo. */
    const source = (path in given ? given[path] : (TEMPLATE[g] as unknown as Record<string, unknown>)[f]);
    (next[g] as unknown as Record<string, unknown>)[f] = structuredClone(source);
  }
  return next;
}

/**
 * Tab này đã ở đúng mặc định gốc chưa.
 *
 * Có để nút Đặt lại tự TẮT khi không còn gì để đặt lại — và đó cũng là chứng đối chiếu sống của
 * cả cơ chế: bấm reset ở một tab chưa ai đụng phải không đổi một con số nào.
 */
export function isSectionAtDefaults(params: RetouchParams, section: SectionId): boolean {
  const cur = pickSectionValues(params, section);
  const def = defaultSectionValues(section);
  for (const path of Object.keys(def)) {
    if (JSON.stringify(cur[path]) !== JSON.stringify(def[path])) return false;
  }
  return true;
}

/** `'ab'` (03/08) — HAI khung cạnh nhau, trái = gốc, phải = đã chỉnh; ba chế độ đầu vẫn là MỘT
 *  con số clip-path trên một khung duy nhất (xem đầu `components/Viewer.tsx`). */
export type ViewMode = 'orig' | 'split' | 'after' | 'ab';

/**
 * BỘ LỌC + SẮP XẾP CỦA DẢI PHIM (lệnh 03/08) — chỉ đổi thứ ĐANG BÀY trên dải, không đổi dữ liệu.
 *
 * `'rated'` nghĩa là rating ≥ 1 (đã chấm ít nhất một sao), không phải "đúng n sao" — người dùng
 * lọc để tách đống đã-duyệt khỏi đống chưa-duyệt, không phải để tìm một con số chính xác.
 * `'edited'` đọc `photo.dirty`: cùng định nghĩa với lô export («ảnh xuất ra sẽ KHÁC ảnh gốc»),
 * để chữ "đã chỉnh" ở hai nơi không bao giờ đếm ra hai con số khác nhau.
 *
 * BA GIÁ TRỊ CULL (UX-11, 22/08) — `'unset'` chưa xét · `'pick'` giữ · `'reject'` loại. `'pick'`
 * là chính `'flagged'` cũ đổi tên theo trường `Photo.cull`; đổi tên chứ không thêm giá trị thứ
 * bảy để không có hai chữ cùng nghĩa trong một union.
 *
 * BẤT BIẾN GIỮ NGUYÊN TỪ 03/08 và nay là hàng rào của cả tính năng cull: bộ lọc này CHỈ đổi thứ
 * dải phim/lưới BÀY RA. Nó không đụng `photoIds`, không đụng `selectedIds`, và **không đụng lô
 * xuất** — `exportBatchIds` (App.tsx) đọc `selectedIds`/`photoId`, `editedIds` đọc `photoIds`
 * thô. Lọc «Loại» giữa một lô xuất 300 ảnh đang chạy không rút một tấm nào ra khỏi lô đó.
 */
export type StripFilter = 'all' | 'unset' | 'pick' | 'reject' | 'rated' | 'edited' | 'goiY';

/**
 * Thứ tự các chip lọc trên dải phim (UX-11) — CÙNG thứ tự với mắt đọc từ trái sang, và cùng
 * thứ tự dùng lại trong lưới. Một mảng ở đây thay cho hai danh sách chép tay (dải phim + lưới):
 * hai bản sao là hai dịp cho hai thứ tự khác nhau trong cùng một app.
 *
 * `'rated'` ĐỨNG CUỐI chứ không bị bỏ: nó là bộ lọc sao có từ 03/08 và cull không thay thế sao
 * (sao là «tấm này đẹp cỡ nào», cờ là «tấm này có đi tiếp không») — bỏ nó đi là lặng lẽ gỡ một
 * tính năng đang chạy để lấy chỗ cho tính năng mới.
 */
/* `'goiY'` (HM-AI-04 — «chỉ ảnh có gợi ý xem lại») CỐ Ý KHÔNG nằm trong mảng này: nó chỉ hiện ở mục
   GỢI Ý XEM LẠI của popover khi đã có ảnh được chấm — chưa ai bấm chấm thì popover y như cũ (6 lựa chọn). */
export const STRIP_FILTERS: readonly StripFilter[] = [
  'all',
  'unset',
  'pick',
  'reject',
  'edited',
  'rated',
];
/**
 * `'added'` = đúng thứ tự nạp hiện tại của `photoIds` — mặc định, và là thứ tự "không làm gì cả":
 * chọn nó với chiều xuôi thì dải phim y hệt trước khi tính năng này tồn tại.
 */
export type StripSort = 'added' | 'name' | 'rating';
/* Nới cho workspace thứ ba (16/08) — đây là THAY ĐỔI DUY NHẤT của store host cho Download; state
   của Download nằm trọn trong `src/download/store/useStore.ts`. Nới tiếp cho workspace
   thứ tư (28/08): MiniMax — state của nó cũng nằm trọn trong `src/minimax/store/useStore.ts`. */
export type Workspace = 'cut' | 'retouch' | 'download' | 'minimax';
export type ThemePref = 'light' | 'dark' | 'system';
export type HealthState = 'checking' | 'ok' | 'degraded' | 'unreachable';

/** Một ảnh bị MỘT bước lô đụng tới: trước/sau của riêng nó. Xem `HistoryEntry.batch`. */
export interface HistoryItem {
  photoId: string;
  before: RetouchParams;
  after: RetouchParams;
}

/**
 * Một ảnh bị MỘT bước gắn cờ đụng tới: cờ trước/sau của riêng nó. Xem `HistoryEntry.cull`.
 *
 * Cùng KHUÔN với `HistoryItem` một cách cố ý (photoId + before + after), chỉ khác kiểu tải:
 * `RetouchParams` là cây 352 lá, còn đây là một chuỗi ba giá trị — nên một bước gắn cờ cho 300
 * ảnh nặng ~300 × 3 con trỏ chuỗi, không phải 300 × 5,6 KB. Đó là lý do cờ đi đường riêng chứ
 * không nhét vào `params` để «dùng lại đường lô có sẵn».
 */
export interface HistoryCullItem {
  photoId: string;
  before: CullFlag;
  after: CullFlag;
}

/**
 * Một bước trong ngăn xếp undo. CHỈ `phase: 'commit'` mới sinh ra một mục ở đây.
 *
 * MÔ HÌNH TRƯỚC/SAU (22/08, sửa RT-06): mỗi bước mang CẢ `before` lẫn `params` (= sau). Bản cũ chỉ
 * lưu ảnh chụp «sau» và Hoàn tác = «áp ảnh chụp của bước liền trước» — đúng khi mọi bước cùng một
 * ảnh, nhưng SAI ngay khi hai ảnh xen kẽ (undo bước của ảnh B lại áp ảnh chụp của ảnh A, B giữ
 * nguyên) và không có chỗ nào cho một thao tác lô. Nay Hoàn tác áp `before` của CHÍNH bước bị lùi,
 * Làm lại áp `params` của bước được tiến — đúng với mọi thứ tự xen kẽ.
 *
 * `batch`: một thao tác lô (áp preset cho N ảnh đã chọn) là MỘT bước, chứa trước/sau của từng ảnh
 * bị đổi. Bản cũ đẩy N bước rời — 40 ảnh là đủ đẩy bay sạch lịch sử 80 bước của ảnh đang chỉnh tay,
 * và ⌘Z chỉ gỡ một ảnh rồi nhảy khung xem sang ảnh đó. `photoId`/`params`/`before` của mục lô là
 * của ảnh CHỦ (ảnh đang mở lúc bấm nếu nó thuộc lô, không thì ảnh đầu lô) để bảng lịch sử và phím
 * ⌘Z vẫn có một ảnh để trỏ.
 */
export interface HistoryEntry {
  photoId: string;
  /** Trạng thái SAU bước. Giữ tên `params` vì bảng lịch sử và phiên cũ đọc tên này. */
  params: RetouchParams;
  /** Trạng thái TRƯỚC bước — Hoàn tác áp cái này. Mốc «Open photo» có before = params. */
  before: RetouchParams;
  label: string;
  /** Có mặt ⇔ bước lô: mọi ảnh bị đổi (kể cả ảnh chủ). Undo/redo áp ngược CẢ lô, một lượt ghi. */
  batch?: readonly HistoryItem[];
  /**
   * BƯỚC GẮN CỜ GIỮ/LOẠI (UX-11, 22/08) — có mặt ⇔ bước này đổi cờ cull của một hoặc nhiều ảnh.
   *
   * Vì sao KHÔNG dùng lại `batch`: `batch` mang `RetouchParams`, và `historyWalk` (lib/historyModel)
   * đã hiểu nó là «ghi params». Nhồi cờ vào đó thì hoặc phải nhân bản trọn cây params cho mỗi
   * ảnh chỉ để cõng một chuỗi ba giá trị (300 ảnh = 1,6 MB mỗi cú bấm X), hoặc phải sửa
   * `historyModel.ts` — file dùng chung, đang có mũi khác giữ. Một trường RIÊNG thì `historyWalk`
   * cũ chạy y nguyên (nó bỏ qua khoá nó không biết) và `applyHistory` cộng thêm đúng một vòng
   * lặp cho cờ (`cullWalk` trong `store/useStore.ts`).
   *
   * MỘT BƯỚC CHO CẢ LÔ là bài học RT-06 áp lại: gắn cờ Loại cho 40 ảnh đang chọn mà đẩy 40 bước
   * thì ⌘Z gỡ một ảnh rồi nhảy khung xem, và 40 bước ấy đẩy bay lịch sử tham số của tấm đang
   * chỉnh tay.
   *
   * Bước gắn cờ THUẦN (không kèm đổi tham số) vẫn phải khai `params`/`before` vì hai trường ấy
   * bắt buộc: cả hai đặt bằng params HIỆN TẠI của ảnh chủ, nên lượt ghi params mà `historyWalk`
   * sinh ra là một phép ghi ĐÚNG BẰNG CÁI ĐANG CÓ — không đổi gì, không làm `dirty` nhảy.
   */
  cull?: readonly HistoryCullItem[];
  /**
   * BƯỚC THIẾT KẾ (HM-KT-15) — có mặt ⇔ bước này đổi doc Thiết kế của một hoặc nhiều ảnh.
   * Mỗi phần tử là ảnh chụp doc TRƯỚC/SAU của một ảnh — THAM CHIẾU tới doc bất biến đang sống
   * trong `useDesignStore`, không sao một byte nào (layer ảnh, nét cọ dùng chung với doc hiện tại).
   * Cùng khuôn `cull`: `params`/`before` của bước là params HIỆN TẠI của ảnh chủ (chỗ đứng cho hợp
   * đồng kiểu), và `applyHistory` trung hoà nhánh params của bước này — xem `lib/designLichSu.ts`.
   */
  design?: readonly HistoryDesignItem[];
}

/**
 * Một ảnh bị MỘT bước Thiết kế đụng tới — doc trước/sau của riêng nó (HM-KT-15). `null` = ảnh
 * chưa có doc (bước «thêm layer đầu tiên» lùi về null là xoá hẳn mục doc, đúng như trước khi làm).
 */
export interface HistoryDesignItem {
  photoId: string;
  before: DesignDoc | null;
  after: DesignDoc | null;
}

/** Mục thứ 81 đẩy mục cũ nhất ra. */
export const HISTORY_LIMIT = 80;
