/**
 * COLOR ADJUSTMENTS — bốn nhóm cũ, cộng bốn công cụ mà một app sửa ảnh chuyên nghiệp không thể
 * thiếu: Levels, Curves, HSL và Selective Color.
 *
 * ==========================================================================================
 * 67 THAM SỐ MỚI, 18 Ô ĐIỀU KHIỂN — VÀ ĐÓ LÀ CẢ VẤN ĐỀ
 * ==========================================================================================
 * HSL là 8 dải × 3 trường = 24 số. Selective Color là 9 dải × 4 mực = 36 số. Xếp thẳng ra thì
 * riêng hai nhóm này đã là 60 thanh trượt trong một cột rộng 360px — khoảng bốn mét cuộn, và
 * không ai tìm nổi thanh mình cần.
 *
 * Nên DẢI LÀ MỘT BỘ CHỌN, không phải một tiêu đề. Chọn "Orange" rồi kéo ba thanh Hue /
 * Saturation / Luminance; đổi dải là đổi CÁI ĐANG NHÌN, không đụng gì tới giá trị của bảy dải
 * kia — chúng vẫn nằm nguyên trong preset và vẫn được gửi mỗi lượt `/preview`. Lightroom làm
 * đúng thế, Evoto làm đúng thế, và đây là lý do: 24 thanh mà chỉ 3 thanh có nghĩa tại một thời
 * điểm thì 21 thanh còn lại là nhiễu thị giác.
 *
 * Dải mặc định là ORANGE chứ không phải Red. Orange là dải TÔNG DA. "Giảm bão hoà da" là thao
 * tác HSL phổ biến nhất trong ảnh chân dung, nên nó phải tốn ít thao tác nhất: vừa mở nhóm HSL
 * ra là thanh Saturation của Orange đã nằm sẵn đó, không thêm cú bấm nào nữa.
 *
 * ==========================================================================================
 * SÁU NHÓM MỞ SẴN, TÁM NHÓM GẬP — DANH SÁCH LÀ MỘT LỆNH, KHÔNG PHẢI MỘT SỞ THÍCH
 * ==========================================================================================
 * Lệnh 01/08: đúng SÁU nhóm mở sẵn khi mở tab Màu, mọi nhóm còn lại gập.
 *
 *   MỞ    White Balance · Tone · Curves · Selective Color · Color Grading · Grain
 *   GẬP   Presence · Levels · HSL · Parametric Curve · Calibration · Sharpening ·
 *         Noise Reduction · Vignette
 *
 * Sáu cái mở là sáu quyết định một tấm ảnh studio nào cũng phải đi qua; tám cái gập là đồ nghề
 * lấy ra khi có việc. Trước lệnh này thì Presence và HSL mở sẵn còn Curves / Selective / Grain
 * gập — tức là 3/6 lệch, và ai cũng phải bấm ít nhất ba lần mỗi lần mở tab.
 *
 * Cờ nằm ở HAI CHỖ KHÁC NHAU, và đó là lý do bộ cũ lệch mà không ai thấy:
 *   · nhóm khai bằng bảng (`GroupDef`) → `defaultOpen` là MỘT TRƯỜNG trong bảng, và `Group.tsx`
 *     đọc `def.defaultOpen ?? true`
 *   · nhóm tự vẽ (`Section` ở cuối file) → `defaultOpen` là một PROP JSX, mặc định cũng `true`
 * Cả hai đều mặc định MỞ khi thiếu cờ, nên một nhóm quên khai là một nhóm mở. Từ đây MỌI nhóm
 * trong file khai cờ tường minh — kể cả nhóm muốn mở — để danh sách trên đọc thẳng ra được từ
 * code chứ không phải suy ra từ chỗ thiếu.
 *
 * ==========================================================================================
 * VÌ SAO CÓ `Section` RIÊNG BÊN CẠNH `Group` CỦA Group.tsx
 * ==========================================================================================
 * `Group` dựng thân nhóm từ một BẢNG `RowDef`, và từ vựng hàng của nó — slider / pair / switch
 * / choice / file — không có ô nào chứa JSX tuỳ ý. Ba thứ ở dưới không phải hàng: lưới tone
 * curve, và hai dải chip 8/9 nút (một `SegmentedControl` 9 đoạn trong 320px là 35px mỗi đoạn,
 * chữ "Magenta" không nằm vừa, nên `choice` không dùng được ở đây).
 *
 * `Section` vì thế là bản sao CÓ CHỦ Ý của phần đầu nhóm trong `Group`: cùng `Button` gập, cùng
 * bộ ba Eye / RotateCcw / Brush, cùng khoảng cách. Khi `Group.tsx` có `kind: 'custom'` thì xoá
 * `Section` và `ValueSlider` ở đây, trả cả bốn nhóm về `GroupList`.
 *
 * `Section` giữ trạng thái gập CỤC BỘ chứ không đọc `ctx.openGroups`. Lý do lịch sử, đo được:
 * store từng làm `toggleGroupOpen` bằng `!s.openGroups[id]`, mà `openGroups` khởi tạo rỗng —
 * nên với một nhóm mở-sẵn, cú bấm đầu tiên cho `undefined → true`, và vì `ctx.openGroups[id]`
 * được ưu tiên hơn state cục bộ, nhóm KHÔNG đóng lại. Phải bấm hai lần.
 *
 * `useStore.ts:1020` đã vá (`open ?? !(s.openGroups[groupId] ?? true)`), nên bốn nhóm mở-sẵn do
 * `GroupList` dựng — Tone, Grain… — đóng được ngay cú bấm đầu. `Section` vẫn giữ state cục bộ:
 * không nối vào store thì không có gì để lệch, và nó vẫn gọi `ctx.onToggleOpen` nên store vẫn
 * ghi nhận đủ. Nhược điểm phải nói ra: trạng thái gập của bảy nhóm tự vẽ KHÔNG sống qua một
 * lần unmount panel, còn của nhóm `GroupList` thì có.
 *
 * ==========================================================================================
 * ID NHÓM Ở ĐÂY LÀ ID NHÓM THẬT CỦA CÂY THAM SỐ
 * ==========================================================================================
 * Bốn nhóm cũ dùng id `color.wb`, `color.tone`… — những chuỗi đó KHÔNG có trong `PARAM_GROUPS`,
 * nên `withBypass()` không tìm thấy và nút con-mắt của chúng không đổi được gì trên đường ra
 * dây. Bốn nhóm mới dùng thẳng `levels` / `curve` / `hsl` / `selective`, đúng khoá của
 * `RetouchParams`. Nhờ vậy nút Ẩn CHẠY THẬT, và `onResetGroup(id)` → `store.resetGroup(id)` →
 * `structuredClone(TEMPLATE[id])` trả cả nhóm về mặc định trong MỘT bước undo thay vì 24.
 *
 * ⚠ `color.texture` / `color.clarity` KHÔNG phải `skin.texture` / `skin.clarity`. Trùng nhãn,
 * khác trường, khác section, và cặp bên Portrait thì CHẠY. Chỉ `path` phân biệt được.
 *
 * ==========================================================================================
 * MÀU LÀ DỮ LIỆU Ở PANEL NÀY, KHÔNG PHẢI TRANG TRÍ
 * ==========================================================================================
 * Ba thứ trong file này dùng màu thật chứ không dùng token giao diện — dải màu trên thanh
 * trượt, ô màu của bộ chọn dải, và (bên `Histogram.tsx`) ba kênh R/G/B. Ngoại lệ này giống hệt
 * ngoại lệ đã ghi ở đầu `Histogram.tsx`: khi thanh Hue của dải Orange chạy từ đỏ qua cam sang
 * vàng thì màu ĐANG NÓI kéo sang phải sẽ ra cái gì. Đó là số liệu, không phải thẩm mỹ, nên nó
 * không đi qua bảng token và không được lấy ra dùng cho bất cứ thứ gì khác.
 *
 * VÀ CHỈ NHỮNG THANH CÓ TRỤC MÀU MỚI ĐƯỢC TÔ. Temp / Tint · ba thanh HSL · bốn mực Selective.
 * Exposure, Contrast, Clarity, Dehaze… giữ nguyên vệt tô đơn sắc. Ghi chú của chính prop
 * `ramp` bên `Slider.tsx` nói rõ vì sao: tô hết hai mươi lăm thanh là xoá sạch tín hiệu — lúc
 * đó màu không còn phân biệt được thanh nào có trục màu với thanh nào không.
 *
 * ==========================================================================================
 * MỌI CON SỐ CỦA DẢI MÀU ĐỀU LẤY TỪ ENGINE, KHÔNG CÓ CÁI NÀO TỰ CHỌN CHO ĐẸP
 * ==========================================================================================
 *   tâm tám dải HSL      `tonecurve.HSL_CENTERS` = 0 · 30 · 60 · 120 · 180 · 240 · 285 · 315
 *   biên độ thanh Hue    `tonecurve._HUE_MAX_DEG` = 30° ⇒ dải màu của thanh Hue trải đúng
 *                        [tâm − 30°, tâm + 30°], tức là kéo hết cỡ đúng bằng đầu mút dải màu
 *   biên độ Luminance    `tonecurve._LUM_STOPS` = 1 khẩu ⇒ đầu trái là V/2, đầu phải là V×2
 *                        (và V×2 CHẠM TRẦN — engine `np.clip` ở 1.0, nên đầu phải của dải màu
 *                        cũng bão hoà đúng như vậy)
 *   thanh Saturation     engine tính `S × (1 + v)` ⇒ −100 là S = 0 chằn chặn, nên đầu trái là
 *                        xám thật, không phải "xám nhạt cho dễ nhìn"
 *   bốn mực Selective    `tonecurve._INK_CHANNEL`: cyan bù đỏ, magenta bù lục, vàng bù lam ⇒
 *                        ba dải màu đỏ→lam, lục→magenta, lam→vàng. Điểm giữa của mỗi cặp bù
 *                        nhau TỰ RA XÁM khi nội suy trong sRGB, nên vị trí "chưa đụng" của một
 *                        thanh bipolar rơi đúng vào chỗ trung tính mà không cần chốt thêm.
 */
import React from 'react';
import { Button, Divider, LOP_DOAN_CHON, LOP_DOAN_NGHI, SegmentedControl, Slider } from '../ui';
import type { SliderKind } from '../ui';
import { cn } from '../ui/cn';
import { useT } from '../../lib/i18n';
import { engineFeatures } from '../../lib/api';
import { BW_CHANNELS, defaultParams, DEFRINGE_FEATURE, HOAN_THIEN_MUON_FEATURE, LOCAL_ADJ_FEATURE, NR_WAVELET_FEATURE, SHARPEN_RLD_FEATURE, TONE_LOCAL_FEATURE } from '../../lib/types';
import { nhomChiTietLamNet } from './LamNetRld';
import { TONG_CUC_BO_GROUP } from './TongCucBo';
import { taoNhomChinhCucBo } from './ChinhCucBo';
import { defaultsOf, GroupList, numberAt, Section } from './Group';
import type { GetParam, GroupDef, PanelContext, PanelProps, ParamPhase, ParamValue, RowDef, SetParam } from './Group';
import { ColorWheel } from '../ColorWheel';
import { OngHutWbBar, OngHutWbButton } from './OngHutWb';
import { TatBar, TatButton } from './TatNut';
import { KhopTongHang } from './KhopTongHang';
import { SoftProofHang } from './SoftProofHang';
import { LevelsLoiNhan, LevelsOngHutCum, LevelsTuDongHang } from './LevelsNut';
import {
  chuanHoaLevels, duongLevels, KENH_LEVELS, kenhDaChinh, LEVELS_TRUONG,
  type KenhLevels, type LevelsTruong,
} from '../../lib/levelsXepChong';
import { RulerStrip } from '../RulerStrip';
import { cauGiaiLech, O_LECH } from './oLech';
/* NGOẠI LỆ CÓ CHỦ Ý với luật "panel không import store, chỉ nhận get/set": nút AUTO COLOR gọi
   một HÀNH ĐỘNG bất đồng bộ (đo ảnh qua /analyze rồi commit Temp / Tint / Exposure) chứ không
   đọc/ghi một tham số nào — nó không nhét vừa hợp đồng `GetParam`/`SetParam`, mà mở rộng
   `PanelContext` là sửa `Group.tsx`, file không thuộc quyền của panel này. */
import { useStore } from '../../store/useStore';
import { useToolStore } from '../../store/useToolStore';
import { xTrenCong } from '../../store/tat';
import { Histogram } from './Histogram';
import { CURVE_CHANNELS, CURVE_IDENTITY, CURVE_MODES, CurveEditor, isIdentityCurve, useImageHistogram } from './CurveEditor';
import type { CurveChannel } from './CurveEditor';
import type { BwChannel, CurveMode, HSLParams, LevelsKenh, LevelsParams, SelectiveColorParams } from '../../lib/types';

/** EV, không phải 0…100. Bước 0.05 vì 1/20 EV là bậc nhỏ nhất còn nhìn ra trên da. */
function ev(value: number): string {
  return `${value > 0 ? '+' : ''}${value.toFixed(2)} EV`;
}

/** Levels đọc trên thang 0…255 — cùng con số người dùng gõ trong Photoshop. */
const lvl = (value: number) => String(Math.round(value));
const gam = (value: number) => value.toFixed(2);

/* ══════════════════════════════════════════════════════════════════════════════════════════
   DẢI MÀU — xem khối "MÀU LÀ DỮ LIỆU" ở đầu file
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * HSV → chuỗi `hsl()` của CSS.
 *
 * Viết bằng HSV chứ không viết thẳng HSL, vì ENGINE làm việc trong HSV: `tonecurve.hsl()` gọi
 * `cv2.COLOR_BGR2HSV` rồi nhân thẳng vào kênh V. Nên "sáng gấp đôi" ở đây phải là `v × 2`,
 * đúng phép mà engine thực hiện, chứ không phải "L cộng thêm 25%" — hai thứ đó khác nhau, và
 * khác nhiều nhất đúng ở vùng bão hoà cao. CSS chỉ có `hsl()`, nên phép đổi nằm ở đây.
 *
 * Công thức chuẩn: L = v(1 − s/2), S_hsl = (v − L) / min(L, 1 − L). Mẫu số bằng 0 ở đen tuyệt
 * đối và trắng tuyệt đối — lúc đó sắc độ vô nghĩa và S trả 0, không phải NaN.
 */
/* KHÔNG cùng bài toán với `Hsv`/`hsvToHex` của `lib/color.ts`, đừng gộp (soát 26/08): hàm này
   nhận s/v theo thang 0..1 và trả một chuỗi CSS `hsl(...)`; bên kia là thang 0..100 số nguyên
   kiểu ô H/S/B của Photoshop và trả hex. */
function hsv(hue: number, s: number, v: number): string {
  const l = v * (1 - s / 2);
  const edge = Math.min(l, 1 - l);
  const sl = edge <= 0 ? 0 : (v - l) / edge;
  const h = ((hue % 360) + 360) % 360;
  return `hsl(${Math.round(h)}, ${Math.round(sl * 100)}%, ${Math.round(l * 100)}%)`;
}

/**
 * Độ rực và độ sáng nền của MỌI ô màu và MỌI dải màu trong file.
 *
 * S = 0.85 / V = 0.80 là một lựa chọn GIAO DIỆN, không phải một hằng số thuật toán — nói thẳng
 * ra vì luật của repo bắt phải nói. Ở S = 1 / V = 1 (sắc thuần) thì dải Blue ra `#0000ff`, gần
 * như đen trên nền tối #1b1b23, còn dải Yellow ra `#ffff00` chói đến mức nuốt mất cái chấm
 * bên cạnh. Lùi về 0.85 / 0.80 thì cả tám dải nằm trong một khoảng độ sáng đọc được ở CẢ HAI
 * theme. Đổi tông da hay đổi ánh sáng của tấm ảnh KHÔNG ảnh hưởng gì tới hai số này: chúng tô
 * cái điều khiển, không tô pixel nào.
 */
const SWATCH_S = 0.85;
const SWATCH_V = 0.8;

/** Biên độ thanh Hue khi kéo hết cỡ, tính bằng độ — `tonecurve._HUE_MAX_DEG`. */
const HUE_TRAVEL_DEG = 30;

/** Màu đại diện của một dải sắc độ. */
const bandSwatch = (hue: number) => hsv(hue, SWATCH_S, SWATCH_V);

/** Hue: đúng vùng lân cận mà thanh với tới — [tâm − 30°, tâm, tâm + 30°]. */
const hueRamp = (hue: number): readonly string[] => [
  hsv(hue - HUE_TRAVEL_DEG, SWATCH_S, SWATCH_V),
  hsv(hue, SWATCH_S, SWATCH_V),
  hsv(hue + HUE_TRAVEL_DEG, SWATCH_S, SWATCH_V),
];

/**
 * Saturation: xám thật (S = 0, đúng chỗ thanh kéo hết về trái) → sắc rực nhất (S = 1).
 *
 * Đây là dải màu DUY NHẤT viết thẳng bằng HSL thay vì đi qua `hsv()`, và đó là một đánh đổi có
 * ý thức. Đi qua `hsv()` với V cố định thì đầu trái ra `hsl(h, 0%, 80%)` còn đầu phải ra
 * `hsl(h, 100%, 40%)` — độ sáng CHẠY 80% → 40% dọc theo track. Về mặt engine thì đúng (giảm S
 * trong HSV ở V cố định quả thật làm màu sáng lên), nhưng trên một track dày 4px nó đọc ra
 * thành "thanh này làm sáng/tối", tức là đọc ra thành thanh Luminance ngay bên dưới.
 *
 * Giữ L = 46% (đúng độ sáng của ô màu) cho cả hai đầu thì chỉ còn ĐỘ RỰC thay đổi, và đó đúng
 * là trục mà thanh này đi. Dải màu là sơ đồ của TRỤC, không phải bản mô phỏng từng pixel — mà
 * mô phỏng cũng không đúng được, vì engine nhân vào S của chính pixel chứ không của một màu
 * mẫu nào. Lightroom và Capture One vẽ thanh này y hệt vậy: xám trung tính → sắc của dải.
 */
const SAT_RAMP_L = 46;
const satRamp = (hue: number): readonly string[] => {
  const h = Math.round(((hue % 360) + 360) % 360);
  return [`hsl(${h}, 0%, ${SAT_RAMP_L}%)`, `hsl(${h}, 100%, ${SAT_RAMP_L}%)`];
};

/** Luminance: V/2 → V → V×2, và V×2 chạm trần 1.0 y như `np.clip` bên engine. */
const lumRamp = (hue: number): readonly string[] => [
  hsv(hue, SWATCH_S, SWATCH_V / 2),
  hsv(hue, SWATCH_S, SWATCH_V),
  hsv(hue, SWATCH_S, Math.min(1, SWATCH_V * 2)),
];

/**
 * Xám trung tính của điểm GIỮA thanh White Balance — "chưa dịch gì".
 *
 * V = 0.62 chứ không phải một token: token `sunken` là NỀN của thanh chưa tô, nên lấy nó làm
 * điểm giữa sẽ đọc ra thành một lỗ hổng giữa dải màu. 0.62 nằm giữa độ sáng hai đầu mút nên
 * dải chuyển liền mạch, và nó tương phản được với cả nền sáng lẫn nền tối.
 */
const WB_NEUTRAL = hsv(0, 0, 0.62);

/** Hai đầu mút của White Balance và của bốn mực Selective dùng chung một cặp S/V. */
const AXIS_S = 0.62;
const AXIS_V = 0.8;
const axis = (hue: number) => hsv(hue, AXIS_S, AXIS_V);

/**
 * Temp: lam lạnh → trung tính → hổ phách ấm. 215° và 40° là hai đầu của trục nhiệt độ màu như
 * mắt thấy nó (ánh sáng 2000K ngả cam, 20000K ngả lam), không phải hai sắc thuần.
 */
const TEMP_RAMP: readonly string[] = [axis(215), WB_NEUTRAL, axis(40)];

/** Tint: lục → trung tính → magenta, đúng trục bù mà engine dịch. */
const TINT_RAMP: readonly string[] = [axis(130), WB_NEUTRAL, axis(320)];

/**
 * Ba ô màu trung tính của Selective Color, và đầu mút của thanh mực Black — những chỗ DUY NHẤT
 * trong file phải đổi theo theme.
 *
 * Sáu dải có sắc độ thì tự tương phản với rãnh ở cả hai theme. Ba dải trung tính thì KHÔNG, và
 * lý do là số học: rãnh `sunken` sáng 95% ở theme sáng và 15% ở theme tối, nên một ô trắng 96%
 * biến mất ở theme sáng còn một ô đen 14% biến mất ở theme tối. Bản đầu của file này mắc đúng
 * lỗi đó — đo trên bản dựng thật: ô Blacks #242424 nằm trên rãnh #26262f, lệch 1 đơn vị L*.
 *
 * `light-dark()` đọc `color-scheme`, mà `App.tsx` đã ghi `documentElement.style.colorScheme`
 * mỗi lần đổi theme (nó là thứ giữ cho thanh cuộn và ô nhập của trình duyệt vẽ đúng nền), nên
 * ở đây không cần thêm dây nào. Suy giảm nếu trình duyệt không hiểu: `background` thành không
 * hợp lệ ⇒ trong suốt, và viền hairline vẫn vẽ ra một vòng tròn — mất màu chứ không mất ô.
 *
 * Hai mức 82% và 2% chọn để MỖI theme có cùng một bậc cách rãnh, đo bằng L* chứ không bằng số
 * phần trăm: theme tối cho ô Blacks L*1.4 trên rãnh L*15.5 (cách 14), theme sáng cho ô Whites
 * L*84 trên rãnh L*96 (cách 12). Bản đầu cách có 2 đơn vị và đó là lý do phải sửa.
 *
 * Ba mức luôn xếp đúng thứ tự sáng → xám → tối so với NHAU ở cả hai theme, nên kể cả khi một ô
 * hơi chìm thì bộ ba vẫn đọc ra ngay đâu là Whites và đâu là Blacks.
 */
const NEUTRAL_SWATCH = {
  white: 'light-dark(hsl(0, 0%, 82%), hsl(0, 0%, 100%))',
  grey: 'hsl(0, 0%, 62%)',
  black: 'light-dark(hsl(0, 0%, 10%), hsl(0, 0%, 2%))',
} as const;

/**
 * Bốn mực Selective Color.
 *
 * Ba mực màu có hai đầu là hai màu BÙ NHAU, nên trong sRGB điểm giữa của gradient tự ra xám —
 * kiểm được bằng số học: (204,77,77) và (77,204,204) trung bình ra đúng (140,140,140). Nhờ vậy
 * vị trí nghỉ của một thanh bipolar rơi đúng vào chỗ trung tính mà không cần chốt thêm stop nào.
 *
 * Mực Black là trục trắng→đen nên nó dính đúng bài toán của `NEUTRAL_SWATCH` và giải bằng đúng
 * cách đó: track dày 4px nằm trên `--color-surface` (#ffffff / #1b1b23), nên trắng tinh biến
 * mất ở theme sáng còn đen tuyệt đối gần như biến mất ở theme tối. Mỗi theme lùi đầu mút của
 * mình lại một bậc, và đầu kia thì đẩy hết cỡ.
 */
const INK_RAMPS: Record<'cyan' | 'magenta' | 'yellow' | 'black', readonly string[]> = {
  cyan: [axis(0), axis(180)],
  magenta: [axis(120), axis(300)],
  yellow: [axis(240), axis(60)],
  black: ['light-dark(hsl(0, 0%, 88%), hsl(0, 0%, 96%))', 'light-dark(hsl(0, 0%, 10%), hsl(0, 0%, 2%))'],
};

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BA MÀU KÊNH R · G · B — ô màu cạnh chữ trong bộ chọn kênh
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Ba chuỗi này là BẢN SAO THỨ BA trong repo, và nói thẳng ra vì nó là một khoản nợ chứ không
 * phải một lựa chọn: `Histogram.tsx:78` (`CHANNEL_COLORS`) và `CurveEditor.tsx:88`
 * (`CHANNEL_INK`) đã giữ đúng ba giá trị này, và cả hai đều khai `const` KHÔNG export. Chép
 * sang đây là cách duy nhất để ô màu của Levels trùng khít với chấm R/G/B dưới biểu đồ — hai
 * thứ nằm cách nhau chưa tới 400px trên cùng một cột — mà không phải sửa hai file ngoài quyền
 * của panel này. Chỗ đúng cho ba số này là MỘT export dùng chung; xem `needsFromOwner`.
 *
 * ⚠ Đây là màu ĐỊNH DANH KÊNH, không phải màu của chính kênh đó: `#ff0000` chỉ đạt 3.0:1 trên
 * nền trắng và `#00ff00` đạt 1.4:1 — không dùng được cho bất cứ thứ gì phải đọc. Ba giá trị
 * dưới đây do `Histogram.tsx` chọn để làm CHẤM 6px, và ở đây chúng cũng chỉ làm chấm 6px.
 */
const CHANNEL_DOT: Record<'r' | 'g' | 'b', string> = {
  r: 'rgb(232,60,60)',
  g: 'rgb(60,208,110)',
  b: 'rgb(70,130,246)',
};

/**
 * Nhãn một đoạn của bộ chọn kênh: CHẤM MÀU + CHỮ CÁI, không bao giờ chỉ chấm màu.
 *
 * Luật §1 của `Chip.tsx` — "nghĩa không bao giờ nằm ở riêng màu" — và `Histogram.tsx` đã dựng
 * đúng hàng này ở chân biểu đồ. Sao y từng token của nó (`size-1.5`, `gap-1`, `rounded-full`,
 * `aria-hidden`) để hai chỗ cùng nói "kênh R" thì trông giống hệt nhau chứ không "hao hao".
 *
 * Chấm mang `aria-hidden` nên TÊN TRỢ NĂNG của đoạn vẫn đúng bằng chữ cái, không đổi một ký tự
 * so với trước: `ChoiceRowDef` không có ô `aria-label`, tên đọc lên là nội dung chữ của nút.
 *
 * KHÔNG tô chấm cho RGB, và đó là chủ ý: `CHANNEL_INK.rgb` bên `CurveEditor` là
 * `var(--color-ink)` — "không phải kênh màu nào" — nên một chấm xám ở đó sẽ bịa ra kênh thứ tư.
 * Nhãn RGB vì thế ở lại dạng CHUỖI, và đó cũng là điều kiện để `translateRow` còn dịch được nó
 * (`Group.tsx:207` chỉ gọi `t()` khi `typeof label === 'string'`).
 */
function channelLabel(letter: string, dot: string): React.ReactNode {
  return (
    <span className="inline-flex items-center gap-1">
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ background: dot }} />
      {letter}
    </span>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BỐN NHÓM KHAI BÁO ĐƯỢC — vẫn là bảng `RowDef`, vẫn do `GroupList` dựng
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * WHITE BALANCE — vẫn là một `GroupDef` đầy đủ, nhưng KHÔNG đi qua `GroupList`.
 *
 * Lý do là một giới hạn có thật của từ vựng hàng: `SliderRowDef` bên `Group.tsx` không có ô
 * `ramp`, và `Group.tsx` không thuộc quyền sửa của file này. Nên hai thanh của nhóm được dựng
 * tại chỗ bằng `Section` + `ValueSlider` — đúng cái cặp đã tồn tại sẵn ở đây cho Curves / HSL /
 * Selective, và vì lý do y hệt.
 *
 * Nhãn, `path`, mặc định và polarity của `color.temperature`/`color.tint` đều đọc TỪ bảng này khi
 * dựng JSX — không có bản chép tay thứ hai để lệch.
 */
/** Tách ra để `<Section id=…>` nhận đúng kiểu chữ mà không cần ép kiểu, và vẫn chỉ có MỘT bản. */
const WB_ID = 'color.wb' as const;

const WB_GROUP: GroupDef = {
  id: WB_ID,
  title: 'White Balance',
  defaultOpen: true,
  rows: [
    { kind: 'slider', label: 'Temp', path: 'color.temperature', polarity: 'bipolar', default: 0 },
    { kind: 'slider', label: 'Tint', path: 'color.tint', polarity: 'bipolar', default: 0 },
  ],
};

/** Chỉ hai thanh này của nhóm có trục màu, và mỗi thanh có trục của riêng nó. */
const WB_RAMPS: Record<string, readonly string[]> = {
  'color.temperature': TEMP_RAMP,
  'color.tint': TINT_RAMP,
};

const TONE_GROUPS: readonly GroupDef[] = [
  {
    id: 'color.tone',
    title: 'Tone',
    defaultOpen: true,
    rows: [
      {
        kind: 'slider',
        label: 'Exposure',
        path: 'color.exposure',
        polarity: 'bipolar',
        default: 0,
        min: -5,
        max: 5,
        step: 0.05,
        format: ev,
      },
      /**
       * BRILLIANCE — ngay dưới Exposure, ngay trên Contrast. Đúng chỗ Apple đặt nó, và đúng chỗ
       * nó thuộc về: nó là quyết định "ảnh mở ra tới đâu", không phải một thứ gia vị của Presence.
       *
       * `min`/`max`/`step` KHAI TƯỜNG MINH dù trùng đúng số mà `SliderRow` tự điền cho bipolar
       * (`Group.tsx:311-312, 389` → −100…100, bước 1). Không phải chép thừa: mấy con số kia là
       * QUY ƯỚC CỦA APP, còn ba con số ở đây là ĐO ĐƯỢC từ thước của iPhone (bong bóng số trong
       * video đọc ra 0 · −13 · −27 · … · 91 · 100). Ngày nào app đổi quy ước bipolar thì thanh
       * này phải ĐỨNG YÊN, vì nó đang chép một thang có thật của người khác.
       *
       * Không `format`: đơn vị là số trần −100…100, y như thước iPhone. (Exposure ngay trên có
       * `format: ev` vì nó là khẩu sáng, đơn vị khác hẳn.)
       */
      {
        kind: 'slider',
        label: 'Brilliance',
        path: 'color.brilliance',
        polarity: 'bipolar',
        default: 0,
        min: -100,
        max: 100,
        step: 1,
        title: 'Opens up dark areas and reins in bright ones by region, not by one global curve — detail comes back at both ends without flattening the photo',
      },
      { kind: 'slider', label: 'Contrast', path: 'color.contrast', polarity: 'bipolar', default: 0 },
      { kind: 'slider', label: 'Highlights', path: 'color.highlights', polarity: 'bipolar', default: 0 },
      { kind: 'slider', label: 'Shadows', path: 'color.shadows', polarity: 'bipolar', default: 0 },
      { kind: 'slider', label: 'White', path: 'color.whites', polarity: 'bipolar', default: 0 },
      { kind: 'slider', label: 'Black', path: 'color.blacks', polarity: 'bipolar', default: 0 },
    ],
  },
  {
    /* GẬP (lệnh 01/08). Presence là năm thanh "gia vị" — Texture / Clarity / Dehaze / Vibrance
       / Saturation — chứ không phải một quyết định phơi sáng, nên nó không xứng 5 hàng chiếm
       chỗ ngay dưới Tone ở mọi lần mở tab. */
    id: 'color.presence',
    title: 'Presence',
    defaultOpen: false,
    rows: [
      { kind: 'slider', label: 'Texture', path: 'color.texture', polarity: 'bipolar', default: 0 },
      { kind: 'slider', label: 'Clarity', path: 'color.clarity', polarity: 'bipolar', default: 0 },
      { kind: 'slider', label: 'Dehaze', path: 'color.dehaze', polarity: 'bipolar', default: 0 },
      { kind: 'slider', label: 'Vibrance', path: 'color.vibrance', polarity: 'bipolar', default: 0 },
      {
        kind: 'slider',
        label: 'Saturation',
        path: 'color.saturation',
        polarity: 'bipolar',
        default: 0,
        /* HM-RT-06 — hàng CON vì nó là trường PHỤ của Saturation (engine `color.TRUONG_PHU`): Saturation = 0
           thì `nest` tự mờ; Saturation âm cũng không bảo vệ gì (kéo về đen trắng mà da còn màu là tô màu
           chọn lọc) nên hàng tự khai `disabledWhen` cho vế âm. */
        nest: [
          {
            kind: 'slider',
            label: 'Skin & Red Protection',
            path: 'color.saturation_skin_protect',
            polarity: 'unipolar',
            default: 0,
            title: 'Positive Saturation lifts skin and soft reds less',
            info: 'Only works while Saturation is above 0. At 100, skin tones and soft orange-reds keep their colour while clothing, flowers and the backdrop take the full boost; very vivid reds are not held back. Skin is recognised by colour alone, so it also covers people too far away for face detection.',
            disabledWhen: (get) => !(Number(get('color.saturation') ?? 0) > 0),
          },
        ],
      },
    ],
  },
];

/**
 * LEVELS — XẾP CHỒNG BỐN BỘ (HM-RT-11): rời `TONE_GROUPS` sang `LevelsSection` (thân tự vẽ) vì đường của năm
 * thanh ĐỔI theo bộ đang chọn (`levels.in_black` ↔ `levels.r.in_black`) — `RowDef` chỉ có đường cố định. Bảng
 * năm thanh vẫn là DỮ LIỆU ở đây, một chỗ; `LevelsSection` dựng hàng từ nó cho bộ đang chọn.
 *
 * Cả năm thanh là `unipolar` VÀ ĐÓ LÀ NGOẠI LỆ CÓ CHỦ Ý so với học thuyết trong `Slider.tsx`:
 * ở đây núm nằm bên phải KHÔNG có nghĩa là "áp dụng tối đa", nó có nghĩa là "điểm trắng đang
 * ở 255", tức là chưa đụng gì. Levels là VỊ TRÍ trên thang 0…255 chứ không phải lượng, đúng
 * như bốn con trỏ dưới biểu đồ của Photoshop. Mặc định 0 / 255 / 1.00 / 0 / 255, và
 * double-click vào track trả về đúng những số đó.
 *
 * Gamma dừng ở 4.00 chứ không phải 9.99 như Photoshop: trên một track 300px, biên độ 0.1…9.99
 * cho 0.033 gamma mỗi pixel và điểm trung tính 1.00 rơi vào 9% chiều dài — không đặt nổi. Ở
 * 0.1…4.00 thì 1.00 nằm ở 23% và một pixel là 0.013 gamma. Gamma > 4 trên ảnh chân dung là
 * sương mù, không phải một chỉnh sửa. Dải này là NGUỒN: số máy ghi (tự động / ống hút) kẹp trong cùng dải
 * (`tu_can_levels.GAMMA_MIN/MAX`) và gate `test_levels_xep_chong.py` so hai hằng ấy với bảng sinh
 * `thanhCong.sinh.ts` (sinh từ chính hàng này) — viết số literal để bộ sinh đọc được.
 */
const LEVELS_THANH: ReadonlyArray<{
  truong: LevelsTruong; label: string; title: string; default: number;
  min: number; max: number; step: number; format: (v: number) => string;
}> = [
  { truong: 'in_black', label: 'Input Black', default: 0, min: 0, max: 255, step: 1, format: lvl,
    title: 'Everything at or below this input level is crushed to pure black' },
  { truong: 'in_white', label: 'Input White', default: 255, min: 0, max: 255, step: 1, format: lvl,
    title: 'Everything at or above this input level is blown to pure white' },
  { truong: 'gamma', label: 'Gamma', default: 1, min: 0.1, max: 4, step: 0.01, format: gam,
    title: 'Midtone pivot. Above 1.00 lifts the midtones, below 1.00 deepens them.' },
  { truong: 'out_black', label: 'Output Black', default: 0, min: 0, max: 255, step: 1, format: lvl,
    title: 'The darkest value the image is allowed to reach — lift it for a matte black' },
  { truong: 'out_white', label: 'Output White', default: 255, min: 0, max: 255, step: 1, format: lvl,
    title: 'The brightest value the image is allowed to reach' },
];

/*
 * NHÓM "Profile" (hàng chọn file `.cube`) ĐÃ RỜI KHỎI ĐÂY — lệnh B.7 ngày 31/07: «LUT màu tách ra
 * tab riêng, đặt dưới tab Reshape». Nó không bị xoá mà DỜI NHÀ sang `LutPanel.tsx`, cùng với một
 * bảng chọn 42 look và toàn bộ kho `vendor/luts`.
 *
 * KHÔNG để lại một bản sao ở đây. Hai chỗ cùng ghi `color.lut_path` thì chúng không sai lệch được
 * (cùng một trường), nhưng người dùng vừa thấy một tab tên LUT vừa thấy một hàng LUT trong tab
 * Color sẽ phải tự hỏi hai cái đó khác nhau chỗ nào — và câu trả lời "không khác gì" là câu tệ
 * nhất một giao diện có thể bắt người ta đi tìm.
 */

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẢNG DẢI — nguồn DUY NHẤT cho cả bộ chọn, các thanh trượt lẫn nút reset
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Tám dải của Color Mixer. `keyof HSLParams` để đổi tên trường bên types.ts là lỗi build. */
type HslBand = keyof HSLParams;

/** Chín dải Selective Color, trừ `mode` (là chế độ, không phải dải). */
type SelectiveBandId = Exclude<keyof SelectiveColorParams, 'mode'>;

/**
 * Thứ tự PHỔ MÀU, y như Lightroom. Xếp lại cho Orange lên đầu sẽ phá mất mô hình vòng màu.
 *
 * `hue` là TÂM DẢI theo độ, sao chép nguyên từ `tonecurve.HSL_CENTERS`. Nó không phải một màu
 * chọn cho đẹp: cả ô màu của bộ chọn lẫn ba dải màu của ba thanh trượt đều SINH RA từ con số
 * này, nên đổi tâm dải bên engine mà quên sửa ở đây là hai bên lệch nhau thấy được ngay bằng
 * mắt, chứ không lặng lẽ.
 *
 * ⚠ magenta là 315°, KHÔNG phải 330° — Lightroom dùng 315 và engine cũng vậy.
 */
const HSL_BANDS: ReadonlyArray<{ value: HslBand; label: string; hue: number; title?: string }> = [
  { value: 'red', label: 'Red', hue: 0 },
  { value: 'orange', label: 'Orange', hue: 30, title: 'Skin tones live here — the band almost every portrait edit goes through' },
  { value: 'yellow', label: 'Yellow', hue: 60, title: 'The other half of skin, and most warm light' },
  { value: 'green', label: 'Green', hue: 120 },
  { value: 'aqua', label: 'Aqua', hue: 180 },
  { value: 'blue', label: 'Blue', hue: 240 },
  { value: 'purple', label: 'Purple', hue: 285 },
  { value: 'magenta', label: 'Magenta', hue: 315 },
];

/** Nhãn + ô màu của tám dải cho thanh «kéo trên ảnh» (HM-RT-09) — SINH từ `HSL_BANDS`, không bảng thứ hai. */
const HSL_BAND_TAT: Readonly<Record<string, { label: string; swatch: string }>> = Object.fromEntries(
  HSL_BANDS.map((band) => [band.value, { label: band.label, swatch: bandSwatch(band.hue) }]),
);

/* ================================================================================================
 * COLOR GRADING · CALIBRATION · ĐƯỜNG CONG THAM SỐ
 * ============================================================================================== */


/** Xám → chính sắc độ đang chọn. Cùng nguyên tắc với thanh Saturation của HSL. */
const wheelSatRamp = (hue: number) => [`hsl(${hue}, 0%, 62%)`, `hsl(${hue}, 90%, 52%)`];

type GradeZone = 'shadows' | 'midtones' | 'highlights' | 'master';

const GRADE_ZONES: ReadonlyArray<{ value: GradeZone; label: string; title: string }> = [
  { value: 'shadows', label: 'Shadows', title: 'Only the dark end. Mask reaches 1 at pure black and 0 at the crossover.' },
  { value: 'midtones', label: 'Midtones', title: 'Peaks at the crossover point and falls to 0 at both ends — this is where skin lives.' },
  { value: 'highlights', label: 'Highlights', title: 'Only the bright end. The mirror image of Shadows.' },
  { value: 'master', label: 'Global', title: 'Every pixel equally, no mask. Three zone wheels set to the same hue do NOT add up to this.' },
];

/**
 * Đường kính TỐI ĐA của một bánh grading — số học của con số này:
 *
 *   cột panel 360px − `px-5` hai bên (App.tsx:302) = 320px nội dung
 *   ba bánh + hai khe `gap-2`:  3×96 + 2×8 = 304px ≤ 320px, dư 16px
 *
 * 96 chứ không 92 vì mỗi pixel bán kính là ~2 bậc sat (bán kính 48px cho thang 0..100) — đĩa
 * càng nhỏ chuột càng cùn, nên lấy cỡ LỚN NHẤT còn nằm vừa. Và nó là TRẦN chứ không phải cỡ
 * cứng: Shell cho cột co tới ~169px, lúc đó lưới ba cột tự bóp bánh xuống ~44px thay vì đẩy
 * cả panel tràn ngang — xem prop `size` của `ColorWheel`.
 */
const GRADE_WHEEL_MAX_PX = 118;

/** Ba trường của một bánh xe. Giữ lại sau khi thay ba thanh trượt bằng `ColorWheel` vì nút
 *  Reset vẫn cần biết đủ ba đường dẫn — bánh xe không tự biết chúng nằm ở đâu trong cây params. */
const GRADE_FIELDS: ReadonlyArray<{ key: 'hue' | 'sat' | 'lum' }> = [
  { key: 'hue' }, { key: 'sat' }, { key: 'lum' },
];

/** Lục ↔ hồng. Cùng trục với thanh Tint của White Balance, và cố ý dùng lại đúng dải màu đó. */
const SHADOW_TINT_RAMP = ['hsl(120, 60%, 48%)', 'hsl(0, 0%, 62%)', 'hsl(320, 60%, 55%)'];

const CAL_PRIMARIES: ReadonlyArray<{ key: 'red' | 'green' | 'blue'; label: string; hue: number }> = [
  { key: 'red', label: 'Red Primary', hue: 0 },
  { key: 'green', label: 'Green Primary', hue: 120 },
  { key: 'blue', label: 'Blue Primary', hue: 240 },
];

/** Thanh Hue của một màu gốc: xoay ±25°, nên dải màu trải đúng ±25° quanh nó. */
const primaryHueRamp = (hue: number) =>
  [-25, 0, 25].map((d) => `hsl(${(hue + d + 360) % 360}, 85%, 52%)`);

const PARA_FIELDS: ReadonlyArray<{ key: string; label: string; title: string }> = [
  { key: 'para_highlights', label: 'Highlights', title: 'The top region. Weakest of the four, and that is geometry: the white point is pinned, so it has the least room to move.' },
  { key: 'para_lights', label: 'Lights', title: 'Upper midtones' },
  { key: 'para_darks', label: 'Darks', title: 'Lower midtones — the strongest of the four' },
  { key: 'para_shadows', label: 'Shadows', title: 'The bottom region. Pinned at the black point, same as Highlights at the top.' },
];

/**
 * CHẾ ĐỘ ÁP ĐƯỜNG CONG (HM-RT-04) — nhãn + câu giải thích của ba đoạn. `Record` đủ khoá: engine thêm chế độ mà
 * `CURVE_MODES` thêm theo thì tsc bắt thiếu nhãn ở đây. «Luminosity» chứ không «Luminance»: đó là tên thợ
 * Photoshop gọi đúng phép này (lớp Curves đặt chế độ hoà trộn Luminosity), và khoá `Luminance` đã mang nghĩa
 * «Sáng tối» của HSL.
 */
const CURVE_MODE_LABEL: Record<CurveMode, { label: string; title: string }> = {
  standard: {
    label: 'Standard',
    title: 'Each channel follows the curve on its own. Contrast also shifts colour: skin turns orange, a white dress takes a cast.',
  },
  filmlike: {
    label: 'Film-like',
    title: 'Keeps the hue of every pixel: the curve moves its brightest and darkest channel, the middle one follows. Contrast without the orange skin.',
  },
  luminance: {
    label: 'Luminosity',
    title: 'Changes brightness only and keeps colour, like a Curves layer set to Luminosity in Photoshop.',
  },
};

const PARA_SPLITS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'split_shadow', label: 'Shadow Split' },
  { key: 'split_mid', label: 'Midtone Split' },
  { key: 'split_highlight', label: 'Highlight Split' },
];

/* ================================================================================================
 * DETAIL — LÀM NÉT · NHIỄU
 * ============================================================================================== */

/**
 * Ba nhóm này ở tab Màu chứ không ở tab Chân dung, và đó là quyết định có lý do.
 *
 * Làm nét và nhiễu là thuộc tính của CẢ TẤM ẢNH và của CẢM BIẾN — chúng không cần biết trong
 * khung có ai. Lightroom xếp chúng vào panel Detail nằm ngay dưới Basic, cùng một lập luận.
 * Đưa sang tab Chân dung thì ảnh sản phẩm và ảnh hậu trường trong cùng buổi chụp không với
 * tới được chúng.
 */
const DETAIL_GROUPS: readonly GroupDef[] = [
  {
    id: 'sharpen',
    title: 'Sharpening',
    defaultOpen: false,
    rows: [
      {
        kind: 'slider',
        label: 'Amount',
        path: 'sharpen.amount',
        polarity: 'unipolar',
        default: 0,
        max: 150,
        title: 'Strength. Runs on the lightness channel only, so it cannot produce coloured fringes.',
      },
      {
        kind: 'slider',
        label: 'Radius',
        path: 'sharpen.radius',
        polarity: 'unipolar',
        default: 1,
        min: 0.5,
        max: 3,
        step: 0.1,
        format: (v) => v.toFixed(1),
        title: 'Width of the edge halo, as a fraction of the long edge — not pixels. 1.0 is one pixel at 1600px and scales up on export.',
      },
      {
        kind: 'slider',
        label: 'Detail',
        path: 'sharpen.detail',
        polarity: 'unipolar',
        default: 25,
        title: 'How much of the finest texture gets through. Low keeps only the large edges; high lets everything through, noise included.',
      },
      {
        kind: 'slider',
        label: 'Masking',
        path: 'sharpen.masking',
        polarity: 'unipolar',
        default: 0,
        title: 'Hides FLAT areas from sharpening. The single most important knob for portraits — without it, skin gets sharpened into grit.',
      },
    ],
  },
  {
    id: 'noise.reduce',
    title: 'Noise Reduction',
    defaultOpen: false,
    rows: [
      {
        kind: 'slider',
        label: 'Luminance',
        path: 'noise.luminance',
        polarity: 'unipolar',
        default: 0,
        title: 'Flattens brightness noise while keeping edges. Runs BEFORE blemish detection, so grain is never mistaken for acne.',
      },
      {
        kind: 'slider',
        label: 'Luminance Detail',
        path: 'noise.luminance_detail',
        polarity: 'unipolar',
        default: 50,
        title: 'How much real texture survives. At 100 almost nothing is flattened.',
      },
      {
        kind: 'slider',
        label: 'Color',
        path: 'noise.color',
        polarity: 'unipolar',
        default: 0,
        title: 'Colour noise is the cheapest to remove and the worst to keep — the eye barely resolves fine colour detail, so this can go hard without costing anything',
      },
      {
        kind: 'slider',
        label: 'Color Detail',
        path: 'noise.color_detail',
        polarity: 'unipolar',
        default: 50,
        title: 'Keeps genuine colour edges from bleeding into each other',
      },
    ],
  },
  {
    id: 'noise.grain',
    title: 'Grain',
    /* MỞ (lệnh 01/08) — nhóm duy nhất của cụm Detail được mở. Grain là quyết định LOOK, cùng
       loại với Color Grading, chứ không phải một chỉnh sửa kỹ thuật như Sharpening / Noise
       Reduction; hai nhóm kia ở lại gập. */
    defaultOpen: true,
    rows: [
      {
        kind: 'choice',
        label: 'Type',
        path: 'noise.grain_kind',
        default: 'film',
        title: 'Three genuinely different textures, not three strengths of one',
        options: [
          { value: 'film', label: 'Film' },
          { value: 'digital', label: 'Digital' },
          { value: 'mono', label: 'Mono' },
        ],
      },
      {
        kind: 'slider',
        label: 'Amount',
        path: 'noise.grain_amount',
        polarity: 'unipolar',
        default: 0,
        title: 'Film grain peaks in the midtones and fades at both ends, the way real emulsion behaves',
      },
      {
        kind: 'slider',
        label: 'Grain size',
        path: 'noise.grain_size',
        polarity: 'unipolar',
        default: 25,
        title: 'Scales with the image, so grain looks the same size at fit-to-window whether you are viewing the 1600px proxy or the full export',
      },
      {
        kind: 'slider',
        label: 'Roughness',
        path: 'noise.grain_roughness',
        polarity: 'unipolar',
        default: 50,
        title: 'Contrast of individual grains — soft and creamy, or hard and gritty',
      },
    ],
  },
];

/**
 * HM-RT-22 — HAI HÀNG MỚI của nhóm Khử nhiễu, chỉ mọc khi engine công bố cờ `nrWavelet`.
 *
 * Vắng cờ thì GIẤU chứ không làm mờ: engine cũ `from_dict` bỏ qua khoá lạ, nên hai núm kéo được mà không
 * đổi một pixel — đúng loại «thanh câm» của `faceRestore`, và một hàng mờ không có gì để hứa (không model
 * nào để tải, bản engine đi cùng app là đủ). Mặc định `guided` + 0 = hành vi cũ, trùng bit.
 *
 * «Cách khử màu» TẮT khi thanh Color ở 0 — cùng luật trọng số mụn tắt khi master ở 0: đổi cách lúc đó
 * không đổi pixel nào. «Khử đốm li ti» thì độc lập, nó chạy TRƯỚC mọi thanh khử khác.
 */
const NR_WAVELET_ROWS: readonly RowDef[] = [
  {
    kind: 'choice',
    label: 'Color Method',
    path: 'noise.chroma_method',
    default: 'guided',
    info: 'How the Color slider removes colour noise. Standard is the method every earlier edit uses. High ISO measures the noise separately at each scale and keeps colour edges that sit on a brightness edge — made for dark reception photos at ISO 3200–12800.',
    options: [
      { value: 'guided', label: 'Standard', title: 'The method every earlier edit uses' },
      { value: 'wavelet', label: 'High ISO', title: 'For dark photos at ISO 3200–12800' },
    ],
    disabledWhen: (get) => Number(get('noise.color') ?? 0) <= 0,
  },
  {
    kind: 'slider',
    label: 'Speck Removal',
    path: 'noise.impulse',
    polarity: 'unipolar',
    default: 0,
    title: 'Hot pixels and dust specks on dark backdrops',
    info: 'Finds single pixels that stand out from every neighbour — hot pixels, dust on a dark backdrop — and replaces them with the colour of the clean pixels around them. Runs before the other noise sliders, so a speck is never smeared into a blotch; every other pixel stays exactly as it was. Low values touch almost nothing on a clean photo; near 100, fine texture such as fabric can start to be caught.',
  },
];

const DEFRINGE_ROWS: readonly RowDef[] = [
  {
    kind: 'slider',
    label: 'Colour Fringe',
    path: 'noise.defringe',
    polarity: 'unipolar',
    default: 0,
    title: 'Purple and green fringes along high-contrast edges (skin and lips stay protected)',
    info: 'Removes purple/magenta and green chromatic aberration fringes along high-contrast edges such as backlit hair, white dresses or jewellery, while leaving edge sharpness, skin tones and lips intact.',
  },
  {
    kind: 'slider',
    label: 'Fringe Radius',
    path: 'noise.defringe_radius',
    polarity: 'unipolar',
    default: 1.5,
    min: 0.5,
    max: 5.0,
    step: 0.1,
    format: (v) => `${v.toFixed(1)} px`,
    title: 'Fringe width scaled automatically with photo size',
    disabledWhen: (get) => Number(get('noise.defringe') ?? 0) <= 0,
  },
];

/** `TONE_GROUPS` khi engine có cờ `toneLocal` (HM-RT-07): nhóm «Tông cục bộ» ngay sau Presence. Dựng MỘT lần. */
const TONE_GROUPS_TONG_CUC_BO: readonly GroupDef[] = TONE_GROUPS.flatMap((group) =>
  group.id === 'color.presence' ? [group, TONG_CUC_BO_GROUP] : [group],
);

/** Nhóm «Chỉnh cục bộ» (HM-RT-08) — dựng MỘT lần, mượn đúng dải màu WB + cách hiện khẩu của file này. */
const CHINH_CUC_BO_GROUP: GroupDef = taoNhomChinhCucBo({ tempRamp: TEMP_RAMP, tintRamp: TINT_RAMP, ev });

/** `DETAIL_GROUPS` khi engine có cờ `nrWavelet` — dựng MỘT lần, không dựng lại mỗi lượt render. */
const DETAIL_GROUPS_NR_WAVELET: readonly GroupDef[] = DETAIL_GROUPS.map((group) =>
  group.id === 'noise.reduce' ? { ...group, rows: [...group.rows, ...NR_WAVELET_ROWS] } : group,
);

/**
 * Vignette nằm ở tab Màu, và nó là nhóm DUY NHẤT ở đây chạy SAU bước hình học.
 *
 * Đặt ở tab Crop nghe hợp lý hơn — nó bám khung cắt mà. Nhưng người dùng nghĩ về nó như một
 * quyết định TÔNG, không phải một quyết định khung: họ kéo nó ngay sau khi chỉnh contrast, để
 * dẫn mắt vào giữa. Lightroom xếp nó ở panel Effects cạnh Dehaze và Grain, cùng lập luận đó.
 */
const VIGNETTE_GROUP: GroupDef = {
  id: 'vignette',
  title: 'Vignette',
  defaultOpen: false,
  rows: [
    {
      kind: 'slider',
      label: 'Amount',
      path: 'vignette.amount',
      polarity: 'bipolar',
      default: 0,
      title: 'Negative darkens the corners, positive lightens them. Positive is deliberately weaker — past 1.0 highlights burn out for good.',
    },
    {
      kind: 'slider',
      label: 'Midpoint',
      path: 'vignette.midpoint',
      polarity: 'unipolar',
      default: 50,
      title: 'How far out the effect starts. At 0 it reaches all the way to the centre.',
    },
    {
      kind: 'slider',
      label: 'Roundness',
      path: 'vignette.roundness',
      polarity: 'bipolar',
      default: 0,
      title: 'Negative follows the shape of the crop; positive pulls towards a circle. Exactly 0 is a true ellipse.',
    },
    {
      kind: 'slider',
      label: 'Feather',
      path: 'vignette.feather',
      polarity: 'unipolar',
      default: 50,
      title: 'Width of the transition. Never reaches a hard edge — a hard edge on a smooth gradient is the most visible flaw a photo can have.',
    },
    {
      kind: 'slider',
      label: 'Highlight Priority',
      path: 'vignette.highlights',
      polarity: 'unipolar',
      default: 0,
      title: 'Spares bright areas from being pulled down, so the darkening reads as less light reaching the corner rather than as a grey film over the picture',
    },
  ],
};

/* ==========================================================================================
 * ĐEN TRẮNG (HM-RT-05) — nhóm GẬP sẵn
 * ==========================================================================================
 * Gập sẵn theo §C2 of `LUAT-GIAO-DIEN-WS.md` (Colour tab): nhóm mới của tab Màu ĐÓNG SẴN — công cụ tinh chỉnh, không phải
 * quyết định phơi sáng mở tab nào cũng thấy.
 *
 * Engine chạy nhóm này ở BƯỚC HOÀN THIỆN MUỘN (`pipeline._hoan_thien_muon`: sau son, nhuộm tóc,
 * phông; sau look «cuối chuỗi»; trước làm nét) — nên nó đứng CUỐI các nhóm màu, ngay trên Làm nét:
 * thứ tự panel đọc được theo thứ tự chạy. Không trong chuỗi màu ⇒ kéo thanh nào ở đây cũng đi khung
 * nét, và bật nó thì kéo mọi thanh màu khác cũng đi khung nét (`lutKeo.coBuocMuon`).
 *
 * PRESET LÀ HÀNG TỰ VẼ, KHÔNG PHẢI TRƯỜNG: engine chỉ nhận sáu con số. Bấm preset = ghi sáu trọng
 * số (+ bật nếu đang tắt) thành MỘT bước undo (năm lệnh `drag` rồi một `commit` — cùng mốc lùi
 * `dragBase` của store). Preset «đang chọn» suy ra bằng so khớp sáu số, nên kéo lệch một thanh là
 * hết sáng — đúng sự thật. Chỉ «Default» là bộ số Photoshop (theo Compositor, MIT); năm bộ còn lại là
 * số của SKY dựng theo kính lọc thật (lọc màu nào thì họ màu ấy sáng lên, họ màu bù tối đi).
 */
type BwWeights = Readonly<Record<BwChannel, number>>;
export const BW_PRESETS: ReadonlyArray<{ id: string; label: string; title: string; w: BwWeights }> = [
  { id: 'mac-dinh', label: 'Default', title: 'Photoshop defaults: skin and foliage stay apart',
    w: { reds: 40, yellows: 60, greens: 40, cyans: 60, blues: 20, magentas: 80 } },
  { id: 'da-sang', label: 'Bright skin', title: 'Lifts reds and yellows: brighter skin, texture reads softer',
    w: { reds: 70, yellows: 80, greens: 40, cyans: 50, blues: 20, magentas: 70 } },
  { id: 'tuong-phan', label: 'High contrast', title: 'Warm colours bright, cool colours deep',
    w: { reds: 80, yellows: 100, greens: 0, cyans: -20, blues: -40, magentas: 60 } },
  { id: 'loc-do', label: 'Red filter', title: 'Dramatic skies, pale skin, dark foliage',
    w: { reds: 120, yellows: 110, greens: -10, cyans: -50, blues: -50, magentas: 120 } },
  { id: 'loc-cam', label: 'Orange filter', title: 'Darker sky, clearer skin — between red and yellow',
    w: { reds: 100, yellows: 90, greens: 10, cyans: -30, blues: -40, magentas: 70 } },
  { id: 'loc-vang', label: 'Yellow filter', title: 'A touch darker sky, natural skin',
    w: { reds: 70, yellows: 100, greens: 40, cyans: 0, blues: -30, magentas: 40 } },
];

/** Mặc định nhóm `bw` — đọc từ `TEMPLATE` (một nguồn), không chép số. */
const BW_MAC_DINH = defaultParams().bw;

/** Six B&W channel rows — a CONSTANT ARRAY of objects (not `BW_CHANNELS.map`) so the «additive slider» table
 *  generator (`scripts/retouch/sinh-thanh-cong.ts`) can resolve each `bw.<channel>` path. With `BW_CHANNELS`
 *  imported from another file the generator sees only the wildcard `bw.*`, spreads the −200…300 range over
 *  Tint / Hue / Strength as well, and REFUSES to generate — `check:retouch:dan-tuong-doi` goes red
 *  (`docs/BAY-RETOUCH.md` §C-69). */
const BW_HANG = [
  { ch: 'reds', label: 'Reds' },
  { ch: 'yellows', label: 'Yellows' },
  { ch: 'greens', label: 'Greens' },
  { ch: 'cyans', label: 'Cyans' },
  { ch: 'blues', label: 'Blues' },
  { ch: 'magentas', label: 'Magentas' },
] as const;
/* tsc canh `BW_HANG` phủ ĐÚNG sáu kênh của engine (`BW_CHANNELS`) — thiếu, thừa hay sai tên là lỗi build. */
type _BwHang = (typeof BW_HANG)[number]['ch'];
const _bwDu: [BwChannel] extends [_BwHang] ? ([_BwHang] extends [BwChannel] ? true : never) : never = true;
void _bwDu;

const bwTat = (get: GetParam) => get('bw.on') !== true;
const phanTram = (v: number) => `${Math.round(v)}%`;

/** Rãnh preset 3 × 2 — hình học của `BandSwatches`/`SegmentedControl` (rãnh `sunken`, đoạn lún `LOP_DOAN_CHON`). */
function BwPresetRail({ ctx, disabled }: { ctx: PanelContext; disabled: boolean }) {
  const t = useT();
  const on = ctx.get('bw.on') === true;
  const dangChon = on
    ? BW_PRESETS.find((pr) => BW_CHANNELS.every((ch) => numberAt(ctx.get, `bw.${ch}`, BW_MAC_DINH[ch]) === pr.w[ch]))
    : undefined;
  const apDung = (w: BwWeights) => {
    const doi: Array<[string, ParamValue]> = BW_CHANNELS
      .filter((ch) => numberAt(ctx.get, `bw.${ch}`, BW_MAC_DINH[ch]) !== w[ch])
      .map((ch) => [`bw.${ch}`, w[ch]] as [string, ParamValue]);
    if (!on) doi.push(['bw.on', true]);
    doi.forEach(([path, value], i) => ctx.set(path, value, i === doi.length - 1 ? 'commit' : 'drag'));
  };
  return (
    <div className="w-full">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="shrink-0 text-label-xs text-ink-soft uppercase">{t('Preset')}</span>
        <span className={cn('truncate text-label-xs text-ink uppercase', disabled && 'opacity-50')}>
          {dangChon ? t(dangChon.label) : null}
        </span>
      </div>
      <div role="group" aria-label={t('Preset')} className="grid w-full grid-cols-3 gap-0.5 rounded-control bg-sunken p-0.5">
        {BW_PRESETS.map((pr) => {
          const chon = pr === dangChon;
          return (
            <button
              key={pr.id}
              type="button"
              aria-pressed={chon}
              title={t(pr.title)}
              disabled={disabled}
              onClick={() => apDung(pr.w)}
              className={cn(
                'flex h-control-sm min-w-0 items-center justify-center rounded-chip px-1 text-label-xs transition-colors',
                'disabled:cursor-not-allowed disabled:opacity-50',
                chon ? LOP_DOAN_CHON : LOP_DOAN_NGHI,
              )}
            >
              <span className="truncate">{t(pr.label)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const BW_GROUP: GroupDef = {
  id: 'bw',
  title: 'Black & White',
  defaultOpen: false,
  info: 'Not a desaturation: each colour family picks its own grey. Reds and Yellows carry skin, Greens and Cyans foliage, Blues the sky. Runs after makeup, hair colour and backdrop, and after a look set to apply at the end — nothing later adds colour back.',
  rows: [
    {
      kind: 'switch',
      label: 'Convert to black & white',
      path: 'bw.on',
      default: false,
      title: 'Runs after makeup, hair colour and backdrop',
    },
    { kind: 'custom', id: 'bw.presets', render: (ctx, disabled) => <BwPresetRail ctx={ctx} disabled={disabled} /> },
    ...BW_HANG.map((h): RowDef => ({
      kind: 'slider',
      label: h.label,
      path: `bw.${h.ch}`,
      polarity: 'bipolar',
      default: BW_MAC_DINH[h.ch],
      min: -200,
      max: 300,
      step: 1,
      format: phanTram,
      disabledWhen: bwTat,
    })),
    {
      kind: 'slider',
      label: 'Toning',
      path: 'bw.tint_sat',
      polarity: 'unipolar',
      default: BW_MAC_DINH.tint_sat,
      title: 'Colours the greys (sepia, cyanotype) — brightness unchanged',
      disabledWhen: bwTat,
      nest: [
        {
          kind: 'slider',
          label: 'Hue',
          path: 'bw.tint_hue',
          polarity: 'unipolar',
          default: BW_MAC_DINH.tint_hue,
          min: 0,
          max: 360,
          step: 1,
          format: (v) => `${Math.round(v)}°`,
          title: '40° is sepia, around 210° cyanotype',
          disabledWhen: (get) => bwTat(get) || numberAt(get, 'bw.tint_sat', 0) <= 0,
        },
      ],
    },
    {
      kind: 'slider',
      label: 'Strength',
      path: 'bw.amount',
      polarity: 'unipolar',
      default: BW_MAC_DINH.amount,
      title: 'Blends the black & white over the colour image',
      disabledWhen: bwTat,
    },
  ],
};

const HSL_FIELDS: ReadonlyArray<{
  key: keyof HSLParams['red'];
  label: string;
  title: string;
  /** Dải màu của thanh, dựng từ tâm dải đang chọn. */
  ramp: (hue: number) => readonly string[];
}> = [
  {
    key: 'hue',
    label: 'Hue',
    title: 'Shifts only the pixels inside this band towards a neighbouring hue',
    ramp: hueRamp,
  },
  { key: 'saturation', label: 'Saturation', title: 'Colour strength of this band alone', ramp: satRamp },
  {
    key: 'luminance',
    label: 'Luminance',
    title: 'Brightness of this band alone — the safest of the three on skin',
    ramp: lumRamp,
  },
];

/**
 * Chín dải Selective Color, mỗi dải một ô màu.
 *
 * Sáu dải màu lấy sáu sắc chính/phụ 0 · 60 · 120 · 180 · 240 · 300 — đó KHÔNG phải làm tròn
 * cho gọn, nó là định nghĩa: `tonecurve._selective_weight` chọn dải theo kênh đạt cực đại
 * (đỏ / lục / lam) hoặc theo phần bù của kênh đạt cực tiểu (cyan / magenta / vàng), tức đúng
 * sáu đỉnh của khối RGB.
 *
 * Ba dải trung tính không có sắc độ nên ô màu của chúng là ba mức xám, và chúng là lý do ô màu
 * phải có viền hairline: một ô trắng trên nền `sunken` (#f2f4f7) mà không có viền thì không
 * còn là một ô.
 */
const SELECTIVE_BANDS: ReadonlyArray<{
  value: SelectiveBandId;
  label: string;
  swatch: string;
  title?: string;
}> = [
  { value: 'reds', label: 'Reds', swatch: bandSwatch(0) },
  { value: 'yellows', label: 'Yellows', swatch: bandSwatch(60), title: 'Skin sits mostly in Reds and Yellows' },
  { value: 'greens', label: 'Greens', swatch: bandSwatch(120) },
  { value: 'cyans', label: 'Cyans', swatch: bandSwatch(180) },
  { value: 'blues', label: 'Blues', swatch: bandSwatch(240) },
  { value: 'magentas', label: 'Magentas', swatch: bandSwatch(300) },
  { value: 'whites', label: 'Whites', swatch: NEUTRAL_SWATCH.white, title: 'HSL cannot reach this — it has no hue to select by' },
  {
    value: 'neutrals',
    label: 'Neutrals',
    swatch: NEUTRAL_SWATCH.grey,
    title: 'Everything that is not clearly a colour. Where a global cast is fixed.',
  },
  { value: 'blacks', label: 'Blacks', swatch: NEUTRAL_SWATCH.black, title: 'HSL cannot reach this — it has no hue to select by' },
];

const SELECTIVE_INKS: ReadonlyArray<{
  key: 'cyan' | 'magenta' | 'yellow' | 'black';
  label: string;
  title: string;
}> = [
  { key: 'cyan', label: 'Cyan', title: 'Negative removes cyan, which is the same as adding red' },
  { key: 'magenta', label: 'Magenta', title: 'Negative removes magenta, which is the same as adding green' },
  { key: 'yellow', label: 'Yellow', title: 'Negative removes yellow, which is the same as adding blue' },
  { key: 'black', label: 'Black', title: 'How dark this band prints — a pure multiply, so it does not shift hue' },
];

/** Mọi path HSL, kèm mặc định. Reset nhóm đi đúng mảng này — không có bảng mặc định thứ hai. */
function hslDefaults(): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  for (const band of HSL_BANDS) for (const field of HSL_FIELDS) out.push([`hsl.${band.value}.${field.key}`, 0]);
  return out;
}

function selectiveDefaults(): Array<[string, ParamValue]> {
  const out: Array<[string, ParamValue]> = [];
  for (const band of SELECTIVE_BANDS) for (const ink of SELECTIVE_INKS) out.push([`selective.${band.value}.${ink.key}`, 0]);
  out.push(['selective.mode', 'relative']);
  return out;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MẢNH DỰNG — xem ghi chú đầu file về vì sao chúng tồn tại
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Giá trị đang kéo, rời state ngoài để một cú kéo không kéo theo 60 lượt render panel. */
function useDragValue(stored: number) {
  const [local, setLocal] = React.useState<number | null>(null);
  const dragging = React.useRef(false);
  React.useEffect(() => {
    if (!dragging.current) setLocal(null);
  }, [stored]);
  return { value: local ?? stored, setLocal, dragging };
}

interface ValueSliderProps {
  label: string;
  title?: string;
  path: string;
  ctx: PanelContext;
  fallback: number;
  polarity: SliderKind;
  min?: number;
  max?: number;
  step?: number;
  format?: (value: number) => string;
  /** Chuyển thẳng cho `Slider`. Chỉ truyền khi trục của thanh THẬT SỰ có màu. */
  ramp?: readonly string[];
  /** Bật thước răng cưa kiểu Apple thay track+núm. CHỈ White Balance và Color Grading dùng. */
  ruler?: boolean;
}

/**
 * Một hàng thanh trượt — nhãn, ô số gõ được, track.
 *
 * Bản sao hành vi của `SliderRow` trong `Group.tsx`: cùng ba pha (kéo → `drag`, nhả →
 * `commit`, gõ số → `commit`), cùng double-click-về-mặc-định. Hai thứ này PHẢI giống nhau,
 * vì một panel mà 14 thanh gõ được số còn 24 thanh thì không là một panel hỏng.
 */
function ValueSlider({ label: rawLabel, title: rawTitle, path, ctx, fallback, polarity, min, max, step, format, ramp, ruler }: ValueSliderProps) {
  /* ColorPanel tự vẽ hàng của mình (không đi qua `Group.tsx`), nên nó phải tự dịch. Dịch ở ĐÂY
     — một chỗ — thay vì ở 40 chỗ gọi. */
  const t = useT();
  const label = t(rawLabel);
  const title = rawTitle ? t(rawTitle) : undefined;
  const disabled = ctx.disabled ?? false;
  const stored = numberAt(ctx.get, path, fallback);
  const { value, setLocal, dragging } = useDragValue(stored);
  const [draft, setDraft] = React.useState<string | null>(null);

  const lo = min ?? (polarity === 'bipolar' ? -100 : 0);
  const hi = max ?? 100;
  /* HM-RT-15 pha 2b — cùng hợp đồng ô «—» với `SliderRow` (xem `oLech.ts`). */
  const lech = ctx.nhom?.lech(path) ?? false;
  const readout = lech ? O_LECH : format ? format(value) : polarity === 'bipolar' && value > 0 ? `+${value}` : String(value);

  const commitDraft = () => {
    if (draft === null) return;
    const parsed = Number.parseFloat(draft.replace(',', '.'));
    setDraft(null);
    if (!Number.isFinite(parsed)) return;
    setLocal(null);
    ctx.set(path, Math.min(hi, Math.max(lo, parsed)), 'commit', 'gan');
  };
  const moGo = () => setDraft(lech ? '' : String(value));

  return (
    /* `data-param`: địa chỉ ỔN ĐỊNH của thanh cho thước đo native (`?kichban=rthieusuat`) — không đổi hành vi. */
    <div className="w-full" data-param={path}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className={cn('min-w-0 truncate text-body text-ink', disabled && 'opacity-50')} title={title}>
          {label}
        </span>

        {draft === null ? (
          <span
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-label={t('Edit {label}', { label })}
            title={lech && ctx.nhom ? cauGiaiLech(t, ctx.nhom.soAnh) : t('Click to type an exact value')}
            data-lech={lech ? '' : undefined}
            onClick={() => !disabled && moGo()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                if (!disabled) moGo();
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
            {readout}
          </span>
        ) : (
          <input
            autoFocus
            value={draft}
            inputMode="decimal"
            placeholder={lech ? O_LECH : undefined}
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

      {/* HAI BỘ ÁO, MỘT CÔNG TẮC. Bản đầu thay thước Apple cho CẢ tab và người dùng kéo lại:
          "quay lại UI cũ tất cả, tôi chỉ muốn white balance và color grading dùng thanh răng
          cưa thôi" — thước là điểm nhấn cho hai nhóm biểu diễn MÀU, không phải đồng phục. Mặc
          định vẫn là track+núm quen thuộc của cả app. */}
      {ruler ? (
        <RulerStrip
          value={value}
          lo={lo}
          hi={hi}
          step={step ?? 1}
          origin={fallback}
          disabled={disabled}
          label={label}
          title={title}
          ramp={ramp}
          onStart={() => {
            dragging.current = true;
          }}
          onDrag={(next) => {
            setLocal(next);
            ctx.set(path, next, 'drag');
          }}
          onCommit={(next) => {
            dragging.current = false;
            setLocal(null);
            ctx.set(path, next, 'commit');
          }}
          onReset={() => {
            dragging.current = false;
            setLocal(null);
            if (value !== fallback || lech) ctx.set(path, fallback, 'commit', 'gan');
          }}
        />
      ) : (
        <Slider
          kind={polarity}
          value={value}
          min={min}
          max={max}
          step={step}
          ramp={ramp}
          hideValue
          disabled={disabled}
          aria-label={label}
          title={title}
          onPointerDown={() => {
            dragging.current = true;
          }}
          onChange={(next) => {
            setLocal(next);
            ctx.set(path, next, 'drag');
          }}
          onCommit={(next) => {
            dragging.current = false;
            setLocal(null);
            ctx.set(path, next, 'commit');
          }}
          onDoubleClick={() => {
            dragging.current = false;
            setLocal(null);
            ctx.set(path, fallback, 'commit', 'gan');
          }}
        />
      )}
    </div>
  );
}

/**
 * Một ô của hàng bánh xe grading — đọc/ghi đúng ba trường `grading.<zone>.{hue,sat,lum}`.
 *
 * Chỉ ghi trường THẬT SỰ đổi: bánh xe trả về cả ba mỗi lần gọi, mà ghi cả ba ở phase `commit`
 * là ba bước undo cho một cú nhả chuột. Reset cùng kỷ luật ấy — bánh chưa ai đụng thì reset
 * tốn 0 lệnh `set`, tức 0 lượt POST /preview.
 */
function GradeWheel({ zone, label, ctx }: { zone: GradeZone; label: string; ctx: PanelContext }) {
  const t = useT();
  const base = `grading.${zone}`;
  /** Cú kéo này đã ghi pha 'drag' lần nào chưa — xem ghi chú ở `onChange`. */
  const daKeo = React.useRef(false);
  return (
    <ColorWheel
      compact
      size={GRADE_WHEEL_MAX_PX}
      hue={numberAt(ctx.get, `${base}.hue`, 0)}
      sat={numberAt(ctx.get, `${base}.sat`, 0)}
      lum={numberAt(ctx.get, `${base}.lum`, 0)}
      disabled={ctx.disabled}
      label={t(label)}
      onChange={(next, phase) => {
        /* MỘT CÚ KÉO PHẢI KẾT BẰNG MỘT `commit` (soát 17/09). Bộ lọc «chỉ ghi trường đã đổi» bên dưới
           nuốt mất commit của ca THƯỜNG GẶP NHẤT: lúc nhả chuột, `next` trùng đúng giá trị mà bước
           'drag' cuối vừa ghi ⇒ ba phép so đều bằng ⇒ KHÔNG `ctx.set(…, 'commit')` nào được gọi. Hệ
           quả: không có bước undo, `dragBase` của store treo lại, và từ khi kéo màu đi đường khối
           LUT thì không ai xin khung nét. `ColorWheel` đã tự né đúng bẫy này (`gestureStart`); ở đây
           nó bị dựng lại một tầng phía trên. */
        let daGhi = false;
        const ghi = (truong: 'hue' | 'sat' | 'lum'): void => {
          if (numberAt(ctx.get, `${base}.${truong}`, 0) === next[truong]) return;
          ctx.set(`${base}.${truong}`, next[truong], phase);
          daGhi = true;
        };
        ghi('hue'); ghi('sat'); ghi('lum');
        if (phase === 'drag') { if (daGhi) daKeo.current = true; return; }
        if (!daGhi && daKeo.current) ctx.set(`${base}.hue`, next.hue, 'commit');
        daKeo.current = false;
      }}
      onReset={() => {
        for (const field of GRADE_FIELDS) {
          const path = `${base}.${field.key}`;
          if (numberAt(ctx.get, path, 0) !== 0) ctx.set(path, 0, 'commit');
        }
      }}
    />
  );
}

/**
 * BỘ CHỌN DẢI — một dải là một MÀU, không phải một chữ.
 *
 * ==========================================================================================
 * NÓ LÀ `SegmentedControl`, DỰNG LẠI TẠI CHỖ — CÙNG HÌNH HỌC, CÙNG CÁCH BÁO "ĐANG CHỌN"
 * ==========================================================================================
 * Rãnh `sunken` cao 32px, đệm 2px, đoạn 28px bo 10px (12 − 2, đúng phương trình bán kính mà
 * `SegmentedControl.tsx` giải thích), đoạn đang chọn lấy THẲNG chuỗi `LOP_DOAN_CHON` xuất ra từ
 * chính primitive ấy. Không một con số nào mới, không một cách báo trạng thái nào mới — và từ
 * 05/09 thì cũng không còn một CHUỖI nào chép tay: đợt ấy đổi «đang chọn» từ nổi lên sang lún
 * xuống, và một bản chép tay là một chỗ chắc chắn quên đổi theo.
 *
 * Dựng lại chứ không gọi thẳng primitive vì MỘT lý do đo được: đoạn của nó mang `px-2.5`, tức
 * 20px đệm ngang không tắt được. Chín dải Selective Color với chấm 16px vì thế cần tối thiểu
 * 9×36 + 8×2 + 4 = 344px, còn cột tham số chỉ có 320px sau `px-5` — rãnh sẽ TRÀN NGANG và kéo
 * theo một thanh cuộn ngang cho cả panel. Bỏ đệm ngang đi (chấm tự căn giữa `flex-1`) thì bề
 * rộng tối thiểu còn 9×16 + 8×2 + 4 = 164px, tức là vẫn nguyên vẹn ở panel hẹp nhất mà trần
 * 40% của `Shell` có thể tạo ra (169px ở cửa sổ 447px).
 *
 * Cũng vì thế mà không dùng `ChipTabs`: chế độ chỉ-hình của nó khoá cứng ô 32px + khe 6px, nên
 * chín dải cần 336px và nó XUỐNG DÒNG 8 + 1 — một ô lẻ loi ở hàng dưới đọc ra như một lỗi.
 *
 * ==========================================================================================
 * VÌ SAO "ĐANG CHỌN" KHÔNG THỂ BÁO BẰNG MÀU Ở ĐÂY
 * ==========================================================================================
 * `Chip` báo chọn bằng nền `brand-tint`, và với chip CHỮ thì đủ vì chữ đổi luôn sang
 * `brand-ink` (#175cd3). Với ô chỉ-màu thì KHÔNG đủ: ở theme sáng `sunken` là #f2f4f7 còn
 * `brand-tint` là #eff8ff — lệch 3/255 ở kênh đỏ, mắt không thấy. Nên ô đang chọn báo bằng ĐỘ
 * SÂU: `bg-pressed` (#eaecf0 trên rãnh #f2f4f7 ở nền sáng, #31313b trên #26262f ở nền tối) cộng
 * cái vòng `inset` 1px của `shadow-recessed`, tức một CẠNH — thứ đọc được cả trong ảnh xám và
 * không phụ thuộc vào việc người dùng phân biệt được màu hay không. Trước 05/09 dấu hiệu ấy là
 * nền TRẮNG nổi lên; đợt 1.7 lật nó xuống cho khớp cả app, cạnh vẫn còn nguyên.
 *
 * ARIA sao y `SegmentedControl`: nút thường + `aria-pressed`, KHÔNG phải radiogroup — lý do
 * nằm trong chính file đó (radiogroup nợ người dùng phím mũi tên lăn tiêu điểm, và tự nghĩ ra
 * hành vi bàn phím không phải việc của một control như thế này). `aria-label` là TÊN DẢI: một
 * ô màu không tự nói ra tên của nó, và với người mù màu thì nó không nói gì cả — nên tên dải
 * đang chọn còn được viết thành chữ ngay trên hàng ô.
 */
function BandSwatches<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string; swatch: string; title?: string }>;
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const current = options.find((option) => option.value === value);

  return (
    <div className="w-full">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="shrink-0 text-label-xs text-ink-soft uppercase">{t(label)}</span>
        <span className={cn('truncate text-label-xs text-ink uppercase', disabled && 'opacity-50')}>
          {current ? t(current.label) : null}
        </span>
      </div>

      <div
        role="group"
        aria-label={t(label)}
        className="flex h-control-md w-full items-center gap-0.5 rounded-control bg-sunken p-0.5"
      >
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              aria-label={t(option.label)}
              title={t(option.title ?? option.label)}
              disabled={disabled}
              onClick={() => onChange(option.value)}
              className={cn(
                'flex h-control-sm min-w-0 flex-1 items-center justify-center rounded-chip transition-colors',
                'disabled:cursor-not-allowed disabled:opacity-50',
                selected ? LOP_DOAN_CHON : LOP_DOAN_NGHI,
              )}
            >
              {/* Viền hairline vì ô màu là một MẪU, và một mẫu chỉ đọc được khi có cạnh: ba dải
                  trung tính của Selective Color là trắng 96% / xám 62% / đen 14%, và cái đầu
                  tiên biến mất hoàn toàn trên `surface` nếu không kẻ cạnh. `shrink-0` giữ chấm
                  tròn đúng 16px cả khi rãnh bị bóp — méo một ô màu là nói dối về màu đó. */}
              <span
                aria-hidden="true"
                className="size-4 shrink-0 rounded-full border border-hairline"
                style={{ background: option.swatch }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Nhãn caps + `SegmentedControl`, y như `ChoiceRow` của Group.tsx. */
function ChoiceField<T extends string>({
  label,
  title,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  title?: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string; title?: string }>;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const t = useT();
  return (
    <div className="w-full">
      <div className="mb-1.5 text-label-xs text-ink-soft uppercase" title={title ? t(title) : undefined}>
        {t(label)}
      </div>
      <SegmentedControl
        fullWidth
        options={options.map((option) => ({
          ...option,
          label: t(option.label),
          title: option.title ? t(option.title) : undefined,
          disabled,
        }))}
        value={value}
        onChange={onChange}
      />
    </div>
  );
}

/* `Section` — vỏ nhóm dùng chung, nay ở `Group.tsx` (04/09): trước đây file này giữ một BẢN SAO
   của header nhóm (chevron + Mắt/Đặt lại/Cọ) chỉ để thân nhóm là JSX tự vẽ thay vì bảng hàng.
   `color.wb` là ngoại lệ đã biết và KHÔNG phải một khoá thật của `RetouchParams`: nó là id cũ của
   nhóm White Balance, giữ nguyên để trạng thái gập/ẩn vẫn khớp `openGroups` cũ. */
/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỌC / GHI ĐƯỜNG CONG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * `SetParam` khai `ParamValue = number | boolean | string`, còn `CurveParams` giữ `number[]`.
 *
 * Ép kiểu ở ĐÚNG một chỗ này thay vì rải `as any` khắp nơi. `writeParam()` không nhìn vào kiểu
 * giá trị nên đường chạy thật đã đúng ngay hôm nay; cái thiếu chỉ là dòng khai báo bên
 * `types.ts` — xem `needsFromOwner`.
 */
type SetArray = (path: string, value: number[], phase: ParamPhase) => void;

function readCurve(ctx: PanelContext, channel: CurveChannel): number[] {
  const raw = ctx.get(`curve.${channel}`) as unknown;
  return Array.isArray(raw) && raw.length >= 4 ? (raw as number[]) : [...CURVE_IDENTITY];
}

function writeCurve(set: SetParam, channel: CurveChannel, points: number[], phase: ParamPhase): void {
  (set as unknown as SetArray)(`curve.${channel}`, points, phase);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PANEL
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface ColorPanelProps extends PanelProps {
  /** `photo.afterUrl` — biểu đồ đọc pixel từ đúng cái ảnh đang hiện, không phải từ file gốc. */
  src?: string | null;
  /**
   * `photo.analysis` NGUYÊN KHỐI. Chỉ chảy thẳng xuống `Histogram`, panel không đọc gì từ nó.
   *
   * Không truyền cũng chạy: hàng thông số chụp biến mất, biểu đồ và mọi thanh trượt không đổi.
   * Đó là chủ ý — `App.tsx` không thuộc quyền sửa của file này, nên panel phải đúng cả trước
   * lẫn sau khi chủ file đó nối dây (xem `needsFromOwner`).
   *
   * Kiểu lỏng `Record<string, unknown>` là để `analysis={analysis}` bên `App.tsx` KHÔNG cần một
   * phép ép kiểu nào: `Analysis` khai `[extra: string]: unknown`, nên `exif` bên đó vốn đã là
   * `unknown` rồi. Việc kiểm từng trường nằm trong `Histogram.tsx`.
   */
  analysis?: Record<string, unknown> | null;
}

/**
 * Thân của mục Curves — TÁCH RA CHỈ ĐỂ HOÃN MỘT HOOK, và đó là cả lý do nó tồn tại.
 *
 * `useImageHistogram(src)` giải mã lại tấm JPEG preview, dựng một canvas thứ hai và gọi
 * `getImageData` — ở mẫu 320px là ~68 nghìn pixel (`CurveEditor.tsx`, `SAMPLE_WIDTH`). Nó phụ
 * thuộc `[src]`, mà `src` là `photo.afterUrl` — ĐỔI MỖI KHUNG `/preview`, 6–13 lần mỗi giây
 * trong lúc kéo slider. Trước đây hook được gọi thẳng trong thân `ColorPanel`, nên nó trả cái
 * giá đó kể cả khi mục Curves đang gập và không ai nhìn ô vẽ. Toàn bộ công việc đó là rác.
 *
 * `Section` render `{open ? <div>{children}</div> : null}`, nên element con được TẠO nhưng
 * không MOUNT khi gập; hook nằm trong một component chỉ mount cùng children thì không chạy.
 * Đưa lời gọi hook xuống đây là cách rẻ nhất để nó tôn trọng trạng thái gập — không cần cờ,
 * không cần điều kiện, và không vi phạm luật thứ tự hook.
 *
 * ⚠ TỪ 01/08 CURVES MỞ SẴN, nên ở trạng thái mặc định phép hoãn này KHÔNG tiết kiệm gì nữa: nó
 * chỉ còn trả công khi người dùng tự gập Curves lại. Đó là cái giá của lệnh "sáu nhóm mở sẵn",
 * ghi ra để lần sau ai đo thấy hai lượt giải mã mỗi khung thì biết cái thứ hai từ đâu ra —
 * `Histogram` ở đỉnh panel luôn hiện nên nó vốn đã có một lượt của riêng mình. Component này
 * VẪN GIỮ, vì nó là thứ duy nhất làm cho việc gập Curves có tác dụng.
 *
 * Đánh đổi: lần đầu mở Curves, nền biểu đồ trống trong đúng một lượt giải mã (~10–20 ms). Nó
 * vốn đã cư xử như vậy mỗi lần đổi ảnh.
 */
/** Đọc nhóm Levels THÔ qua `get` (bộ chung + `channel` + ba bộ kênh) — rồi `chuanHoaLevels` đưa về dạng chuẩn. */
function docLevelsTho(get: GetParam): Partial<LevelsParams> {
  const bo = (tien: string) => Object.fromEntries(LEVELS_TRUONG.map((f) => [f, get(`${tien}${f}`)])) as Partial<LevelsKenh>;
  return {
    ...bo('levels.'),
    channel: get('levels.channel') as LevelsParams['channel'],
    r: bo('levels.r.') as LevelsKenh,
    g: bo('levels.g.') as LevelsKenh,
    b: bo('levels.b.') as LevelsKenh,
  };
}

/** Giá trị của một đường `levels.*` trên nhóm ĐÃ chuẩn hoá. */
function docTheoDuong(lv: Partial<LevelsParams>, path: string): ParamValue | undefined {
  let node: unknown = lv;
  for (const k of path.slice('levels.'.length).split('.')) {
    if (node == null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[k];
  }
  return node as ParamValue | undefined;
}

const KENH_LEVELS_OPTIONS: ReadonlyArray<{ value: KenhLevels; label: React.ReactNode; title: string }> = [
  { value: 'rgb', label: 'RGB', title: 'All three at once — brightness and contrast' },
  { value: 'r', label: channelLabel('R', CHANNEL_DOT.r), title: 'The red channel’s own set — applied before RGB' },
  { value: 'g', label: channelLabel('G', CHANNEL_DOT.g), title: 'The green channel’s own set — applied before RGB' },
  { value: 'b', label: channelLabel('B', CHANNEL_DOT.b), title: 'The blue channel’s own set — applied before RGB' },
];

/**
 * NHÓM LEVELS — bốn bộ xếp chồng (HM-RT-11) + tự cân / ba ống hút (HM-RT-10/11). Bộ chọn kênh là TRẠNG THÁI PHIÊN
 * (`useToolStore.levelsKenh`), không phải tham số: «R» hiện và sửa bộ riêng của kênh đỏ, như ô Channel của Photoshop.
 * Panel đọc nhóm ở DẠNG CHUẨN (`chuanHoaLevels` — bộ cũ `channel` = r/g/b hiện ở đúng bộ kênh); mọi lần ghi đi qua
 * `ctx.set` → `writeParam`, nơi dạng cũ được đổi dạng trước khi ghi (không đổi pixel).
 */
function LevelsSection({ ctx }: { ctx: PanelContext }) {
  const t = useT();
  const kenh = useToolStore((x) => x.levelsKenh);
  const setKenh = useToolStore((x) => x.setLevelsKenh);
  const lv = chuanHoaLevels(docLevelsTho(ctx.get));
  const get: GetParam = (path) => (path.startsWith('levels.') ? docTheoDuong(lv, path) : ctx.get(path));
  const ctxLv: PanelContext = { ...ctx, get };
  const daChinh = kenhDaChinh(lv);
  const tatCaMacDinh = (): Array<[string, ParamValue]> => [
    ...KENH_LEVELS.flatMap((k) => LEVELS_THANH.map((row) => [duongLevels(k, row.truong), row.default] as [string, ParamValue])),
  ];
  return (
    <Section
      id="levels"
      title="Levels"
      defaultOpen={false}
      ctx={ctx}
      onReset={() => {
        for (const [path, value] of tatCaMacDinh()) {
          if (get(path) !== value) ctx.set(path, value, 'commit');
        }
        if (ctx.get('levels.channel') !== 'rgb') ctx.set('levels.channel', 'rgb', 'commit');
      }}
      /* Ba ống hút đen · xám · trắng (HM-RT-11) — icon cạnh nút Đặt lại, cùng khuôn ống hút WB / nút kéo trên ảnh. */
      actions={<LevelsOngHutCum disabled={ctx.disabled} />}
    >
      <TatBar nhom="levels" />
      <LevelsLoiNhan />
      <LevelsTuDongHang disabled={ctx.disabled} />
      <div className="w-full">
        <div className="mb-1.5 text-label-xs text-ink-soft uppercase"
          title={t('Which set the sliders below edit — RGB for all three channels, or one channel’s own set')}>
          {t('Channel')}
        </div>
        <SegmentedControl
          fullWidth
          value={kenh}
          onChange={setKenh}
          options={KENH_LEVELS_OPTIONS.map((o) => ({
            value: o.value,
            label: typeof o.label === 'string' ? t(o.label) : o.label,
            title: t(o.title),
            disabled: ctx.disabled,
          }))}
        />
        {/* Bộ kênh đã chạm ⇒ nói ra: «Tự động · Màu» và ống hút ghi vào bộ R/G/B, và đứng ở ô RGB thì năm thanh vẫn
            ở mặc định — không dòng này là một cú bấm trông như không làm gì. */}
        {daChinh.length > 0 ? (
          <div className="mt-1 text-caption text-ink-mute" data-levels-kenh-chinh={daChinh.join('')}>
            {t('Own set on: {list}', { list: daChinh.map((k) => k.toUpperCase()).join(' · ') })}
          </div>
        ) : null}
      </div>
      {/* Hai nhánh đường VIẾT THẲNG (không qua `duongLevels`): bảng «thanh cộng được» (`sinh-thanh-cong.ts`) đọc
          đường + dải từ chính dòng này — `levels.*` cho bộ chung, `levels.<kênh>.*` trải trên ba bộ kênh. */}
      {LEVELS_THANH.map((row) => (kenh === 'rgb' ? (
        <ValueSlider
          key={`rgb.${row.truong}`}
          label={row.label}
          title={row.title}
          path={`levels.${row.truong}`}
          ctx={ctxLv}
          fallback={row.default}
          polarity="unipolar"
          min={row.min}
          max={row.max}
          step={row.step}
          format={row.format}
        />
      ) : (
        <ValueSlider
          key={`${kenh}.${row.truong}`}
          label={row.label}
          title={row.title}
          path={`levels.${kenh}.${row.truong}`}
          ctx={ctxLv}
          fallback={row.default}
          polarity="unipolar"
          min={row.min}
          max={row.max}
          step={row.step}
          format={row.format}
        />
      )))}
    </Section>
  );
}

function CurvesBody({ src, ctx, channel, onChannelChange }: {
  src: string | null | undefined;
  ctx: PanelContext;
  channel: CurveChannel;
  onChannelChange: (next: CurveChannel) => void;
}) {
  const bins = useImageHistogram(src);
  /* Chấm «kéo trên ảnh» (HM-RT-09): chỉ khi đang cầm TAT ở nhóm này và mẫu thuộc ảnh đang mở. Đăng ký Ở ĐÂY,
     không ở `ColorPanel`: mẫu đổi ~20 lần/giây khi rê, chỉ ô đường cong cần vẽ lại. */
  const mau = useToolStore((x) => (x.tat === 'curve' ? x.tatMau : null));
  const photoId = useStore((x) => x.photoId);
  const kq = mau && mau.photoId === photoId && mau.kq?.ok ? mau.kq : null;
  const diemTat = React.useMemo(
    () => (kq ? { x: xTrenCong(kq, channel), vach: kq.truocCurve.rgb } : null),
    [kq, channel],
  );
  return (
    <CurveEditor
      channel={channel}
      onChannelChange={onChannelChange}
      value={readCurve(ctx, channel)}
      histogram={bins}
      diemTat={diemTat}
      disabled={ctx.disabled}
      onChange={(points, phase) => writeCurve(ctx.set, channel, points, phase)}
      onResetChannel={() => writeCurve(ctx.set, channel, [...CURVE_IDENTITY], 'commit')}
    />
  );
}


export function ColorPanel({ src, analysis, className, ...ctx }: ColorPanelProps) {
  const t = useT();
  /* Kênh đường cong + dải HSL đang hiện: dời vào `useToolStore` (HM-RT-09) — công cụ kéo trên ảnh ĐỌC kênh và
     GHI dải; một chỗ, không bản sao. Vẫn là trạng thái phiên: không undo, không preset. */
  const curveChannel = useToolStore((x) => x.curveKenh);
  const setCurveChannel = useToolStore((x) => x.setCurveKenh);
  const hslBand = useToolStore((x) => x.hslDai);
  const setHslBand = useToolStore((x) => x.setHslDai);
  const [selectiveBand, setSelectiveBand] = React.useState<SelectiveBandId>('reds');

  /* Lý do panel này đụng vào store nằm ở chỗ import. Selector trả về đúng MỘT hàm ổn định
     (zustand giữ nguyên tham chiếu action giữa các lần set) nên không kéo theo render nào
     khi state của store đổi. */
  const autoColor = useStore((x) => x.applySuggestedColor);

  /* Tâm của dải HSL đang chọn — nguồn của cả ba dải màu bên dưới. `?? 0` chỉ là chốt kiểu:
     `hslBand` là `keyof HSLParams` nên `find` không thể trượt. */
  const hslHue = HSL_BANDS.find((band) => band.value === hslBand)?.hue ?? 0;

  const selectiveMode = (ctx.get('selective.mode') as string) === 'absolute' ? 'absolute' : 'relative';
  /* Giá trị lạ (preset sửa tay) ⇒ đoạn đầu, đúng như engine đọc (`tonecurve.curve_mode`). */
  const curveModeRaw = ctx.get('curve.mode') as string;
  const curveMode: CurveMode = (CURVE_MODES as readonly string[]).includes(curveModeRaw)
    ? (curveModeRaw as CurveMode) : CURVE_MODES[0];

  /* Cờ `nrWavelet` (HM-RT-22) — hỏi MỘT lần lúc panel mount, cùng lệ `regionXray` của ReshapePanel: engine
     đổi bản là app khởi động lại phiên. `engineFeatures()` trả `[]` cho mọi thất bại ⇒ hai hàng giấu. */
  const [nrWavelet, setNrWavelet] = React.useState(false);
  /* Cờ `defringe` (HM-RT-23) — khử viền màu tím/lục quanh mép tương phản cao, bảo vệ da và môi. */
  const [coDefringe, setCoDefringe] = React.useState(false);
  /* Cờ `hoanThienMuon` (HM-RT-05) — cùng lượt hỏi: engine cũ không biết nhóm `bw` ⇒ nhóm Đen trắng GIẤU. */
  const [coBw, setCoBw] = React.useState(false);
  /* Cờ `toneLocal` (HM-RT-07) — cùng lượt hỏi, cùng luật GIẤU (engine cũ ⇒ bảy thanh câm). */
  const [toneLocal, setToneLocal] = React.useState(false);
  /* Cờ `localAdj` (HM-RT-08) — cùng lượt hỏi, cùng luật GIẤU (engine cũ ⇒ lớp câm). */
  const [localAdj, setLocalAdj] = React.useState(false);
  /* Cờ `sharpenRld` (HM-RT-20) — cùng lượt hỏi, cùng luật GIẤU (engine cũ ⇒ ba núm làm nét câm). */
  const [sharpenRld, setSharpenRld] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    void engineFeatures().then((features) => {
      if (!live) return;
      setNrWavelet(features.includes(NR_WAVELET_FEATURE));
      setCoDefringe(features.includes(DEFRINGE_FEATURE));
      setToneLocal(features.includes(TONE_LOCAL_FEATURE));
      setLocalAdj(features.includes(LOCAL_ADJ_FEATURE));
      setSharpenRld(features.includes(SHARPEN_RLD_FEATURE));
      setCoBw(features.includes(HOAN_THIEN_MUON_FEATURE));
    });
    return () => {
      live = false;
    };
  }, []);

  /* Reset chỉ ghi những trường ĐANG KHÁC mặc định. 24 lệnh `set` liên tiếp là 24 lượt
     `requestPreview()` cho một cú bấm; ở đây một nhóm chưa ai đụng tới thì reset tốn 0 lệnh. */
  const resetPaths = (defaults: ReadonlyArray<[string, ParamValue]>) => {
    /* HM-RT-15 pha 2b: về mặc định là `'gan'`; thanh «—» mà ảnh đang mở đã ở mặc định vẫn phải
       ghi (các ảnh kia chưa ở đó). Chế độ tắt ⇒ `nhom` vắng ⇒ đúng điều kiện cũ. */
    for (const [path, value] of defaults) {
      if (ctx.get(path) !== value || ctx.nhom?.lech(path)) ctx.set(path, value, 'commit', 'gan');
    }
  };

  /* Toàn bộ nhóm grading — 4 bánh × 3 trường + Blending + Balance. Dùng chung cho nút ↺ trên
     đầu nhóm và nút RESET cuối nhóm: hai cái nút, MỘT định nghĩa "mặc định là gì". */
  const resetGrading = () =>
    resetPaths([
      ...GRADE_ZONES.flatMap((z) =>
        GRADE_FIELDS.map((f) => [`grading.${z.value}.${f.key}`, 0] as [string, ParamValue]),
      ),
      ['grading.blending', 50],
      ['grading.balance', 0],
    ]);

  return (
    <div className={className}>
      {/*
        BIỂU ĐỒ DÍNH ĐỈNH PANEL.

        Không cần một `ref` hay một hook nào: ô cuộn thật là `overflow-y-auto` của `App.tsx`,
        và `position: sticky` bám vào tổ tiên cuộn gần nhất — tức đúng ô đó. Ba điều kiện phải
        giữ, nếu mất một là nó lặng lẽ hết dính:
          · `bg-surface` — nền ĐỤC, cùng màu panel. Thiếu nó thì các nhóm trượt qua bên dưới
            vẫn nhìn thấy xuyên qua, và chữ chồng lên chữ.
          · `z-10` — thanh trượt và chip bên dưới nằm sau nó trong thứ tự tài liệu, nên không có
            z thì chúng vẽ ĐÈ lên biểu đồ.
          · không được có `overflow: hidden` trên bất kỳ tổ tiên nào giữa đây và ô cuộn.
        `Divider` nằm TRONG khối dính, nên biểu đồ luôn có một cạnh dưới rõ ràng chứ không phải
        chỉ có khi cuộn.
      */}
      <div className="sticky top-0 z-10 bg-surface pb-3">
        <Histogram src={src} analysis={analysis} />
        <Divider className="mt-3" />
      </div>

      <div className="flex flex-col gap-4">
        {/* ── WHITE BALANCE ──────────────────────────────────────────────────────────────── */}
        <Section
          id={WB_ID}
          title={WB_GROUP.title}
          defaultOpen={WB_GROUP.defaultOpen}
          ctx={ctx}
          onReset={() => resetPaths(defaultsOf(WB_GROUP.rows))}
          /* Ống hút WB (HM-RT-01) — icon cạnh nút Đặt lại, ngay trên hai thanh nó ghi vào. */
          actions={<OngHutWbButton disabled={ctx.disabled} />}
        >
          <OngHutWbBar disabled={ctx.disabled} />
          {WB_GROUP.rows.map((row) =>
            row.kind === 'slider' ? (
              <ValueSlider
                key={row.path}
                label={row.label}
                title={row.title}
                path={row.path}
                ctx={ctx}
                fallback={row.default}
                polarity={row.polarity}
                ramp={WB_RAMPS[row.path]}
                ruler
              />
            ) : null,
          )}
        </Section>

        <Divider />

        <GroupList groups={toneLocal ? TONE_GROUPS_TONG_CUC_BO : TONE_GROUPS} ctx={ctx} />

        <Divider />

        {/* ── LEVELS (HM-RT-11: bốn bộ xếp chồng — rời `TONE_GROUPS`, cùng chỗ cũ: cuối cụm tông, trước Curves) ── */}
        <LevelsSection ctx={ctx} />

        <Divider />
        {/* ── CHỈNH CỤC BỘ (HM-RT-08): gradient / tròn, mỗi lớp bộ thanh riêng — ngay sau nhóm tông. ── */}
        {localAdj ? (
          <>
            <GroupList groups={[CHINH_CUC_BO_GROUP]} ctx={ctx} />
            <Divider />
          </>
        ) : null}

        {/* ── CURVES ─────────────────────────────────────────────────────────────────────── */}
        {/* MỞ (lệnh 01/08). Giá phải trả là có thật và đo được — xem `CurvesBody`: ô vẽ mở
            nghĩa là `useImageHistogram` giải mã thêm MỘT lần cho mỗi khung `/preview`, song
            song với lần giải mã mà `Histogram` ở đỉnh panel vốn đã làm. */}
        <Section
          id="curve"
          title="Curves"
          defaultOpen={true}
          ctx={ctx}
          onReset={() => {
            for (const channel of CURVE_CHANNELS) {
              if (!isIdentityCurve(readCurve(ctx, channel))) {
                writeCurve(ctx.set, channel, [...CURVE_IDENTITY], 'commit');
              }
            }
            /* Chế độ nằm trong nhóm này nên ↺ trả nó về mặc định cùng bốn đường (ghi chỉ khi đang khác). */
            resetPaths([['curve.mode', CURVE_MODES[0]]]);
          }}
          /* Kéo trực tiếp trên ảnh (HM-RT-09) — icon cạnh nút Đặt lại, cùng khuôn ống hút WB. */
          actions={<TatButton nhom="curve" disabled={ctx.disabled} />}
        >
          <TatBar nhom="curve" />
          <CurvesBody
            src={src}
            ctx={ctx}
            channel={curveChannel}
            onChannelChange={setCurveChannel}
          />
          {/* Chế độ áp (HM-RT-04) nằm CUỐI, cùng lý do chế độ của Selective Color: nó áp cho đường RGB và bốn
              thanh Parametric Curve, không cho kênh đang xem — đặt trên hàng RGB/R/G/B thì đọc ra như thuộc tính
              của kênh. Đổi chế độ = một bước undo (`commit`), không kéo. */}
          <ChoiceField
            label="Mode"
            title="How the RGB curve and the Parametric Curve bend colour. The R, G and B curves always work channel by channel."
            value={curveMode}
            disabled={ctx.disabled}
            options={CURVE_MODES.map((m) => ({ value: m, ...CURVE_MODE_LABEL[m] }))}
            onChange={(next) => ctx.set('curve.mode', next, 'commit')}
          />
          {/* Khớp tông theo ảnh mẫu (HM-RT-18) — máy ghi đúng hai trường của hai hàng trên (điểm RGB + chế độ). */}
          <KhopTongHang disabled={ctx.disabled} />
        </Section>

        <Divider />

        {/* ── HSL / COLOR MIXER ──────────────────────────────────────────────────────────── */}
        {/* GẬP (lệnh 01/08). Cờ khai TƯỜNG MINH chứ không để trống: `Section` mặc định `true`,
            nên chỗ này trước đây mở sẵn chỉ vì không ai viết gì — đúng loại "mặc định ngầm" mà
            bảng SÁU NHÓM ở đầu file muốn đọc thẳng từ code. */}
        <Section
          id="hsl"
          title="HSL · Color Mixer"
          defaultOpen={false}
          ctx={ctx}
          onReset={() => resetPaths(hslDefaults())}
          actions={<TatButton nhom="hsl" disabled={ctx.disabled} />}
        >
          <TatBar nhom="hsl" nhanDai={HSL_BAND_TAT} />
          <BandSwatches
            label="Band"
            options={HSL_BANDS.map((band) => ({ ...band, swatch: bandSwatch(band.hue) }))}
            value={hslBand}
            disabled={ctx.disabled}
            onChange={setHslBand}
          />
          {HSL_FIELDS.map((field) => (
            <ValueSlider
              key={field.key}
              label={field.label}
              title={field.title}
              path={`hsl.${hslBand}.${field.key}`}
              ctx={ctx}
              fallback={0}
              polarity="bipolar"
              /* Dải màu đổi theo dải ĐANG CHỌN — đó là cả điểm của nó: cùng một thanh
                 Saturation, ở Orange nó chạy xám→cam, ở Blue nó chạy xám→lam. */
              ramp={field.ramp(hslHue)}
            />
          ))}
        </Section>

        <Divider />

        {/* ── SELECTIVE COLOR ────────────────────────────────────────────────────────────── */}
        {/* MỞ (lệnh 01/08). Nhóm này chỉ cao 5 hàng dù có 37 trường — bộ chọn dải nén chín dải
            vào một rãnh 32px — nên mở sẵn tốn ít chỗ hơn hẳn Presence (5 hàng, 13 trường). */}
        <Section
          id="selective"
          title="Selective Color"
          defaultOpen={true}
          ctx={ctx}
          onReset={() => resetPaths(selectiveDefaults())}
        >
          <BandSwatches
            label="Band"
            options={SELECTIVE_BANDS}
            value={selectiveBand}
            disabled={ctx.disabled}
            onChange={setSelectiveBand}
          />
          {SELECTIVE_INKS.map((ink) => (
            <ValueSlider
              key={ink.key}
              label={ink.label}
              title={ink.title}
              path={`selective.${selectiveBand}.${ink.key}`}
              ctx={ctx}
              fallback={0}
              polarity="bipolar"
              /* Bốn dải màu này KHÔNG đổi theo dải đang chọn: mực cyan luôn là trục đỏ↔lam dù
                 đang chỉnh Reds hay Blacks. Đúng như Photoshop vẽ. */
              ramp={INK_RAMPS[ink.key]}
            />
          ))}
          {/* Chế độ nằm CUỐI vì nó áp cho cả chín dải, không riêng dải đang chọn — đặt trên đầu
              thì nó đọc ra như một thuộc tính của dải. */}
          <ChoiceField
            label="Mode"
            title="Relative scales what is already there; Absolute adds a fixed amount. Relative is the gentler of the two."
            value={selectiveMode}
            disabled={ctx.disabled}
            options={[
              { value: 'relative', label: 'Relative' },
              { value: 'absolute', label: 'Absolute' },
            ]}
            onChange={(next) => ctx.set('selective.mode', next, 'commit')}
          />
        </Section>

        <Divider />

        {/* ── COLOR GRADING ──────────────────────────────────────────────────────────────────
            defaultOpen={true}: a collapsed «Phối màu» group made the owner think the feature was
            GONE — a group the owner cannot find is cheaper opened than explained. Curves and
            Selective are in the open list too; see the SIX GROUPS table at the top of the file. */}
        <Section id="grading" title="Color Grading" defaultOpen={true} ctx={ctx} onReset={resetGrading}>
          {/* BA BÁNH NHÌN THẤY CÙNG LÚC, KHÔNG PHẢI MỘT BÁNH + CHIP CHUYỂN VÙNG.
              Bản trước dùng `BandSwatches` chọn vùng rồi hiện MỘT bánh to — đúng khuôn của
              HSL / Selective ở trên, nhưng grading không phải HSL: tám dải HSL là tám việc rời
              nhau, còn ba vùng grading là MỘT việc chung. Cú grade phổ thông nhất — shadow lam,
              highlight hổ phách — là một CẶP đối xứng, phải thấy cả hai đầu cùng lúc mới cân
              được; một bánh + chip giấu hai phần ba trạng thái sau một cú bấm. DaVinci đặt
              Lift / Gamma / Gain cạnh nhau vì đúng lý do đó. Giá phải trả: mỗi đĩa còn ~96px,
              bán kính 48px ≈ 2 bậc sat mỗi pixel — chấp nhận được vì phím mũi tên và Home vẫn
              nguyên trên từng đĩa (xem ghi chú độ chính xác đầu `ColorWheel.tsx`).

              `grid` chứ không phải `flex`: ba cột BẰNG NHAU bất kể bề rộng panel, nên ba bánh
              co cùng nhịp khi Shell bóp cột xuống 169px — flex với ba ô max-width chia phần
              thừa theo nội dung, và bánh có nhãn dài nhất sẽ to hơn hai bánh kia. */}
          {/* BỐN BÁNH MỘT HÀNG — đúng ảnh DaVinci người dùng gửi (Lift · Gamma · Gain ·
              Offset của họ cũng bốn cái nằm ngang). Bản trước xếp 3 + 1: Global rơi xuống hàng
              dưới cạnh hai thanh Blending/Balance, và người dùng chỉ ra ngay là nó không giống
              ảnh mẫu. Bốn ô ở cột 320px là mỗi bánh ~74px — nhỏ, nhưng sắc giờ chỉ nằm ở VÀNH
              nên đĩa nhỏ không còn là mảng màu chói; phím mũi tên và Home vẫn nguyên trên từng
              đĩa cho ai cần độ chính xác từng đơn vị. */}
          {/* 2×2 chứ KHÔNG phải 4 trên một hàng — người dùng kéo thử bản một-hàng và chốt
              "nhìn rất chật chội". Ở lưới 2×2 mỗi bánh được ~150px ô, đĩa 118px: vành sắc dày
              gấp rưỡi, dây răng cưa dài gần gấp đôi — đúng cái "thoáng" mà 74px không có. Giá:
              cao thêm một hàng, và vì nhóm này MỞ SẴN nên khoảng cao đó có mặt ngay khi mở tab
              — đã cân nhắc và chấp nhận ở C.8, giữ nguyên ở lệnh 01/08. */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-2">
            {GRADE_ZONES.map((zone) => (
              /* `t(zone.title)` — cái `<div>` này là một thẻ DOM TRẦN, không phải một component
                 của app, nên không có ai dịch hộ nó. Mọi chỗ khác trong panel đưa chữ qua
                 `ValueSlider` / `BandSwatches` / `ChoiceField` / `GradeWheel`, và cả bốn đều gọi
                 `t()` bên trong — nên bốn tooltip vùng grading là bốn câu DUY NHẤT của tab này
                 đi thẳng ra DOM. Bản dịch của chúng đã nằm trong `i18n.ts` từ lâu và không ai
                 gọi tới: đúng loại lỗi mà kiến trúc "khoá là câu tiếng Anh" không thể tự phát
                 hiện, vì thiếu `t()` trông y hệt như có `t()` mà thiếu bản dịch. */
              <div key={zone.value} title={t(zone.title)} className="min-w-0">
                <GradeWheel zone={zone.value} label={zone.label} ctx={ctx} />
              </div>
            ))}
          </div>

          <Divider className="my-1" />

          {/* Blending / Balance đứng RIÊNG dưới bốn bánh: chúng định hình ranh giới GIỮA ba
              mặt nạ, không thuộc bánh nào — trộn vào hàng bánh là gán chúng cho một vùng. */}
          <ValueSlider
            label="Blending"
            title="How far the three masks overlap. At 0 the zones barely touch; at 100 midtones reach deep into both ends."
            path="grading.blending"
            ctx={ctx}
            fallback={50}
            polarity="unipolar"
            ruler
          />
          <ValueSlider
            label="Balance"
            title="Moves the crossover between Shadows and Highlights. Positive hands more of the frame to Highlights."
            path="grading.balance"
            ctx={ctx}
            fallback={0}
            polarity="bipolar"
            ruler
          />

          {/* Hàng nút cuối nhóm, y bố cục DaVinci. `text-label` đè `text-body-md` của Button —
              hai token cùng scale `text` nên `cn()` trọng tài được, chính `Button.tsx` mời
              cách này — để hai nút mang tính LỆNH đọc tách khỏi các nhãn tham số quanh nó.
              `min-w-0` + span `truncate`: ở panel hẹp nhất (169px) mỗi nút còn ~45px, chữ phải
              cụt chứ không được đẩy panel tràn ngang. */}
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="min-w-0 flex-1 text-label uppercase"
              disabled={ctx.disabled}
              title={t('Measures the photo and sets Temp, Tint and Exposure from it — sliders you have touched are left alone')}
              /* Promise bỏ nổi được: engine không trả lời thì action đã tự lo (dùng bản phân
                 tích cache, hoặc lặng lẽ thôi) — panel không còn gì để làm với lỗi đó. */
              onClick={() => void autoColor()}
            >
              <span className="truncate">{t('Auto Color')}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="min-w-0 flex-1 text-label uppercase"
              disabled={ctx.disabled}
              title={t('Every wheel, plus Blending and Balance, back to default')}
              onClick={() => {
                /* Cùng cặp lệnh với nút ↺ trên đầu nhóm: `resetGrading` ghi từng trường đang
                   lệch (để bản không nối store cũng đúng), `onResetGroup` gộp tất cả thành
                   MỘT bước undo có tên bên store. */
                resetGrading();
                ctx.onResetGroup?.('grading');
              }}
            >
              <span className="truncate">{t('Reset')}</span>
            </Button>
          </div>
        </Section>

        <Divider />

        {/* ── PARAMETRIC CURVE ───────────────────────────────────────────────────────────── */}
        <Section
          id="curve.parametric"
          title="Parametric Curve"
          defaultOpen={false}
          ctx={ctx}
          onReset={() =>
            resetPaths([
              ...PARA_FIELDS.map((f) => [`curve.${f.key}`, 0] as [string, ParamValue]),
              ['curve.split_shadow', 0.25],
              ['curve.split_mid', 0.5],
              ['curve.split_highlight', 0.75],
            ])
          }
        >
          {PARA_FIELDS.map((field) => (
            <ValueSlider
              key={field.key}
              label={field.label}
              title={field.title}
              path={`curve.${field.key}`}
              ctx={ctx}
              fallback={0}
              polarity="bipolar"
            />
          ))}
          <Divider className="my-1" />
          {PARA_SPLITS.map((split, i) => (
            <ValueSlider
              key={split.key}
              label={split.label}
              title="Where this region ends. Dragging two splits together narrows the region instead of strengthening it."
              path={`curve.${split.key}`}
              ctx={ctx}
              fallback={[0.25, 0.5, 0.75][i]}
              polarity="unipolar"
              min={0.02}
              max={0.98}
              step={0.01}
              format={(v) => `${Math.round(v * 100)}%`}
            />
          ))}
        </Section>

        <Divider />

        {/* ── CALIBRATION ────────────────────────────────────────────────────────────────── */}
        <Section
          id="calibration"
          title="Calibration"
          defaultOpen={false}
          ctx={ctx}
          onReset={() =>
            resetPaths([
              ['calibration.shadow_tint', 0],
              ...CAL_PRIMARIES.flatMap((c) => [
                [`calibration.${c.key}_hue`, 0],
                [`calibration.${c.key}_sat`, 0],
              ] as Array<[string, ParamValue]>),
            ])
          }
        >
          <ValueSlider
            label="Shadow Tint"
            title="Green ↔ magenta, in the shadows only. Cuts off well below skin tone — it is not a second White Balance."
            path="calibration.shadow_tint"
            ctx={ctx}
            fallback={0}
            polarity="bipolar"
            ramp={SHADOW_TINT_RAMP}
          />
          {CAL_PRIMARIES.map((c) => (
            <React.Fragment key={c.key}>
              <Divider className="my-1" />
              <ValueSlider
                label={t('{label} · Hue', { label: t(c.label) })}
                title="Rotates this primary ±25° around the grey axis. Neutrals stay put exactly — the matrix is row-normalised."
                path={`calibration.${c.key}_hue`}
                ctx={ctx}
                fallback={0}
                polarity="bipolar"
                ramp={primaryHueRamp(c.hue)}
              />
              <ValueSlider
                label={t('{label} · Saturation', { label: t(c.label) })}
                title="Pushes this primary away from grey, or pulls it in"
                path={`calibration.${c.key}_sat`}
                ctx={ctx}
                fallback={0}
                polarity="bipolar"
                ramp={wheelSatRamp(c.hue)}
              />
            </React.Fragment>
          ))}
        </Section>

        <Divider />

        {/* ── ĐEN TRẮNG (HM-RT-05) — GẬP; engine chạy nó muộn, ngay trước Làm nét. Xem `BW_GROUP`. ── */}
        {coBw ? (
          <>
            <GroupList groups={[BW_GROUP]} ctx={ctx} />
            <Divider />
          </>
        ) : null}

        {/* ── DETAIL: LÀM NÉT · NHIỄU ────────────────────────────────────────────────────── */}
        <GroupList
          groups={((g) => {
            const withFringe = coDefringe
              ? g.map((gr) => (gr.id === 'noise.reduce' ? { ...gr, rows: [...gr.rows, ...DEFRINGE_ROWS] } : gr))
              : g;
            return sharpenRld ? nhomChiTietLamNet(withFringe, ctx.get('sharpen.method') === 'rld') : withFringe;
          })(nrWavelet ? DETAIL_GROUPS_NR_WAVELET : DETAIL_GROUPS)}
          ctx={ctx}
        />

        <Divider />

        <GroupList groups={[VIGNETTE_GROUP]} ctx={ctx} />

        {/* ── XEM THỬ IN (HM-RT-35 / W06) — công cụ SOI, không phải nhóm params: tự ẩn khi engine thiếu cờ `iccDich`. */}
        <SoftProofHang disabled={ctx.disabled} />

        {/* Nhóm "Profile" (chọn file `.cube`) từng đứng ở đây, sau Vignette. Nó đã sang tab LUT
            theo lệnh B.7 — xem ghi chú «NHÓM "Profile" … ĐÃ RỜI KHỎI ĐÂY» sau `TONE_GROUPS`. */}
      </div>
    </div>
  );
}
