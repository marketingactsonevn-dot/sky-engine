/**
 * FACIAL RESHAPE — 49 hàng chạm 70 trường (đếm 23/09), và là section duy nhất chia TAB thay vì
 * cuộn liền.
 *
 * Gần năm mươi hàng trong một cột 360px là 3 mét cuộn. Evoto chia sáu tab, prototype chia sáu tab,
 * và đây là sáu tab đó. Đổi tab là đổi CÁI ĐANG NHÌN, không đụng gì tới giá trị: mọi tham số
 * của các tab khác vẫn nằm nguyên trong preset và vẫn được gửi đi mỗi lần `/preview`.
 *
 * ==========================================================================================
 * ĐỢT 04/08/2026 — BẰNG EVOTO VỀ SỐ THANH Ở BA TAB MÀY · MẮT · MIỆNG
 * ==========================================================================================
 * 38 → 47 hàng: 9 hàng MỚI, 2 hàng chỉ ĐỔI NHÃN, 1 hàng từ `slider` thành `pair`. Engine thêm
 * 21 khoá và bỏ 1; 19 khoá mới nối thẳng vào bảng này, 2 khoá còn lại (`eyeball_size_l/r`) để
 * dành đợt 2 — xem đoạn cuối khối này.
 *
 *   Chân mày  Thickness · Distance · Arch Height, và `brow_height` đổi NHÃN Height → Position.
 *   Mắt       Inner Corner · Outer Corner · Position, và `eye_distance` TÁCH ĐÔI thành một hàng
 *             `pair`. Tách KHÔNG đổi ảnh: thanh chung cũ khai `mirror_pair=True` nên mỗi nửa
 *             vốn đã nhận TRỌN `max_disp` (đo ở +100: nửa `l` 0.02800 IPD, nửa `r` 0.03500) —
 *             kéo hai nửa cùng một số cho đúng ảnh cũ, không phải xấp xỉ.
 *   Miệng     Horizontal · Tilt · M-shaped Lips, và `mouth_position` đổi NHÃN → Vertical.
 *
 * THỨ TỰ HÀNG TRONG BA TAB ĐÓ CHÉP THEO EVOTO, không theo thứ tự khoá của engine: người dùng
 * đang so hai app cạnh nhau, và một thanh nằm sai chỗ là một thanh phải đi tìm. Hệ quả nhìn
 * thấy được: ở tab Mắt, Distance chen vào GIỮA Width và Tilt chứ không nằm cuối như trước.
 *
 * EYEBALL SIZE CHƯA CÓ HÀNG, VÀ ĐÓ LÀ CỐ Ý — không phải bỏ sót. `eyeball_size_l/r` đã nằm sẵn
 * trong `TEMPLATE.reshape` để preset khỏi phải di trú hai lần, nhưng chưa lên bảng: chưa có
 * `protect.IRIS_SCALES` thì `keep_for()` nhân `_ramp(d_iris, 0, fh)` — đo được ĐÚNG 0.0000 bên
 * trong mống mắt — nên thanh ấy kéo hết cỡ mà ảnh không đổi một pixel, im lặng, không lỗi nào.
 * Một thanh chết trên bảng tệ hơn một thanh chưa có. Nó lên bảng ở đợt 2, cùng bản chữa
 * `reshape._rigidify_iris_core`.
 *
 * ==========================================================================================
 * MỌI THỨ Ở ĐÂY LÀ BIPOLAR, TRỪ ĐÚNG HAI CÁI
 * ==========================================================================================
 * Warp có hướng: kéo hàm vào hay banh hàm ra, nâng chóp mũi hay hạ xuống. Núm nghỉ ở GIỮA.
 *
 * Ngoại lệ là `symmetrize` và `eye_symmetry`: engine kẹp cả hai về 0..100 (`reshape._KEP`, qua
 * `normalize_params`), nên nửa âm của thanh trượt sẽ chết lặng. Render `unipolar`. (Prototype vẽ
 * `symmetrize` thành một công tắc — cũng sai, vì nó là một lượng chứ không phải trạng thái bật/tắt.)
 *
 * ==========================================================================================
 * BIÊN ĐỘ TRONG TOOLTIP LÀ SỐ THẬT, ĐƠN VỊ IPD
 * ==========================================================================================
 * `anatomy.SPEC[name].max_disp` là dịch chuyển tại slider = 100, tính theo KHOẢNG CÁCH HAI
 * ĐỒNG TỬ chứ không phải pixel. Nhờ vậy cùng một preset cho kết quả giống hệt trên ảnh 1080px
 * và ảnh 5464px. Con số đó đi vào `title` của từng hàng, vì "Jaw 0.11 IPD" là thứ duy nhất
 * giải thích được vì sao kéo hết cỡ hàm chỉ nhích một chút — và đó là CHỦ Ý.
 *
 * Không còn trường stub: Tilt mắt/mày là phép quay quanh mốc giải phẫu thật; Corner Lift kéo
 * hai khoé lên-và-ra-ngoài. Cả năm nằm trong `anatomy.SPEC` và trong full-matrix regression.
 */
import React from 'react';

import {
  BrowGlyph, EyeGlyph, FaceRatioGlyph, FaceShapeGlyph, MouthGlyph, NoseGlyph,
} from './FaceGlyphs';
import { DEFAULT_OVERLAY_LAYERS } from '../../lib/overlayLayers';
import type { OverlayLayers } from '../../lib/overlayLayers';
import { ChipTabs, GroupList, numberAt } from './Group';
import type { GetParam, GroupDef, PanelContext, PanelProps, RowDef } from './Group';
import {
  dropGuardStrokes, isGuardMode, readStrokes, removeStroke, toggleStroke,
} from '../../lib/brushStrokes';
import type { LiquifyStroke } from '../../lib/brushStrokes';
import {
  LIQUIFY_RADIUS_MAX, LIQUIFY_RADIUS_MIN, LIQUIFY_SPACING_MAX, LIQUIFY_SPACING_MIN, useToolStore,
} from '../../store/useToolStore';
import type { LiquifyMode } from '../../store/useToolStore';
import { BrushToolbar, Button, IconButton, Slider } from '../ui';
/* KHUNG DANH SÁCH NÉT dùng chung với danh sách nét VÁ bên `PortraitPanel` — bản gốc đặt ở đó,
   xem khối ghi chú `useStrokeListHeight`. Hai danh sách nét phải giống nhau tuyệt đối (lệnh
   02/08: "làm giống như chỗ bên layer manager, đừng sáng tạo ra thêm kiểu khác"), nên chúng
   dùng CHUNG một cái khung chứ không phải hai bản chép. */
import { StrokeListGrip, useStrokeListHeight } from './PortraitPanel';
/* Cờ 'regionXray' của `/health.features` — engine cũ không có route `/reshape/region`, nút
   «Soi vùng» không có cờ thì không được tồn tại, cùng lệ gate với hộp thoại Xuất. */
import { engineFeatures } from '../../lib/api';
/* Cùng ngoại lệ store với `useToolStore` ngay trên và với `Row` bên `Group.tsx`: «Soi vùng» là
   trạng thái PHIÊN (đang bật chế độ soi hay không), không phải một trường tham số — cây params
   không có chỗ chứa nó nên không đi qua `ctx.get`/`ctx.set` được. */
import { useStore } from '../../store/useStore';
import { useT } from '../../lib/i18n';
import { datHangCham, inSo, useKepBopMat } from '../../lib/kepBopMat';

/** Biên độ IPD, đọc từ `engine/retouch/reshape.py` → `SLIDERS[...]['amp']`. */
function ipd(amp: number): string {
  return `±${amp} IPD at full travel`;
}

function scale(amount: number): string {
  return `±${amount}% scale at full travel`;
}

function degrees(amount: number, pivot: string): string {
  return `±${amount}° around ${pivot}`;
}

const GLOBAL_NOTE = 'Moves the whole face at once — not a local control point';
/* ĐỘ MẠNH HEAD POSE — lệnh Đại ca 04/08/2026 sau khi kéo thử bản rasterize tam giác:
   "cần giới hạn mức chỉnh min max lại là chỉ ±tối đa đến 15 … nhưng UI thì vẫn hiện đến 100".

   Hai vế đó gộp lại có một nghĩa duy nhất: THANH VẪN CHẠY −100…+100 như mọi thanh khác, nhưng
   kéo hết cỡ chỉ còn mạnh bằng mức mà 15 cho trước đây. Tức không kẹp `min`/`max` ở đây — kẹp
   thì con số trên màn hình lệch khỏi mọi thanh còn lại và người dùng phải nhớ hai thang.

   Chỗ chỉnh nằm bên engine: `headpose.MESH_MAX_*_DEG` hạ 10° → 2,5° (và đường giải tích cũ
   7/7/3 → 1,75/1,75/0,75). Kéo hết cỡ đo được ~12,5 px thay vì ~50 px trên khổ preview 1400.
   Mức này là lần chỉnh THỨ HAI: Đại ca kéo thử 15% (~7,5 px) rồi chốt "đổi sang tối đa 25%".

   Con số này khớp thứ đã đọc được từ ảnh chụp Evoto hôm nay: Evoto NHẸ — kéo hết ±100 mà tóc,
   tai, nền đứng y nguyên tới từng sợi. Kéo hết cỡ ở Evoto là "chỉnh xong", không phải "kéo tới
   giới hạn kỹ thuật". */

const HEAD_NOTE = 'True rotation of the face volume — the centre travels, the outline barely moves';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   VẾ THỨ HAI CỦA TOOLTIP — CHIỀU DƯƠNG, và vì sao nó phải viết ra
   ══════════════════════════════════════════════════════════════════════════════════════════
   Biên độ IPD nói thanh này ĐI ĐƯỢC BAO XA; nó không nói ĐI VỀ ĐÂU. Với 9 hàng mới thì chiều
   dương KHÔNG đoán được từ cái tên, và file `anatomy.py` có sẵn hai tiền lệ NGƯỢC NHAU đứng
   cạnh nhau (`brow_height` dương = LÊN, `mouth_position` dương = XUỐNG) — nên đoán là đoán
   sai một nửa số lần. Mỗi hằng dưới đây là một khoá NGUYÊN CÂU trong `i18n.ts`; sửa chữ ở đây
   mà quên sửa khoá bên kia thì tooltip tự lặng lẽ quay về tiếng Anh (`translate` trả lại chính
   câu đó khi tra trượt) — không có gì đỏ lên, nên phải sửa hai chỗ cùng lúc. */
const AWAY_NOTE = 'positive moves it away from the face midline';
const THICK_NOTE = 'one slider, both edges of the brow — ±0.032 IPD across the whole band';
const ARCH_NOTE = 'lifts the peak only — head and tail of the brow stay pinned at zero';
const CORNER_NOTE = 'positive lengthens the eye opening';
const EYE_LIFT_NOTE = 'positive lifts the whole eye — this is the row that levels two eyes sitting at different heights';
const MOUTH_SHIFT_NOTE = 'positive slides the mouth toward the subject left';
const MOUTH_TILT_NOTE = 'positive drops the corner on the subject right and lifts the one on the subject left';
const CUPID_NOTE = 'lifts the two peaks; the notch between them stays pinned, so the bow gets deeper';

const FACE_SHAPE: readonly GroupDef[] = [
  {
    /* HEAD POSE ĐỨNG TRÊN CÙNG, trước cả Face Shape — Evoto xếp vậy, và thứ tự đó đúng theo
       cách người ta làm việc: chọn TƯ THẾ đầu trước rồi mới gọt viền mặt, chứ gọt xong mới quay
       thì mọi thứ vừa gọt đều đổi chỗ.

       Ba hàng này KHÔNG phải slider kéo một vùng: chúng xoay cả KHỐI gương mặt quanh tâm của
       chính khối đó, với chiều sâu suy từ một mặt cầu dẹt khớp vào viền mesh 478
       (`engine/retouch/headpose.py`). Vì thế biên độ ghi bằng ĐỘ chứ không bằng IPD.

       04/08/2026 — Đại ca bác bản trước, và bác đúng chỗ: *"Up/down đang như là di chuyển
       nguyên cụm đầu trượt lên trượt xuống theo trục, còn ở Evoto khi chỉnh slider, đầu như
       đang gật đầu xuống, ngẩng đầu lên, nó có cảm giác như trục 3D"*. Bản đó là TỊNH TIẾN, mà
       tịnh tiến thì mọi điểm đi cùng một quãng — không có gì để mắt đọc ra là xoay. Nay điểm đi
       xa nhất trong khung mặt đi HƠN viền mặt; chính TỈ SỐ đó là cú gật.

       [SỬA SỐ 18/09/2026: bản trước ghi "chóp mũi ~23 px / viền ~4 px" — số của mô hình BULGE đã
       bị gỡ, đo ở trần góc cũ. Đo lại qua đúng đường ống hôm nay (`demo_train_36`, khổ preview
       1400, Up/Down kéo hết +100): đỉnh trường 12,5 px · viền mặt 8,7 px, tỉ số 1,44. Với Tilt
       thì hai số gần trùng nhau (13,10 / 13,08) vì xoay trong mặt phẳng ảnh không có phần co
       ngắn — xem `headpose.MAX_ROLL_DEG`. Giữ số cũ ở đây là hứa với người đọc một cú gật mạnh
       gấp bốn lần cái engine thật sự làm.] */
    id: 'reshape.headpose',
    title: 'Head Pose',
    defaultOpen: true,
    rows: [
      { kind: 'slider', label: 'Up / Down', path: 'reshape.head_pitch', polarity: 'bipolar', default: 0, title: `${degrees(2.5, 'the centre of the face volume')} · ${HEAD_NOTE}` },
      { kind: 'slider', label: 'Left / Right', path: 'reshape.head_yaw', polarity: 'bipolar', default: 0, title: `${degrees(2.5, 'the centre of the face volume')} · ${HEAD_NOTE}` },
      { kind: 'slider', label: 'Tilt', path: 'reshape.head_roll', polarity: 'bipolar', default: 0, title: `${degrees(2.5, 'the centre of the face volume')} · ${HEAD_NOTE}` },
    ],
  },
  {
    id: 'reshape.face',
    title: 'Face Shape',
    defaultOpen: true,
    rows: [
      { kind: 'pair', label: 'Face', left: 'reshape.face_l', right: 'reshape.face_r', polarity: 'bipolar', default: 0, title: ipd(0.1) },
      { kind: 'pair', label: 'Temple', left: 'reshape.temple_l', right: 'reshape.temple_r', polarity: 'bipolar', default: 0, title: ipd(0.08) },
      { kind: 'pair', label: 'Cheekbones', left: 'reshape.cheekbone_l', right: 'reshape.cheekbone_r', polarity: 'bipolar', default: 0, title: ipd(0.1) },
      { kind: 'pair', label: 'Jaw', left: 'reshape.jaw_l', right: 'reshape.jaw_r', polarity: 'bipolar', default: 0, title: ipd(0.11) },
      { kind: 'slider', label: 'Face Size', path: 'reshape.face_size', polarity: 'bipolar', default: 0, title: `${scale(8)} · ${GLOBAL_NOTE}` },
      { kind: 'pair', label: 'V-Shape', left: 'reshape.v_shape_l', right: 'reshape.v_shape_r', polarity: 'bipolar', default: 0, title: ipd(0.1) },
      { kind: 'slider', label: 'Jaw Length', path: 'reshape.jaw_length', polarity: 'bipolar', default: 0, title: ipd(0.1) },
      { kind: 'pair', label: 'Face Width', left: 'reshape.face_width_l', right: 'reshape.face_width_r', polarity: 'bipolar', default: 0, title: ipd(0.12) },
    ],
  },
  {
    id: 'reshape.chin',
    title: 'Chin',
    defaultOpen: true,
    rows: [
      /* TOÀN DẢI LÀ CHỐT (23/09): trần thẩm mỹ 31/07 bị ngắt từ đợt chuẩn vùng 03/08 rồi không
         bật lại, và engine đã xoá nó — kẹp đang áp dụng chỉ còn `reshape._KEP` (±100, riêng
         `symmetrize`/`eye_symmetry` 0..100). Hàng ở đây KHÔNG khai min/max riêng: một trần thứ
         hai ở UI là hai con số sẽ trôi khỏi nhau. */
      { kind: 'slider', label: 'Chin Taper', path: 'reshape.chin_taper', polarity: 'bipolar', default: 0, title: ipd(0.09) },
      { kind: 'slider', label: 'Chin Length', path: 'reshape.chin_length', polarity: 'bipolar', default: 0, title: ipd(0.1) },
      { kind: 'pair', label: 'Chin Shape', left: 'reshape.chin_shape_l', right: 'reshape.chin_shape_r', polarity: 'bipolar', default: 0, title: ipd(0.07) },
      /* `dir: (0, -1)` — số dương KÉO LÊN đường viền dưới cằm, số âm đẩy xuống. Cả hai chiều
         đều hợp lệ, nên nó `bipolar` dù Evoto vẽ cụm này một chiều. */
      { kind: 'slider', label: 'Double Chin', path: 'reshape.double_chin', polarity: 'bipolar', default: 0, title: ipd(0.12) },
    ],
  },
  {
    id: 'reshape.symmetry',
    title: 'Symmetry',
    defaultOpen: true,
    rows: [
      {
        kind: 'slider',
        label: 'Symmetrize',
        path: 'reshape.symmetrize',
        polarity: 'unipolar',
        default: 0,
        min: 0,
        max: 100, /* = `reshape._KEP` (0..100); trần 50 cũ đã bỏ — xem chú thích ở nhóm Chin */
        /* THANH RĂNG CƯA — lệnh 01/08 cho riêng hàng này, không cho cả tab.
           `symmetrize` là hàng DUY NHẤT của Bóp mặt mà con số có nghĩa tuyệt đối: 12 là "kéo 12%
           về phía nửa mặt gương", và cùng một 12 phải cho cùng một kết quả trên mọi ảnh. Thước
           đọc được từng vạch nên đặt lại đúng 12 là chuyện của mắt, còn track+núm chỉ nói "khoảng
           một phần tư". Các hàng còn lại là warp có hướng, người ta kéo tới lúc NHÌN thấy đúng chứ
           không nhắm vào một con số — đó là lý do cờ này nằm ở HÀNG chứ không ở panel. */
        ruler: true,
        title: '0 keeps the real face. 100 pulls fully onto the mirrored face; there is no negative side.',
      },
    ],
  },
];

const FACE_RATIO: readonly GroupDef[] = [
  {
    id: 'reshape.ratio',
    title: 'Face Ratio',
    defaultOpen: true,
    rows: [
      /* min/max từng bị kẹp — mở full cho đợt chuẩn vùng, xem chú thích ở nhóm Chin. */
      { kind: 'slider', label: 'Forehead Height', path: 'reshape.forehead_height', polarity: 'bipolar', default: 0, title: ipd(0.14) },
      { kind: 'slider', label: 'Midface Length', path: 'reshape.midface_length', polarity: 'bipolar', default: 0, title: ipd(0.1) },
      { kind: 'slider', label: 'Lower Face Length', path: 'reshape.lower_face_length', polarity: 'bipolar', default: 0, title: ipd(0.07) },
      { kind: 'slider', label: 'Feature Spacing', path: 'reshape.feature_spacing', polarity: 'bipolar', default: 0, title: `${scale(6)} · ${GLOBAL_NOTE}` },
    ],
  },
];

/* ══════════════════════════════════════════════════════════════════════════════════════════
   THICKNESS — MỘT HÀNG TRÊN BẢNG, BỐN KHOÁ Ở ENGINE
   ══════════════════════════════════════════════════════════════════════════════════════════
   Bề dày chân mày = đẩy bờ DƯỚI xuống VÀ bờ TRÊN lên, cùng lúc, cùng biên độ. Engine không có
   `direction` nào diễn tả nổi «banh hai bờ của một dải CONG ra xa nhau» nên nó khai bốn khoá
   riêng (`brow_thick_lo_l/r` + `brow_thick_up_l/r`), mỗi khoá đi một bờ ±0.016 IPD. Cộng lại
   là ±0.032 IPD = ±2.0 mm — thân mày 5.5 → 7.5 mm ở nửa gần. Hai nửa dịch NGƯỢC nhau đúng
   cùng biên độ nên TÂM dải mày dịch đúng 0: đó là chỗ thanh này tách bạch khỏi `brow_height`,
   và cũng là lý do UI KHÔNG được để người dùng kéo lệch hai bờ — lệch một cái là nó lấn sang
   tầm của Position mà không ai khai gì.

   VÌ SAO LÀ MỘT `set` BỌC NGOÀI CHỨ KHÔNG PHẢI MỘT KIỂU HÀNG MỚI: `PairRowDef.left` khai kiểu
   `string`, ở `Group.tsx` — file KHÔNG thuộc đợt này, và đổi nó là đổi từ vựng hàng của cả năm
   panel để phục vụ đúng một hàng. Bọc `ctx.set` thì hợp đồng `GroupDef` không suy suyển: hàng
   Thickness vẫn là một `pair` bình thường trỏ vào bờ DƯỚI, còn bờ TRÊN đi ké ở tầng ghi.

   VÀ ĐÓ CŨNG LÀ LÝ DO HÀNG NÀY TRỎ VÀO `brow_thick_lo_*` CHỨ KHÔNG PHẢI MỘT KHOÁ HỢP NHẤT:
   `zonesOf()` cắt `path` ra làm tên vùng cho nút «Soi vùng», và `anatomy.overlay()` mở bằng
   `SPEC[key]` — một khoá ma kiểu `brow_thickness_l` ném thẳng `KeyError` ngay lượt bấm đầu.

   GIÁ PHẢI TRẢ, khai ra để sau khỏi tưởng là lỗi: preset nào có `brow_thick_lo_l` khác
   `brow_thick_up_l` (chỉ xảy ra nếu ai đó sửa tay file preset) thì bảng chỉ hiện số của bờ
   DƯỚI; kéo thanh một cái là hai bờ khớp lại. Bốn lượt `ctx.set` trong cùng một lượt xử lý sự
   kiện vẫn là MỘT bước Hoàn tác — `pushHistory` gộp theo microtask. */
const BROW_THICK_TWIN: Readonly<Record<string, string>> = {
  'reshape.brow_thick_lo_l': 'reshape.brow_thick_up_l',
  'reshape.brow_thick_lo_r': 'reshape.brow_thick_up_r',
};

const EYEBROWS: readonly GroupDef[] = [
  {
    id: 'reshape.brows',
    title: 'Eyebrows',
    defaultOpen: true,
    /* Thứ tự Evoto: Thickness · Distance · Tilt · Arch Height · Position. */
    rows: [
      { kind: 'pair', label: 'Brow Length', left: 'reshape.brow_length_l', right: 'reshape.brow_length_r', polarity: 'bipolar', default: 0, title: 'Length along the brow axis; keeps its centre and thickness.' },
      { kind: 'pair', label: 'Thickness', left: 'reshape.brow_thick_lo_l', right: 'reshape.brow_thick_lo_r', polarity: 'bipolar', default: 0, title: `${ipd(0.016)} · ${THICK_NOTE}` },
      { kind: 'pair', label: 'Distance', left: 'reshape.brow_distance_l', right: 'reshape.brow_distance_r', polarity: 'bipolar', default: 0, title: `${ipd(0.03)} · ${AWAY_NOTE}` },
      { kind: 'pair', label: 'Tilt', left: 'reshape.brow_tilt_l', right: 'reshape.brow_tilt_r', polarity: 'bipolar', default: 0, title: degrees(8, 'the inner brow anchor') },
      { kind: 'pair', label: 'Arch Height', left: 'reshape.brow_arch_l', right: 'reshape.brow_arch_r', polarity: 'bipolar', default: 0, title: `${ipd(0.035)} · ${ARCH_NOTE}` },
      /* «Position», KHÔNG còn «Height» — đổi nhãn để khớp Evoto, khoá `brow_height_*` giữ
         nguyên. Đổi khoá là làm hỏng preset đã lưu và cả mốc đo corpus của engine, đổi nhãn thì
         không mất gì. Nó nằm CUỐI vì Evoto xếp vậy: Position là thứ chỉnh sau khi đã có hình
         dáng mày, chứ không phải thứ chỉnh đầu tiên. */
      { kind: 'pair', label: 'Position', left: 'reshape.brow_height_l', right: 'reshape.brow_height_r', polarity: 'bipolar', default: 0, title: ipd(0.1) },
    ],
  },
];

const EYES: readonly GroupDef[] = [
  {
    id: 'reshape.eyes',
    title: 'Eyes',
    defaultOpen: true,
    /* Thứ tự Evoto: Full Eye Size · Eyeball Size · Height · Width · Distance · Inner Corner ·
       Outer Corner · Tilt · Position. «Eyeball Size» khuyết một chỗ ở đây — xem khối đầu file. */
    rows: [
      { kind: 'slider', label: 'Eye Symmetry', path: 'reshape.eye_symmetry', polarity: 'unipolar', default: 0, min: 0, max: 100, title: 'Balances the two eyelids while keeping iris shape. Reduced on turned faces.' },
      { kind: 'pair', label: 'Size', left: 'reshape.eye_size_l', right: 'reshape.eye_size_r', polarity: 'bipolar', default: 0, title: ipd(0.03) },
      { kind: 'pair', label: 'Height', left: 'reshape.eye_height_l', right: 'reshape.eye_height_r', polarity: 'bipolar', default: 0, title: ipd(0.018) },
      { kind: 'pair', label: 'Width', left: 'reshape.eye_width_l', right: 'reshape.eye_width_r', polarity: 'bipolar', default: 0, title: ipd(0.025) },
      /* TỪ MỘT THANH THÀNH MỘT CẶP. Hàng cũ là `slider` với tooltip «mirrored to both eyes», và
         cái «mirrored» đó nói dối một nửa: `mirror_pair=True` bên engine cho mỗi nửa nhận TRỌN
         `max_disp` chứ không phải nửa nó, nhưng `pose_gain` của hai nửa khác nhau (0.80 nửa xa /
         1.00 nửa gần trên ảnh nghiêng) nên hai mắt vốn ĐÃ đi hai quãng khác nhau — người dùng
         thấy nhưng không sửa được. Nay sửa được từng bên; nút khoá L/R của `PairSlider` giữ
         nguyên nếp cũ khi không ai mở khoá. */
      { kind: 'pair', label: 'Distance', left: 'reshape.eye_distance_l', right: 'reshape.eye_distance_r', polarity: 'bipolar', default: 0, title: `${ipd(0.035)} · ${AWAY_NOTE}` },
      { kind: 'pair', label: 'Inner Corner', left: 'reshape.eye_corner_in_l', right: 'reshape.eye_corner_in_r', polarity: 'bipolar', default: 0, title: `${ipd(0.03)} · ${CORNER_NOTE}` },
      /* Outer Corner đi xa hơn Inner Corner (0.035 so 0.030) và đó là số đo chứ không phải làm
         tròn cho đẹp: dải tròng trắng phía NGOÀI rộng 0.1245 IPD, gấp 1.71 lần phía trong
         (0.0727) — cùng một quãng kéo ở đây ép tròng trắng ít hơn 1.7 lần. */
      { kind: 'pair', label: 'Outer Corner', left: 'reshape.eye_corner_out_l', right: 'reshape.eye_corner_out_r', polarity: 'bipolar', default: 0, title: `${ipd(0.035)} · ${CORNER_NOTE}` },
      { kind: 'pair', label: 'Tilt', left: 'reshape.eye_tilt_l', right: 'reshape.eye_tilt_r', polarity: 'bipolar', default: 0, title: degrees(5, 'the inner canthus') },
      /* Position trượt DỌC, Distance trượt NGANG — hai hàng VUÔNG GÓC, không chồng nhau. Kẹp
         THẬT của nó là `reshape._KEP` (±100) chứ không phải `max_disp`; trần thẩm mỹ ±60 cũ đã
         bỏ hẳn. ĐỪNG kẹp thêm `max` ở hàng này: hai chỗ kẹp là hai con số sẽ trôi khỏi nhau. */
      { kind: 'pair', label: 'Position', left: 'reshape.eye_position_l', right: 'reshape.eye_position_r', polarity: 'bipolar', default: 0, title: `${ipd(0.03)} · ${EYE_LIFT_NOTE}` },
    ],
  },
];

const NOSE: readonly GroupDef[] = [
  {
    id: 'reshape.nose',
    title: 'Nose',
    defaultOpen: true,
    rows: [
      { kind: 'slider', label: 'Nose Width', path: 'reshape.nose_width', polarity: 'bipolar', default: 0, title: `${ipd(0.04)} · mirrored` },
      { kind: 'slider', label: 'Bridge Width', path: 'reshape.nose_bridge_width', polarity: 'bipolar', default: 0, title: `${ipd(0.028)} · mirrored` },
      { kind: 'slider', label: 'Nose Length', path: 'reshape.nose_length', polarity: 'bipolar', default: 0, title: ipd(0.055) },
      { kind: 'slider', label: 'Tip Size', path: 'reshape.nose_tip_size', polarity: 'bipolar', default: 0, title: ipd(0.03) },
      { kind: 'slider', label: 'Tip Lift', path: 'reshape.nose_tip_lift', polarity: 'bipolar', default: 0, title: ipd(0.035) },
    ],
  },
];

const MOUTH: readonly GroupDef[] = [
  {
    id: 'reshape.mouth',
    title: 'Mouth',
    defaultOpen: true,
    /* Thứ tự Evoto: Size · Width · Vertical · Horizontal · Tilt · M-shaped Lips · Upper Lip ·
       Lower Lip. «Corner Lift» xuống CUỐI: Evoto không có hàng đó, nó là thanh riêng của app —
       xếp nó xen vào giữa dãy Evoto thì người đang so hai app đọc lệch cả đoạn còn lại. */
    rows: [
      { kind: 'slider', label: 'Mouth Size', path: 'reshape.mouth_size', polarity: 'bipolar', default: 0, title: ipd(0.045) },
      { kind: 'slider', label: 'Mouth Width', path: 'reshape.mouth_width', polarity: 'bipolar', default: 0, title: `${ipd(0.045)} · mirrored` },
      /* «Vertical», KHÔNG còn «Mouth Position» — cũng chỉ đổi NHÃN. Khoá `mouth_position` nằm
         trong preset đã lưu, trong `protect.TEETH_FOLLOWS`, trong xô `mouth_place` của
         `reshape.py`, và trong mốc đo corpus 6 chỗ; đổi khoá là làm hỏng cả bốn. Nó ĐÃ là
         Evoto «Vertical» từ đầu — `semantic_region` khai «theo chiều dọc» và `direction` là
         (0, +1) — chỉ thiếu đúng cái tên. */
      { kind: 'slider', label: 'Vertical', path: 'reshape.mouth_position', polarity: 'bipolar', default: 0, title: ipd(0.035) },
      { kind: 'slider', label: 'Horizontal', path: 'reshape.mouth_shift', polarity: 'bipolar', default: 0, title: `${ipd(0.03)} · ${MOUTH_SHIFT_NOTE}` },
      /* ĐỘ chứ không IPD — hàng này là phép QUAY quanh stomion (landmark 13, điểm nằm trên trục
         dọc giữa mặt), khác `Corner Lift` ở chỗ Corner Lift nhấc CẢ HAI khoé cùng chiều còn hàng
         này một khoé lên một khoé xuống. */
      { kind: 'slider', label: 'Tilt', path: 'reshape.mouth_tilt', polarity: 'bipolar', default: 0, title: `${degrees(3, 'the stomion')} · ${MOUTH_TILT_NOTE}` },
      { kind: 'slider', label: 'M-shaped Lips', path: 'reshape.cupid_bow', polarity: 'bipolar', default: 0, title: `${ipd(0.016)} · ${CUPID_NOTE}` },
      { kind: 'slider', label: 'Upper Lip', path: 'reshape.upper_lip', polarity: 'bipolar', default: 0, title: ipd(0.03) },
      { kind: 'slider', label: 'Lower Lip', path: 'reshape.lower_lip', polarity: 'bipolar', default: 0, title: ipd(0.032) },
      { kind: 'slider', label: 'Corner Lift', path: 'reshape.mouth_corner_lift', polarity: 'bipolar', default: 0, title: `${ipd(0.035)} · up and outward` },
    ],
  },
];

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LIQUIFY — nắn bằng tay, và nó nằm ở ĐẦU BẢNG, KHÔNG phải trong một tab con.
   ══════════════════════════════════════════════════════════════════════════════════════════

   LỆNH 01/08, NGUYÊN VĂN
   *"liquify trong reshape ko bỏ vào tab con riêng, nó nằm ở header, luôn hiện dù chuyển qua tab
   mặt hay mắt hay tab khác"*. Bản trước để nó thành tab thứ bảy, và hệ quả đúng như câu đó nói:
   đang nắn ở tab Mắt thì muốn đổi cỡ cọ phải nhảy sang tab khác, đổi xong lại nhảy về — mất cả
   chỗ đang nhìn. Giờ cụm này sống trong khối DÍNH ở đầu bảng, ngay dưới dải sáu tab, và không
   bao giờ rời mắt.

   VÀ NÓ VẪN NẰM TRONG BẢNG BÓP MẶT, KHÔNG PHẢI MỘT SECTION RIÊNG
   §C3: *"Trong tab Bóp mặt, CÓ lưu từng nét"*. Đúng về kiến trúc chứ không chỉ về chỗ ngồi: 47
   hàng của sáu tab và nét cọ ở đây cùng sinh ra MỘT trường biến dạng, và `reshape.warp`
   hợp cả hai rồi lấy mẫu ảnh ĐÚNG MỘT LẦN.

   GIỮ HEADER NGẮN — ĐÂY LÀ CHỖ PHẢI CÂN
   Khối dính chiếm chỗ của chính các hàng thanh trượt bên dưới nó. Nên khi CHƯA cầm cọ, cụm này chỉ là
   MỘT hàng (nút bật + số nét); mở cọ ra mới bung bảy nút kiểu và bốn thanh. Ở cửa sổ 1000×700
   con số là 96 px lúc đóng và 216 px lúc mở — đo trên máy, không phải ước. Danh sách nét thì
   nằm DƯỚI nội dung tab chứ không nằm trong khối dính: nó dài không giới hạn, và một khối dính
   tự cuộn bên trong là thứ không ai tìm được đường ra.

   KHÔNG CÓ VÙNG CẤM, VÀ KHÔNG ĐƯỢC LÉN THÊM
   §E3: *"KHÔNG — để tự do hoàn toàn, giống Photoshop"*, kèm *"Đại ca chọn ngược đề xuất của em.
   Nghĩa là KHÔNG dựng vùng cấm quanh con ngươi — kéo đâu ăn đó. Đừng 'cẩn thận hộ'."* Panel này
   vì thế không có công tắc "bảo vệ mắt/mũi/miệng", và cả engine cũng không.

   BẢY NÚT, KHÔNG PHẢI BA
   Bản trước có ba nút với lý lẽ "cường độ âm là đủ: Xoáy −70 chính là xoáy ngược". Lý lẽ đó sai
   ở chỗ nó bắt người dùng làm một phép toán trong đầu trước khi bấm được cái mình muốn — hộp
   thoại Warp của GIMP bày đủ bảy nút và không ai phải nghĩ. Việc đảo chiều giờ là một CÔNG TẮC
   riêng, thấy được, chứ không phải "tự kéo số về âm". */

/**
 * Biểu tượng của cụm — VẼ LẠI 02/08 ("icon chưa đẹp, chưa hợp lý, làm lại").
 *
 * Bản cũ là ba đường lượn song song. Ba đường lượn nói được "cong" nhưng không nói được cái gì
 * bị làm cong, nên ở 16px nó đọc ra "hiệu ứng sóng" hoặc "mái tóc" chứ không ra "nắn tay".
 *
 * Đã thử và BỎ một bản nữa: vòng tròn bị ấn lõm + mũi tên đâm vào. Phóng lên 128px thì đúng ý,
 * nhưng chỗ lõm nông quá nên ở cỡ thật nó thành hình mũi-tên-chui-vào-vòng-tròn — tức là cái
 * icon "đăng nhập" của mọi app trên đời. Một icon nói sai còn tệ hơn một icon nhạt.
 *
 * Bỏ tiếp hai bản nữa, cùng một lý do — đã dựng ra màn hình ở 110px / 40px / 20px / 16px rồi
 * mới loại, không loại bằng cách tưởng tượng:
 *   · khung vuông + hai đường lưới chữ S cắt nhau → hai đường S chia khung thành bốn cánh, cả
 *     hình thành cái CHONG CHÓNG;
 *   · khối ảnh có cạnh trên gợn sóng + chấm tròn trên đỉnh sóng → chấm nằm cạnh chỗ nhô lên
 *     đúng thành cái TAI của biểu tượng THƯ MỤC.
 * Bài học chung: ở 16px, hai nét cong cắt nhau (hoặc một chấm dính vào một nét cong) luôn
 * ngưng tụ thành một hình khác — hình mà mình không định vẽ.
 *
 * Bản này nói thẳng cái tên của chính section: BÓP. Một khối hình trứng (khuôn mặt) và hai mũi
 * tên ép vào hai bên. Ba mảnh rời hẳn nhau nên không có gì để ngưng tụ, và nghĩa thì không phải
 * đoán. Nó cũng không đụng icon `pucker` ở dải bảy kiểu ngay dưới: cái đó là hình TRÒN với bốn
 * gạch cụt, còn cái này là hình TRỨNG với hai mũi tên có đầu.
 */
function LiquifyGlyph() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor"
      strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <ellipse cx="8" cy="8" rx="3.5" ry="5.1" />
      <path d="M1.2 8h2.2M2.5 6.6 3.9 8 2.5 9.4" />
      <path d="M14.8 8h-2.2M13.5 6.6 12.1 8l1.4 1.4" />
    </svg>
  );
}

/** Khung chung cho bảy biểu tượng kiểu — cùng khổ, cùng độ dày nét, nên hàng nút không nhấp nhô. */
function ModeIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor"
      strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

/* Bảy biểu tượng. Mỗi cái phải đọc được ở 15 px, nên chỉ 2–4 nét mỗi cái. */
const ICON_PUSH = <ModeIcon><path d="M2 8h10" /><path d="M9 5l3 3-3 3" /></ModeIcon>;
const ICON_BLOAT = (
  <ModeIcon>
    <circle cx="8" cy="8" r="2.2" /><path d="M8 4.5V2M8 11.5V14M4.5 8H2M11.5 8H14" />
  </ModeIcon>
);
const ICON_PUCKER = (
  <ModeIcon>
    <circle cx="8" cy="8" r="4.5" /><path d="M8 2v2M8 12v2M2 8h2M12 8h2" />
  </ModeIcon>
);
const ICON_TWIRL = (
  <ModeIcon>
    <path d="M13 8a5 5 0 1 0-2.5 4.33" /><path d="M13 4.5V8h-3.5" />
  </ModeIcon>
);
const ICON_TWIRL_CCW = (
  <ModeIcon>
    <path d="M3 8a5 5 0 1 1 2.5 4.33" /><path d="M3 4.5V8h3.5" />
  </ModeIcon>
);
const ICON_SMOOTH = (
  <ModeIcon>
    <path d="M2 6q2-3 4 0t4 0 4 0" /><path d="M2 11h12" />
  </ModeIcon>
);
const ICON_ERASE = (
  <ModeIcon>
    <circle cx="8" cy="8" r="5" /><path d="M4.8 11.2l6.4-6.4" />
  </ModeIcon>
);
/* HAI KIỂU CANH (RS-02). Bông tuyết ba trục = «đóng băng» (đúng tên công cụ của Photoshop, không
   phải ổ khoá — ổ khoá ở app này đã là «khoá tỉ lệ»). Giọt nước = «rã». Ba nét thẳng rời và một
   nét kín: không có hai nét cong cắt nhau để ngưng tụ thành hình khác ở 15 px (bài học ở
   `LiquifyGlyph`). */
const ICON_FREEZE = (
  <ModeIcon>
    <path d="M8 2v12" /><path d="M2.8 5l10.4 6" /><path d="M2.8 11l10.4-6" />
  </ModeIcon>
);
const ICON_THAW = (
  <ModeIcon>
    <path d="M8 2.5c2.4 2.9 3.9 5 3.9 6.9a3.9 3.9 0 0 1-7.8 0c0-1.9 1.5-4 3.9-6.9z" />
  </ModeIcon>
);

interface ModeDef {
  value: LiquifyMode;
  /** Tên ngắn — hiện trong danh sách nét và làm nhãn trợ năng của nút. */
  label: string;
  icon: React.ReactNode;
  title: string;
}

const LIQUIFY_MODES: readonly ModeDef[] = [
  {
    value: 'push', label: 'Push', icon: ICON_PUSH,
    title: 'Smears the image along the drag, like a finger on clay. Holding still does nothing — there is no drag to follow',
  },
  {
    value: 'bloat', label: 'Bloat', icon: ICON_BLOAT,
    title: 'Swells the brush area outward from its centre',
  },
  {
    value: 'pucker', label: 'Pucker', icon: ICON_PUCKER,
    title: 'Draws the brush area inward — the exact opposite of Bloat',
  },
  {
    value: 'twirl', label: 'Twirl CW', icon: ICON_TWIRL,
    title: 'Spins the brush area clockwise',
  },
  {
    value: 'twirl_ccw', label: 'Twirl CCW', icon: ICON_TWIRL_CCW,
    title: 'Spins the brush area counter-clockwise',
  },
  {
    value: 'smooth', label: 'Smooth', icon: ICON_SMOOTH,
    title: 'Evens out reshaping you already made — it relaxes the warp, it does not blur the photo. Only affects strokes drawn before it',
  },
  {
    value: 'erase', label: 'Erase', icon: ICON_ERASE,
    title: 'Takes the brush area back to unwarped, with a soft edge. Only undoes hand strokes drawn before it, never the sliders',
  },
  /* HAI KIỂU CANH (RS-02, 18/09) đứng CUỐI hàng: chúng không nắn, chúng bảo các công cụ bên trái
     đứng ngoài vùng đã tô. §E3 vẫn nguyên — app không tự bảo vệ chỗ nào; vùng băng là do người
     dùng tự tay tô, mặc định rỗng. */
  {
    value: 'freeze', label: 'Freeze', icon: ICON_FREEZE,
    title: 'Paint the area that must not move — an eye, a straight line in the background. Hand strokes drawn after it slow to a stop at its edge instead of dragging it along. Only guards hand strokes, never the sliders',
  },
  {
    value: 'thaw', label: 'Thaw', icon: ICON_THAW,
    title: 'Brush over a frozen area to release it, with a soft edge. Strokes drawn after it can move that area again',
  },
];

export function liquifyModeLabel(value: string): string {
  return LIQUIFY_MODES.find((m) => m.value === value)?.label ?? value;
}

/*
 * `MiniSlider` ĐÃ GỠ (04/09). Nó là một thanh trượt tự vẽ «nhãn · thanh · số trên một dòng
 * 22 px» để bốn thanh chỉ tốn 100 px trong khối dính. Đại ca xem bản dev: *«slider của cụm
 * Reshape by hand nhìn chật chội và khác UI tổng»* — nhãn 64 px cụt, số 32 px chen, và núm/rãnh
 * là của trình duyệt chứ không phải `.ds-range` của app. Bốn thanh nay là `<Slider>` chung (nhãn
 * trên, số mono phải, rãnh chuẩn), `gap-2` giữa các thanh: tốn thêm ~76 px trong khối dính, đổi
 * lấy việc «Size» ở đây và «Brush size» ở tab Nền nhìn đúng là một thứ. Bài học «một cột, không
 * hai» của bản cũ vẫn đúng: ở bảng 303 px, hai cột là thanh 43 px không kéo nổi.
 */

/** Mũi tên hai chiều — công tắc đảo chiều. */
function ReverseGlyph() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor"
      strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 6h12M11 3l3 3-3 3" /><path d="M14 11H2M5 8l-3 3 3 3" />
    </svg>
  );
}

/** Cụm điều khiển Liquify — sống trong khối DÍNH ở đầu bảng, luôn hiện ở mọi tab. */
function LiquifyBar({ ctx }: { ctx: PanelContext }) {
  const t = useT();
  const on = useToolStore((s) => s.liquifyOn);
  const setOn = useToolStore((s) => s.setLiquifyOn);
  const mode = useToolStore((s) => s.liquifyMode);
  const setMode = useToolStore((s) => s.setLiquifyMode);
  const radius = useToolStore((s) => s.liquifyRadius);
  const setRadius = useToolStore((s) => s.setLiquifyRadius);
  const strength = useToolStore((s) => s.liquifyStrength);
  const setStrength = useToolStore((s) => s.setLiquifyStrength);
  const spacing = useToolStore((s) => s.liquifySpacing);
  const setSpacing = useToolStore((s) => s.setLiquifySpacing);
  const flow = useToolStore((s) => s.liquifyFlow);
  const setFlow = useToolStore((s) => s.setLiquifyFlow);
  const reverse = useToolStore((s) => s.liquifyReverse);
  const setReverse = useToolStore((s) => s.setLiquifyReverse);

  const strokes = readStrokes<LiquifyStroke>(ctx.get('liquify.strokes'));
  const count = strokes.length;
  const frozen = strokes.some((s) => isGuardMode(s.mode));
  /* Cọ băng / rã là CÓ-hoặc-KHÔNG (engine không đọc `strength` của nét canh) và giữ yên chuột
     không tô thêm được gì — hai thanh ấy chết khi đang cầm chúng, cùng cách nói với `flowDead`. */
  const guard = isGuardMode(mode);
  /* `push` bỏ qua dấu trùng toạ độ, nên thanh Flow của nó không làm gì — nói ra bằng cách làm
     mờ thanh, thay vì để người dùng kéo một thanh chết rồi tự đoán tại sao. */
  const flowDead = mode === 'push' || guard;

  return (
    <section className="mt-3 rounded-control border border-hairline bg-sunken p-2" data-liquify-bar>
      {/* CÙNG KHUÔN CỌ với Healing / Nền / Design (04/09, `ui/BrushToolbar`): nút bật trọn dòng
          ở trên (số nét ở `aside`), bảy chế độ là hàng `IconButton` 32px ở dưới — trước là một
          `SegmentedControl` ô 24px, kiểu riêng của tab này. ĐẢO CHIỀU là một CÔNG TẮC của cái
          cọ nên đứng ở `trailing` — mép phải hàng chế độ, chỉ hiện cùng hàng ấy khi đang cầm
          cọ (store `liquifyReverse` vẫn nhớ giá trị khi buông). */}
      <BrushToolbar
        disabled={ctx.disabled}
        action={{
          on,
          label: t('Reshape by hand'),
          onLabel: t('Reshaping… drag on the photo'),
          icon: <LiquifyGlyph />,
          title: t('Free-hand reshaping. Nothing is protected — brush across an eye or a nostril and it moves. Every drag is saved as its own stroke.'),
          onToggle: () => setOn(!on),
        }}
        aside={count > 0 ? (
          <span className="text-caption tabular-nums text-ink-soft"
            title={t('Every hand stroke is listed below the sliders')}>
            {count}
          </span>
        ) : undefined}
        tools={on ? LIQUIFY_MODES.map((m) => ({
          value: m.value,
          label: t(m.label),
          icon: m.icon,
          title: t(m.title),
        })) : undefined}
        value={mode}
        onChange={setMode}
        trailing={on ? (
          <IconButton
            size="md"
            variant={reverse ? 'primary' : 'secondary'}
            disabled={ctx.disabled}
            aria-pressed={reverse}
            aria-label={t('Reverse')}
            title={`${t('Reverse')} — ${t('Flips the tool: Push smears backwards, Bloat shrinks, Twirl spins the other way. Does nothing to Smooth or Erase')}`}
            onClick={() => setReverse(!reverse)}
          >
            <ReverseGlyph />
          </IconButton>
        ) : undefined}
      />

      {on && (
        /* Bốn thanh là `<Slider>` chung của app — cùng thứ với «Brush size» của tab Nền và với
           25 thanh của bảng tham số. Lời giải thích từng thanh ở `title` (tooltip trên rãnh). */
        <div className="mt-2 flex flex-col gap-2">
          <Slider
            label={t('Brush size')}
            value={radius}
            min={LIQUIFY_RADIUS_MIN}
            max={LIQUIFY_RADIUS_MAX}
            step={0.005}
            disabled={ctx.disabled}
            onChange={setRadius}
            format={(v: number) => (v * 100).toFixed(1)}
            title={t('Brush radius as a percentage of the long edge — so a preset gives the same result on a 1600px preview and a 45MP export')}
          />
          <Slider
            label={t('Amount')}
            value={strength}
            min={0}
            max={100}
            step={1}
            disabled={ctx.disabled || guard}
            onChange={setStrength}
            title={guard
              ? t('Freeze and Thaw are all-or-nothing: the painted area is fully frozen or fully released. Amount applies to the reshaping tools')
              : t('How hard one stamp pushes. Direction lives in the tool and in Reverse, not in this number')}
          />
          <Slider
            label={t('Flow')}
            value={flow}
            min={0}
            max={100}
            step={1}
            disabled={ctx.disabled || flowDead}
            onChange={setFlow}
            title={guard
              ? t('Freeze and Thaw paint an area, so holding still adds nothing. Flow applies to the reshaping tools')
              : flowDead
              ? t('Push follows the drag, so holding still adds nothing. Flow applies to the other six tools')
              : t('Stamps released per second while you hold the button still — 100 is 20 per second. Keep holding and the effect keeps building')}
          />
          <Slider
            label={t('Spacing')}
            value={spacing}
            min={LIQUIFY_SPACING_MIN}
            max={LIQUIFY_SPACING_MAX}
            step={0.05}
            disabled={ctx.disabled}
            onChange={setSpacing}
            format={(v: number) => v.toFixed(2)}
            title={t('Gap between two stamps along the drag, in brush radii. Above 1.00 the stamps stop touching and the stroke turns lumpy — Smooth is the cure')}
          />
          {frozen && (
            /* MỘT commit = MỘT bước undo, và các nét NẮN giữ nguyên — khác «Clear» của danh sách
               nét (xoá hết). Chỉ hiện khi có gì để gỡ: một nút luôn-đứng-đó mà bấm không ra gì
               là thứ `check:uxui` đã cấm. */
            <Button
              variant="ghost"
              size="sm"
              className="self-start"
              disabled={ctx.disabled}
              title={t('Remove every Freeze and Thaw stroke in one step. The reshaping strokes stay, but those drawn after a freeze are rebuilt without it')}
              onClick={() => ctx.set(
                'liquify.strokes', dropGuardStrokes(strokes) as unknown as string, 'commit')}
            >
              {t('Clear freeze')}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Danh sách nét — nằm DƯỚI nội dung tab, hiện ở MỌI tab.
 *
 * Không nhét vào khối dính: danh sách dài không giới hạn, và một khối dính tự cuộn bên trong là
 * thứ không ai tìm được đường ra. Cụm điều khiển ở trên đã mang con số "n nét" nên vẫn biết là
 * có gì để tìm.
 *
 * KHUNG CAO CỐ ĐỊNH ~5 DÒNG + KÉO MÉP DƯỚI (lệnh 02/08) — bản trước đẻ ra bao nhiêu nét là bấy
 * nhiêu dòng, nắn hai chục nhát là cuối bảng dài thêm nửa màn hình. Khuôn lấy nguyên của Layer
 * Manager; xem `PortraitPanel.useStrokeListHeight`.
 */
function LiquifyStrokeList({ ctx }: { ctx: PanelContext }) {
  const t = useT();
  const [listH, setListH] = useStrokeListHeight('retouch.liquifyStrokeListH');
  const strokes = readStrokes<LiquifyStroke>(ctx.get('liquify.strokes'));
  const setStrokes = (next: LiquifyStroke[]) =>
    ctx.set('liquify.strokes', next as unknown as string, 'commit');
  if (strokes.length === 0) return null;

  return (
    <section className="mt-5 border-t border-hairline pt-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-label text-ink-soft uppercase">
          {t('Hand strokes')}
        </span>
        <Button
          variant="ghost"
          size="sm"
          disabled={ctx.disabled}
          title={t('Remove every hand-reshape stroke')}
          onClick={() => setStrokes([])}
        >
          {t('Clear')}
        </Button>
      </div>
      <ul
        data-liquify-stroke-list
        className="flex select-none flex-col gap-1 overflow-x-hidden overflow-y-auto pr-0.5"
        style={{ height: listH }}
      >
        {strokes.map((s, i) => (
          /* `key` theo CHỈ SỐ: nét không có id, danh sách chỉ mọc thêm ở đuôi hoặc mất một
             dòng — không bao giờ bị sắp xếp lại. */
          <li key={i} className="flex shrink-0 items-center gap-2 text-caption">
            <button
              type="button"
              className="min-w-0 flex-1 truncate text-left tabular-nums"
              style={{ opacity: s.enabled ? 1 : 0.45 }}
              disabled={ctx.disabled}
              aria-pressed={s.enabled}
              title={s.enabled ? t('Turn this stroke off') : t('Turn this stroke back on')}
              onClick={() => setStrokes(toggleStroke(strokes, i))}
            >
              {/* Nét canh không có Amount / Reverse (engine không đọc) — in ra là in một con số
                  không có nghĩa. */}
              {`${i + 1}. ${t(liquifyModeLabel(s.mode))}`
                + (isGuardMode(s.mode)
                  ? ''
                  : `${s.reverse ? ` (${t('Reverse')})` : ''} ${s.strength}`)
                + ` · ${(s.radius * 100).toFixed(1)}%`
                + ` · ${Math.floor((s.points?.length ?? 0) / 2)} ${t('stamps')}`}
            </button>
            <Button
              variant="ghost"
              size="sm"
              disabled={ctx.disabled}
              title={t('Delete this stroke')}
              onClick={() => setStrokes(removeStroke(strokes, i))}
            >
              ✕
            </Button>
          </li>
        ))}
      </ul>
      <StrokeListGrip
        h={listH}
        setH={setListH}
        label={t('Drag to resize the stroke list')}
        title={t('Drag to resize the stroke list — double-click to reset')}
      />
    </section>
  );
}

export type ReshapeTab = 'face' | 'ratio' | 'brows' | 'eyes' | 'nose' | 'mouth';

const TABS: ReadonlyArray<{
  value: ReshapeTab;
  label: string;
  icon: React.ReactNode;
  groups: readonly GroupDef[];
}> = [
  { value: 'face', label: 'Face Shape', icon: <FaceShapeGlyph />, groups: FACE_SHAPE },
  { value: 'ratio', label: 'Face Ratio', icon: <FaceRatioGlyph />, groups: FACE_RATIO },
  { value: 'brows', label: 'Eyebrows', icon: <BrowGlyph />, groups: EYEBROWS },
  { value: 'eyes', label: 'Eyes', icon: <EyeGlyph />, groups: EYES },
  { value: 'nose', label: 'Nose', icon: <NoseGlyph />, groups: NOSE },
  { value: 'mouth', label: 'Mouth', icon: <MouthGlyph />, groups: MOUTH },
  /* KHÔNG CÒN TAB THỨ BẢY. Liquify đã lên khối dính ở đầu bảng (xem `LiquifyBar`) theo lệnh
     01/08. */
];

/** Hằng ngoài component: `[]` viết thẳng vào default prop là mảng MỚI mỗi lượt render. */
const EMPTY_ACTIVE: string[] = [];

export interface ReshapePanelProps extends PanelProps {
  /** Mười lớp vẽ đè đang bật. */
  layers?: OverlayLayers;
  onLayersChange?: (next: OverlayLayers) => void;
  /** Engine đã trả dữ liệu bốn loại contour chưa. */
  hasContourData?: boolean;
  /** Có khuôn mặt nào trong ảnh không — không có thì cả bảng mờ đi. */
  hasFace?: boolean;
  /** Thanh trượt con trỏ đang chạm, để chú giải hiện thêm ba dấu vùng ảnh hưởng. */
  activeSlider?: string[];
  /** Truyền để vỏ panel giữ tab khi đổi ảnh; bỏ trống thì panel tự nhớ. */
  tab?: ReshapeTab;
  onTabChange?: (tab: ReshapeTab) => void;
}

/** Các trường một hàng ghi — hàng đôi hai bên, hàng đơn một. */
function duongCua(row: RowDef): string[] {
  return row.kind === 'pair' ? [row.left, row.right] : row.kind === 'slider' ? [row.path] : [];
}

/**
 * Hàng nhận lý do KẸP HÌNH HỌC (TAY-A18). Kẹp ấy là một hệ số cho CẢ trường bóp mặt, không của thanh nào,
 * nên dòng lý do đứng dưới thanh người dùng vừa chạm; thanh ấy không ở tab này thì dưới thanh khác mặc định
 * đầu tiên của tab. Tab không có thanh nào khác mặc định thì không thanh nào ở đây «bị kẹp» ⇒ `null`.
 */
function hangDichHinhHoc(groups: readonly GroupDef[], hang: string | null, get: GetParam): string | null {
  const rows = groups.flatMap((g) => g.rows).filter((r) => duongCua(r).length > 0);
  const dich = rows.find((r) => hang !== null && duongCua(r).includes(hang))
    ?? rows.find((r) => (r.kind === 'pair' || r.kind === 'slider')
      && duongCua(r).some((p) => numberAt(get, p, r.default) !== r.default));
  return dich ? duongCua(dich)[0] : null;
}

/** Kính lúp trên khối trứng khuôn mặt — «soi» đúng nghĩa đen, không đụng bảy icon Liquify. */
function XrayGlyph() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor"
      strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <ellipse cx="6.5" cy="7" rx="3.2" ry="4.4" />
      <circle cx="10.5" cy="10.5" r="3" />
      <path d="M12.7 12.7L15 15" />
    </svg>
  );
}

export function ReshapePanel({
  tab, onTabChange, className,
  layers = DEFAULT_OVERLAY_LAYERS, onLayersChange,
  hasContourData = false, hasFace = true, activeSlider = EMPTY_ACTIVE,
  ...ctx
}: ReshapePanelProps) {
  const t = useT();
  const [tabLocal, setTabLocal] = React.useState<ReshapeTab>('face');
  const active = tab ?? tabLocal;
  const groups = (TABS.find((entry) => entry.value === active) ?? TABS[0]).groups;

  /* MỘT `set` BỌC NGOÀI, chỉ để hàng Thickness ghi được vào cả hai bờ chân mày — xem khối ghi
     chú `BROW_THICK_TWIN`. Mọi path khác đi thẳng, không rẽ nhánh, không tốn thêm một lượt ghi
     nào. Dựng thẳng chứ không `useMemo`: `ctx` vốn đã là object rest MỚI ở mỗi lượt render (nó
     là `{...props}` còn lại sau destructuring) nên memo hoá ở đây không giữ được tham chiếu nào
     — chỉ thêm một mảng deps để quên cập nhật. */
  /* TAY-A18 — engine vừa kẹp thanh nào: MỘT dòng gọn dưới đúng hàng ấy, theo khung nét MỚI NHẤT của ảnh
     đang mở (`lib/kepBopMat.ts`). Kẹp dải có số áp dụng thật; kẹp hình học chỉ có lý do, không có số thanh. */
  const photoId = useStore((x) => x.photoId);
  const kep = useKepBopMat((x) => (x.photoId === photoId ? x.kep : null));
  const hangCham = useKepBopMat((x) => x.hang);
  const dichHinhHoc = kep?.hinhHoc ? hangDichHinhHoc(groups, hangCham, ctx.get) : null;
  /* Cổng an toàn Head Pose hạ góc (`kep.dau`) — dưới hàng Head Pose vừa chạm, không thì hàng Head Pose khác 0 đầu tiên. */
  const dichDau = kep?.dau !== undefined ? hangDichHinhHoc(groups.filter((g) => g.id === 'reshape.headpose'), hangCham, ctx.get) : null;
  const ghiChu = kep ? (row: RowDef): string | null => {
    const phan: string[] = [];
    const so = (d: { yeuCau: number; apDung: number }) => ({ yeuCau: inSo(d.yeuCau), apDung: inSo(d.apDung) });
    if (row.kind === 'slider' && kep.dai[row.path]) {
      phan.push(t('Requested {yeuCau} · applied {apDung}', so(kep.dai[row.path])));
    } else if (row.kind === 'pair') {
      if (kep.dai[row.left]) phan.push(t('Left: requested {yeuCau} · applied {apDung}', so(kep.dai[row.left])));
      if (kep.dai[row.right]) phan.push(t('Right: requested {yeuCau} · applied {apDung}', so(kep.dai[row.right])));
    }
    if (kep.hinhHoc && dichHinhHoc !== null && duongCua(row)[0] === dichHinhHoc) {
      phan.push(kep.hinhHoc.chan
        ? t('Reshape is off in this frame: any amount of it would fold the image.')
        : t('Kept {giu}% of the reshape strength so the image does not fold.', { giu: kep.hinhHoc.giu }));
    }
    if (kep.dau !== undefined && dichDau !== null && duongCua(row)[0] === dichDau) {
      phan.push(t('Kept {giu}% of the head turn so the face does not fold.', { giu: kep.dau }));
    }
    return phan.length ? phan.join(' · ') : null;
  } : undefined;

  const paramCtx: PanelContext = {
    ...ctx,
    ghiChu,
    set: (path, value, phase, cach) => {
      ctx.set(path, value, phase, cach);
      datHangCham(path);
      const twin = BROW_THICK_TWIN[path];
      if (twin !== undefined) ctx.set(twin, value, phase, cach);
    },
  };

  const xrayOn = useStore((x) => x.sliderXray);
  const setXray = useStore((x) => x.setSliderXray);
  /* Hỏi cờ MỘT lần lúc panel mount — đủ tươi (engine đổi bản là app cũng khởi động lại phiên),
     và không biến mỗi lần đổi tab thành một lượt `/health`. */
  const [xrayReady, setXrayReady] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    void engineFeatures().then((features) => {
      if (live) setXrayReady(features.includes('regionXray'));
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className={className}>
      {/* DÍNH ĐẦU PANEL. Sáu tab này là thứ cho biết ĐANG NHÌN gì; cuộn xuống giữa gần năm mươi hàng
          thanh trượt mà mất chúng đi là mất luôn ngữ cảnh, và phải cuộn ngược lên chỉ để đổi tab.
          `-mx-5 px-5` kéo nền ra sát mép panel để chữ không lú ra hai bên khi cuộn qua dưới.

          CỤM LIQUIFY NẰM TRONG CHÍNH KHỐI NÀY — lệnh 01/08: *"nó nằm ở header, luôn hiện dù
          chuyển qua tab mặt hay mắt hay tab khác"*. Đổi tab không đụng gì tới nó. */}
      <div className="sticky top-0 z-10 -mx-5 mb-4 bg-surface px-5 pb-3">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <ChipTabs
              label="Reshape area"
              appearance="solidIcon"
              options={TABS.map((entry) => ({ value: entry.value, label: entry.label, icon: entry.icon }))}
              value={active}
              disabled={ctx.disabled}
              onChange={(next) => {
                setTabLocal(next);
                onTabChange?.(next);
              }}
            />
          </div>
          {/* «SOI VÙNG» ở lại panel dù cụm Overlay đã dời sang Control Center (ghi chú cuối
              file): nó là CHẾ ĐỘ LÀM VIỆC gắn với chính thao tác kéo thanh — bật xong là rê
              thanh nào thấy vùng thanh đó — chứ không phải một lớp soi AI bật ngắm toàn app.
              Chỉ hiện khi engine công bố cờ 'regionXray'; engine cũ thì nút này không tồn tại. */}
          {xrayReady ? (
            <Button
              variant={xrayOn ? 'primary' : 'secondary'}
              size="sm"
              className="shrink-0"
              disabled={ctx.disabled}
              aria-pressed={xrayOn}
              aria-label={t('Region X-ray')}
              title={t('Region X-ray')}
              onClick={() => setXray(!xrayOn)}
            >
              <XrayGlyph />
            </Button>
          ) : null}
        </div>
        {/* `paramCtx` cho cả ba, không phải chỉ cho `GroupList`: hai cụm Liquify chỉ ghi
            `liquify.strokes` nên bảng rẽ nhánh không chạm tới chúng, nhưng hai `ctx` khác nhau
            sống trong cùng một cây render là cái bẫy cho người đọc sau — một hôm ai đó thêm một
            hàng tham số vào `LiquifyBar` và nó im lặng đi đường không bọc. */}
        <LiquifyBar ctx={paramCtx} />
      </div>
      <GroupList groups={groups} ctx={paramCtx} />
      <LiquifyStrokeList ctx={paramCtx} />

      {/* KHUNG MẶT đã CHUYỂN NHÀ sang Control Center (section "Lớp phủ khuôn mặt") — yêu cầu
          trực tiếp của người dùng: "Phần Overlay và Overlay Key trong tab Facial Reshape cần
          được chuyển sang Control Center." Overlay giờ được coi là công cụ soi AI toàn app
          (landmark là xương sống của reshape, retouch lẫn makeup sau này), không còn là phụ
          kiện riêng của nhóm bóp mặt. Wiring nằm ở App.tsx → prop `overlaySlot` của
          `<ControlCenter/>`; panel này không render gì thêm ở đây nữa. */}
    </div>
  );
}
