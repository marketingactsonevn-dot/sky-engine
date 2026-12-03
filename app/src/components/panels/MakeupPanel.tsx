/**
 * MAKEUP — seven tabs, all with real controls: LIPS · CHEEKS · BROWS · CONTOUR (highlight +
 * contour) · EYES (mascara via `retouch/mascara.py` on an EyelashNet lash matte, eyeshadow, and the
 * upper-lid eyeliner group `EYELINER_GROUPS` — see `engine/tests/test_makeup_eyeliner.py`) ·
 * HAIR · LENS.
 *
 * Every control comes from a Boss-approved requirement (ombre lipstick + 4 finishes ·
 * highlight/contour extended from Dodge & Burn · cheeks and eyes split L/R · sticky Look row + part
 * chips) or a Boss order: B.1 hide Look · B.2 part icons · B.3 2-column palette · B.4 pick colour
 * from a product photo · B.5 ruler sliders · B.6 English source text. NOTHING here is invented.
 *
 * ==========================================================================================
 * B.6 — CHỮ GỐC LÀ TIẾNG ANH, TIẾNG VIỆT LÀ BẢN DỊCH
 * ==========================================================================================
 * Cả file này viết bằng tiếng Anh, kể cả TÊN MÀU trong bảng. Hạ tầng i18n (`lib/i18n.ts`) lấy
 * CHÍNH CÂU TIẾNG ANH làm khoá tra cứu, nên một chuỗi chưa có bản dịch vẫn hiện đúng bản gốc chứ
 * không bao giờ hiện khoá thô. Bảng `RowDef` không phải tự dịch: `<Group>` đưa cả bảng qua
 * `translateGroupDef()` trước khi vẽ. Chỗ nào panel này TỰ vẽ chữ (nhãn khu màu, nút, câu lỗi,
 * tên màu) thì gọi `t()` tại chỗ — xem `ColorSection`.
 *
 * ==========================================================================================
 * B.5 — MỌI THANH KÉO LÀ THANH RĂNG CƯA
 * ==========================================================================================
 * «tất cả các thanh slide kéo điều chỉnh trong makeup chuyển sang dùng UI thanh răng cưa như bên
 * tab Adjustment color» — lệnh nguyên văn. Thực hiện bằng cờ `ruler: true` trên từng hàng, và cờ
 * đó dẫn tới ĐÚNG `RulerStrip` mà White Balance / Color Grading đang dùng (`components/
 * RulerStrip.tsx`), không phải một bản sao. Một bản thước thứ hai là hai cảm giác kéo khác nhau
 * trên cùng một app, và là hai chỗ để sửa mỗi lần chỉnh quán tính.
 *
 * ==========================================================================================
 * BỐ CỤC (§D.21): hai tầng dính đầu panel + nội dung của MỘT bộ phận
 * ==========================================================================================
 *   1. Công tắc cả nhóm (§D.23) — tắt là engine BỎ QUA stage makeup, giá trị slider GIỮ
 *      NGUYÊN. Nó nằm trong khối sticky vì nó là nút "so có/không trang điểm" — thứ được bấm
 *      qua lại liên tục trong lúc đang cuộn giữa các slider.
 *   2. ChipTabs bộ phận — tám tab đúng thứ tự §D.21, từ 31/07 là ICON + NHÃN NGẮN (B.2).
 *      Đổi tab là đổi CÁI ĐANG NHÌN, không đụng giá trị (mọi tham số vẫn đi cùng mỗi lượt
 *      /preview).
 *
 * Hàng Look (Tự nhiên / Công sở / Dạ tiệc) từng là tầng thứ ba ở đây. B.1: «chưa cần mấy cái như
 * makeup công sở, dạ tiệc gì đó, tạm cất tính sau, không hiển thị» ⇒ CẤT THEO LỆNH 31/07 — code
 * giữ nguyên dạng comment ngay tại chỗ cũ của nó, xem `LOOKS` bên dưới.
 *
 * Khối sticky chép NGUYÊN các class của `ReshapePanel`/`PortraitPanel` (`top-0 z-10 -mx-5 mb-4
 * bg-surface px-5 pb-3`) — người dùng nhảy qua lại giữa ba section này, lệch một mức padding là
 * dải chip nhảy chỗ.
 *
 * ==========================================================================================
 * G2 (01/08) — MỖI MẶT MỘT BỘ MAKEUP RIÊNG: ENGINE XONG, UI CÒN NỢ HAI FILE DÙNG CHUNG
 * ==========================================================================================
 * Đại ca chốt 01/08: ảnh nhiều mặt thì CHỌN MẶT để áp makeup riêng từng người, chọn được cả
 * bằng cách bấm thẳng vào mặt trên ảnh lẫn bằng dãy ảnh nhỏ trong panel này.
 *
 * Phía engine đã có đủ: `MakeupParams.faces: list[FaceMakeup]` (mỗi entry là một bộ ĐẦY ĐỦ
 * kèm `index` = thứ tự mặt trong `landmarks.detect`, đã sắp theo IPD giảm dần), và
 * `makeup.apply/zone` nhận thêm tham số `index`. Preset cũ không có khoá `faces` ⇒ bộ phẳng
 * áp cho mọi mặt, ra ảnh TRÙNG BIT với bản trước (chứng minh bằng máy: 9/9 ảnh demo, so với
 * chính engine ở git HEAD).
 *
 * 02/08 — MÓN NỢ (1) ĐÃ TRẢ: `ParamPath` trong `lib/types.ts` nay khai được đường đi có CHỈ SỐ
 * MẢNG (`makeup.faces.0.lips.amount`), và dãy ảnh nhỏ chọn người sống trong chính file này —
 * xem `FaceStrip` + `useFaceScopedCtx` ở cuối. `writeParam` không phải sửa gì: nó vốn tách theo
 * TỪNG đoạn và có nhánh riêng cho mảng (`Array.isArray` → `slice()`), thêm từ vụ
 * `background.image_offset.0`.
 *
 * MÓN NỢ (2) ĐÃ TRẢ: bấm THẲNG vào mặt trên ảnh. `makeupFaceIndex` sống ở `useToolStore` để
 * dãy chip ở đây và lớp hộp mặt trong `components/Viewer.tsx` đồng bộ hai chiều (bấm vào một
 * mặt trên ảnh là chọn riêng người ấy, bấm lại là quay về bộ chung).
 *
 * ==========================================================================================
 * MÀU: HAI BẢNG, MỘT TRƯỜNG — VÀ TỪ ĐỢT 2 LÀ MỘT KHỐI DÙNG LẠI CHO MỌI NHÓM
 * ==========================================================================================
 * Đợt 1 chỉ có son nên khu màu viết cứng vào `makeup.lips.color`. Đợt 2 có bốn trường màu nữa
 * (má · mày · bắt sáng · tạo khối) và cả bốn cần ĐÚNG những thứ son đã cần: bảng app đặt tên
 * sẵn, bảng brand tự lưu có TÊN, ô hex + picker. Nên khu đó thành `<ColorSection>` nhận `path`
 * và `palette` — bảng brand (USP §B.9) vì thế dùng lại được cho mọi nhóm mà không chép một dòng.
 *
 * B.3 đổi HÌNH DẠNG của khu đó: «chỗ các tab màu, tôi không muốn để dạng tab bừa bộn như vậy,
 * cần chia thành 2 cột như 1 list màu» ⇒ mọi bảng màu giờ là DANH SÁCH 2 CỘT (`ColorList`), mỗi
 * dòng một màu: chấm tròn + tên + dấu ✓ khi đang chọn. Chip thả trôi `flex-wrap` bị bỏ: 14 chip
 * dài ngắn khác nhau xuống dòng tuỳ chiều rộng panel là đúng cái "bừa bộn" bị chỉ ra, và mắt
 * không quét được một cột nào cả.
 *
 * Bảng brand tách khoá THEO NHÓM (`BRAND_KEYS`): "Đỏ 999 Dior" là một thỏi son, nó không phải
 * một màu má và càng không phải một màu contour. Dồn chung một bảng là bắt người dùng lọc bằng
 * mắt mỗi lần chọn. Khoá của son GIỮ NGUYÊN tên cũ `makeup.lip_brand_palette.v1` — đổi tên khoá
 * là xoá sạch bảng màu Đại ca đã lưu từ đợt 1, và không có màn hình nào báo chuyện đó.
 *
 * Mọi bảng đều ghi về đúng MỘT trường dạng BGR 0..1 — convention `background.color`, phép đảo ở
 * `lib/bgr.ts`. Bảng brand là UI-STATE (localStorage), KHÔNG phải params: nó là kho màu dùng cho
 * mọi ảnh, không phải trạng thái của một tấm ảnh — đợt sau chuyển sang asset library thì chỉ đổi
 * chỗ lưu, không đổi schema params.
 *
 * Vì sao swatch có TÊN (khảo sát [24]): "chọn Hồng đất" là cách êkíp trao đổi ngoài đời, "kéo
 * swatch thứ 3 hàng 2" thì không. Giá trị mặc định của mỗi trường `color` trong TEMPLATE là đúng
 * hex của swatch ĐẦU BẢNG viết dạng n/255, để swatch đó tự sáng trạng thái đang-chọn khi mở app.
 *
 * ==========================================================================================
 * B.4 — MÀU TỪ ẢNH SẢN PHẨM: UI Ở ĐÂY, THUẬT TOÁN Ở ENGINE
 * ==========================================================================================
 * Nút «From product photo» của mỗi khu màu: chọn một ảnh sản phẩm → `POST /makeup/colors` →
 * engine trả các tông nổi bật kèm độ phủ → Đại ca CHỌN một tông và ĐẶT TÊN → nó vào đúng bảng
 * brand của nhóm đang mở. Đặt tên là bắt buộc, vì tên chính là lý do bảng brand tồn tại.
 *
 * Engine trả `hex` CHỮ HOA (`#E7B9B2`), còn `bgrToHex` của app trả chữ thường và trạng thái
 * đang-chọn so bằng `===` trên chuỗi. Mọi hex từ engine vì thế `toLowerCase()` NGAY tại cửa vào
 * — một chữ hoa lọt vào bảng là một màu không bao giờ sáng lên khi đang được dùng.
 *
 * KHÔNG NÚT CHẾT: engine đang chạy có thể là bản CŨ HƠN endpoint này (đúng tình trạng lúc dựng
 * màn hình: `POST /makeup/colors` trả 404 «không có route»). Nút vẫn bấm được và câu trả lời nói
 * đúng chuyện đang xảy ra — "engine chưa có, khởi động lại dịch vụ là chạy" — thay vì một lỗi đỏ
 * đọc như hỏng app.
 *
 * ==========================================================================================
 * KHOÁ L/R CỦA MÁ SỐNG Ở UI, ENGINE KHÔNG BIẾT GÌ
 * ==========================================================================================
 * `makeup.blush.amount_l` / `amount_r` là hai trường độc lập, y như `wrinkle.smile_line_*`. Nút
 * khoá nằm trong `PairSlider` và chỉ làm đúng một việc: ghi cả hai trường khi kéo một bên. Engine
 * nhận về hai con số và không bao giờ biết chúng có bị khoá hay không — đúng cách `ReshapePanel`
 * làm cho 20 cặp của nó, và là lý do một preset lưu ra vẫn đọc được bởi bản engine không có khái
 * niệm "khoá".
 */
/* ══════════════════════════════════════════════════════════════════════════════════════════
   «§» ANCHORS IN THIS FILE
   ══════════════════════════════════════════════════════════════════════════════════════════
   The citations «§A.4», «§B.7-8», «§C.15», «§D.16», «§D.21», «§E.26», «§G»… point at the
   **original Makeup-tab spec**, which is deleted and not in Git history. The index below is the
   only map left.

   Index: §A scope & principles · §B LIPS · §C the other groups · §D UI & behaviour (numbered
   13–24; §D.16 is «separate L/R: cheeks + eyes split left/right…») · §E engineering & acceptance
   (25–27) · §F colour-LUT session · §G status & rollout order.

   A few anchors like «§C3», «§H» belong to the **original feature table** (deleted at the same
   time, no copy left either) — a feature table lettered A…N.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

import React from 'react';
import { Check, CircleDot, Contrast, Flower, Pencil, Pipette, Plus, Scissors, Users, X } from 'lucide-react';

import { ColorPickerPopover } from '../ColorPickerPopover';
import { ApiError, makeupColors } from '../../lib/api';
import type { ProductColor } from '../../lib/api';
import { bgrToHex, hexToBgr } from '../../lib/bgr';
import { useT } from '../../lib/i18n';
import type { TFunction } from '../../lib/i18n';
import { pickOnePath } from '../../lib/pick';
/* Ba «look» một chạm (S6-look, 08/09) — bảng số và mọi lý lẽ nằm trong chính file đó. */
import { MAKEUP_LOOKS } from '../../lib/looks.makeup';
import type { MakeupLookId } from '../../lib/looks.makeup';
import type { MakeupFaceParams, MakeupGroupSet, ParamPath } from '../../lib/types';
/* Panel đọc THẲNG store cho đúng hai thứ mà `PanelProps` không mang: hộp bao từng khuôn mặt
   (`faceGeom`) và ảnh xem trước để cắt ô mặt. Cùng đường mà `PortraitPanel` đã đi cho cụm công
   cụ vá — panel tự lấy phần của mình, vỏ app không phải mọc thêm một sợi dây cho mỗi panel. */
import { useStore } from '../../store/useStore';
import { useToolStore } from '../../store/useToolStore';
import { Button, Chip, Divider, IconButton, SectionLabel, Switch } from '../ui';
import { cn } from '../ui/cn';
import { nhanTheoChu } from '../ui/capsTracking';
import { BrowGlyph, EyeGlyph, MouthGlyph } from './FaceGlyphs';
import { ChipTabs, GroupList, Section } from './Group';
import type { GetParam, GroupDef, PanelContext, PanelProps, RowDef } from './Group';

/**
 * Đường dẫn tham số, kiểm bằng compiler qua `satisfies` — sai một chữ so với `ParamPath`
 * (mirror của params.py) là lỗi build, không phải một slider im lặng.
 *
 * Bảng PHẲNG với tiền tố trong tên khoá, không lồng theo bộ phận: `satisfies Record<string,
 * ParamPath>` chỉ kiểm được một tầng, và cái nó kiểm chính là thứ duy nhất đáng kiểm ở đây.
 */
const P = {
  enabled: 'makeup.enabled',

  lipAmount: 'makeup.lips.amount',
  lipColor: 'makeup.lips.color',
  lipStyle: 'makeup.lips.style',
  lipSpread: 'makeup.lips.spread',
  lipFinish: 'makeup.lips.finish',
  lipGloss: 'makeup.lips.gloss',
  lipEdgeSoft: 'makeup.lips.edge_soft',

  blushLeft: 'makeup.blush.amount_l',
  blushRight: 'makeup.blush.amount_r',
  blushColor: 'makeup.blush.color',

  eyeshadowLeft: 'makeup.eyeshadow.amount_l',
  eyeshadowRight: 'makeup.eyeshadow.amount_r',
  eyeshadowColor: 'makeup.eyeshadow.color',

  browAmount: 'makeup.brow.amount',
  browColor: 'makeup.brow.color',

  highlightAmount: 'makeup.highlight.amount',
  highlightColor: 'makeup.highlight.color',

  contourAmount: 'makeup.contour.amount',
  contourColor: 'makeup.contour.color',

  mascaraLeft: 'makeup.mascara.amount_l',
  mascaraRight: 'makeup.mascara.amount_r',
  mascaraLowerLeft: 'makeup.mascara.lower_l',
  mascaraLowerRight: 'makeup.mascara.lower_r',
  mascaraColor: 'makeup.mascara.color',

  hairAmount: 'makeup.hair.amount',
  hairColor: 'makeup.hair.color',

  lensLeft: 'makeup.lens.amount_l',
  lensRight: 'makeup.lens.amount_r',
  lensColor: 'makeup.lens.color',
  lensLimbal: 'makeup.lens.limbal',

  /* Kẻ mắt mí trên — nhóm thứ mười (05/09, mục 3.5). Tên trường khớp `EyelinerParams`. */
  eyelinerLeft: 'makeup.eyeliner.amount_l',
  eyelinerRight: 'makeup.eyeliner.amount_r',
  eyelinerColor: 'makeup.eyeliner.color',
  eyelinerWing: 'makeup.eyeliner.wing',

  /* Làm trắng răng — nhóm thứ mười một (MK-02, 18/09). Tên trường khớp `TeethParams`. */
  teethWhiten: 'makeup.teeth.whiten',
  teethBrighten: 'makeup.teeth.brighten',

  /* Mắt — nhóm thứ mười hai (MK-03, 18/09). Tên trường khớp `EyeParams`. */
  eyeWhiteLeft: 'makeup.eye.white_l',
  eyeWhiteRight: 'makeup.eye.white_r',
  eyeBrightLeft: 'makeup.eye.bright_l',
  eyeBrightRight: 'makeup.eye.bright_r',

  /** CẢ MẢNG bộ riêng từng mặt — xem `FaceStrip`. Không phải một trường lá. */
  faces: 'makeup.faces',
} as const satisfies Record<string, ParamPath>;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TÁM BỘ PHẬN (§D.21) — bốn tab HOẠT ĐỘNG, bốn tab nói rõ mình thuộc đợt nào
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export type MakeupTab = 'lips' | 'cheek' | 'eyes' | 'brow' | 'hair' | 'lens' | 'sculpt';

/**
 * B.2 — «icon chuẩn cho từng bộ phận thay vì chữ/tab thô».
 *
 * HAI BỘ HÌNH, VÀ RANH GIỚI GIỮA CHÚNG LÀ "BỘ ẤY CÓ NÓI ĐƯỢC BỘ PHẬN NÀY KHÔNG":
 *
 *   · MÔI · MẮT · MÀY dùng ĐÚNG pictogram mà tab Reshape đang dùng cho chính ba bộ phận đó
 *     (`FaceGlyphs`, artwork Đại ca gửi). Cùng một bộ phận phải là cùng một hình ở mọi tab —
 *     người dùng học hình một lần. Ngoài ra lucide KHÔNG có môi, KHÔNG có lông mày; và icon
 *     `Eye` của lucide đã mang nghĩa khác trong chính app này (nút ẩn/hiện nhóm ở `Group.tsx`),
 *     nên mượn nó cho tab Mắt là dạy người dùng một nghĩa thứ hai cho cùng một hình.
 *
 *   · MÁ · TÓC · LENS · KHỐI không có pictogram nào trong repo, nên lấy lucide — bộ đã
 *     dùng khắp app. Lý do từng hình:
 *       Flower      má hồng = sắc hồng phủ trên gò má. Không lấy `Brush`/`Paintbrush`: `Brush`
 *                   đã là nút "tô mask cho nhóm này" ở `Group.tsx`/`ColorPanel.tsx`.
 *       Scissors    quy ước "tóc/salon" mà mọi người đọc được. Không đụng tab Crop (Crop dùng
 *                   chính icon `Crop`), nên không có hai nghĩa cho một hình.
 *       CircleDot   vòng ngoài + tâm = mống mắt và đồng tử, đúng hình một chiếc lens.
 *       Contrast    nửa sáng nửa tối = bắt sáng và tạo khối, đúng nghĩa dodge & burn của tab.
 *
 * Cả bảy tab đều SỐNG (mascara 31/07, tóc + lens 02/08): nhánh `pending`/callout «đang làm» của
 * bản đầu đã xoá 04/09 — một nhánh không tab nào đi qua là mã chết, và một cái callout chờ sẵn là
 * một lời mời quay lại thứ đã bỏ.
 *
 * TAB LUT ĐÃ RỜI KHỎI ĐÂY (B.7 — «LUT màu tách ra tab riêng, đặt dưới tab Reshape»). Nó không bị
 * xoá mà được THAY BẰNG MỘT CHỖ TỐT HƠN: section `lut` trên Rail, panel `LutPanel.tsx`, với toàn
 * bộ kho `.cube` của `vendor/luts` chứ không còn là một callout hứa hẹn. Cùng icon `SwatchBook`
 * đã chọn ở đây, dọn sang Rail cùng lý do của nó. Makeup từ nay KHÔNG còn tab LUT.
 */
const TABS: ReadonlyArray<{
  value: MakeupTab;
  label: string;
  icon: React.ReactNode;
}> = [
  { value: 'lips', label: 'Lips', icon: <MouthGlyph /> },
  { value: 'cheek', label: 'Cheeks', icon: <Flower /> },
  { value: 'eyes', label: 'Eyes', icon: <EyeGlyph /> },
  { value: 'brow', label: 'Brows', icon: <BrowGlyph /> },
  /* TÓC và LENS đo lại sau khi nối (02/08), qua `pipeline.apply` thật trên ba ảnh demo:
         makeup.hair.amount = 100   →  206k–327k px đổi,  maxΔ 30,2–38,7/255
         makeup.lens (l+r)  = 100   →  747–822 px đổi,    maxΔ 44,2–50,5/255
     và cả hai ở 0 ra ĐÚNG 0 px đổi. */
  { value: 'hair', label: 'Hair', icon: <Scissors /> },
  { value: 'lens', label: 'Lens', icon: <CircleDot /> },
  { value: 'sculpt', label: 'Sculpt', icon: <Contrast /> },
];

/* BA LOOK — MỞ LẠI 08/09 (mục S6-look), sau khi bị CẤT theo lệnh 31/07 (B.1: «chưa cần mấy cái
   như makeup công sở, dạ tiệc gì đó, tạm cất tính sau, không hiển thị»).

   Comment cũ ở đây hứa «mở lại là mở đúng thứ đã duyệt, không phải nhớ lại từ đầu». Lời hứa ấy
   KHÔNG giữ được và phải nói thẳng: nó chỉ giữ lại ba CÁI TÊN, còn bộ SỐ nằm ở
   §D.20 của đặc tả tab Makeup gốc — file đã bị xoá trong lần dọn docs, và bản đọc lại trong lịch
   sử git cũng đã mất. Bộ số đang chạy là bộ DỰNG MỚI 08/09, chưa qua mắt Boss.

   Bài học để lần sau đừng lặp: cất một tính năng dạng comment thì phải cất CẢ BỘ SỐ vào comment
   ấy, chứ trỏ sang một file spec là trỏ vào thứ sẽ bị dọn.

   Bảng số + lý lẽ từng con số: `src/lib/looks.makeup.ts` (số thật ở `looks.makeup.json`, dùng
   chung với cổng engine). Hàng chip nằm trong khối sticky của `MakeupPanel`, đúng chỗ cũ. */

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TAB MÔI — bảng điều khiển (§B.7–8 + lệnh «độ lan viền» 31/07)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Nhóm "Lipstick" dựng LẠI MỖI LƯỢT RENDER vì hai hàng của nó có điều kiện: Spread chỉ hiện khi
 * ombre, Shine chỉ hiện khi gloss (§B.7–8 — "slider độ lan" thuộc riêng kiểu lòng môi). ẨN
 * chứ không disable: một thanh mờ vẫn chiếm một hàng và vẫn đòi người dùng hiểu vì sao nó mờ,
 * còn một thanh chỉ-hiện-đúng-lúc thì tự giải thích. Reset nhóm vẫn đúng nhờ `defaultsOf` đi
 * trên chính mảng này: reset đưa style về `full` thì hai hàng điều kiện cũng không còn lý do
 * tồn tại.
 */
function lipsGroups(get: GetParam): readonly GroupDef[] {
  const ombre = get(P.lipStyle) === 'ombre';
  const glossy = get(P.lipFinish) === 'gloss';

  const rows: RowDef[] = [
    {
      kind: 'choice',
      label: 'Coverage',
      path: P.lipStyle,
      default: 'full',
      options: [
        { value: 'full', label: 'Full lips', title: 'Even color across the whole lip' },
        { value: 'ombre', label: 'Inner lips', title: 'Korean ombre — dense at the core around the mouth line, fading out to the edge' },
      ],
    },
    ...(ombre
      ? [{
          kind: 'slider',
          /* KHÔNG đặt là "Spread" trơn: chữ đó đã là nhãn của Gradient Spread bên Background, và
             hai nghĩa khác nhau dùng chung một câu tiếng Anh là dùng chung một bản dịch — cách
             chắc chắn nhất để "Độ loe" của gradient rơi vào giữa panel son. */
          label: 'Ombre Spread',
          path: P.lipSpread,
          polarity: 'unipolar',
          ruler: true,
          default: 50,
          /* Nói thẳng nó KHÁC "Edge Softness" ở chỗ nào: hai hàng cùng họ tên trong một nhóm là
             chỗ duy nhất của panel này mà một tooltip thôi không đủ — `hint` GIỮ thường trực
             (04/09), bài giảng dài vào chấm «?». */
          info: 'How far the ombre fades toward the lip line — this happens INSIDE the lip, and only means something for Inner lips',
          hint: 'Dense core fading out to the rim. Not «Edge Softness» — that one is the lipstick edge bleeding OUTSIDE the lip.',
        } as const]
      : []),
    {
      kind: 'choice',
      label: 'Finish',
      path: P.lipFinish,
      default: 'tint',
      options: [
        { value: 'tint', label: 'Sheer Tint', title: 'Keeps the lip’s own gloss — the lightest finish' },
        { value: 'matte', label: 'Matte', title: 'Flat lipstick — highlights pulled down, under control' },
        { value: 'velvet', label: 'Velvet', title: 'Between a sheer tint and a matte' },
        { value: 'gloss', label: 'Gloss', title: 'Glossy lipstick — adds a skintone-style shine map' },
      ],
    },
    ...(glossy
      ? [{
          kind: 'slider',
          label: 'Shine',
          path: P.lipGloss,
          polarity: 'unipolar',
          ruler: true,
          default: 50,
          title: 'Strength of the shine map behind the Gloss finish',
        } as const]
      : []),
    /* «cần có cho feadthe mờ mờ lan nhẹ ra ở phần viền cho tự nhiên» — lệnh nguyên văn 31/07.
       Đứng NGAY DƯỚI cụm màu/finish vì nó là thuộc tính của MÉP son, không phải của lượng son:
       người ta chọn màu, chọn finish, rồi mới chỉnh mép. Trên "Amount" vì cường độ là núm cuối
       cùng được kéo — nó nhân với tất cả những thứ phía trên. */
    {
      kind: 'slider',
      label: 'Edge Softness',
      path: P.lipEdgeSoft,
      polarity: 'unipolar',
      ruler: true,
      default: 35,
      /* MŨI TEXT2 (29/08): hint rút 98 → ~50 ký. Nó tồn tại để PHÂN BIỆT với «Độ lan» của ombre
         (lan BÊN TRONG môi) — vế «NGOÀI môi» + hai mốc 0/100 là đủ cho việc ấy. Câu giảng đầy đủ
         về đường landmark KHÔNG mất: nó dời lên `title` (tooltip của hàng), nhập với ý IPD cũ. */
      info: 'The lipstick edge bleeds softly past the lip instead of stopping dead on the landmark line. Feathering is measured in IPD so it holds its proportion at any image size.',
      hint: 'Bleeds OUTSIDE the lip — 0 a knife edge, 100 the widest.',
    },
    {
      kind: 'slider',
      label: 'Amount',
      path: P.lipAmount,
      polarity: 'unipolar',
      ruler: true,
      default: 0,
      /* Lip lightness FOLLOWS THE SWATCH (GPUPixel port) — the «?» text must say so, because it is
         the first visible change from older builds (brick red at 100 no longer turns coral). */
      info: '0 leaves the lips untouched. 100 is the "natural" ceiling (a rich professional tint) — the knob that raises that ceiling lives in Control Center. Depth follows the swatch: a deep shade darkens the lip like real pigment, a pale one barely does.',
    },
  ];

  rows.push({ kind: 'slider', label: 'Reduce source lip colour', path: 'makeup.lips.reduce_colour', polarity: 'unipolar', ruler: true, default: 0,
    info: 'Gently reduces colour already present in the photo before adding lipstick. Preserves brightness and texture. This is manual colour attenuation, not recovery of bare lips.' });
  return [{ id: 'makeup.lips', title: 'Lipstick', defaultOpen: true, rows }];
}

/**
 * LÀM TRẮNG RĂNG — nhóm THỨ MƯỜI MỘT (MK-02, 18/09). Engine `makeup._teeth` + `makeup.teeth_mask`.
 *
 * VÌ SAO NẰM Ở TAB MÔI CỦA MAKEUP chứ không ở Portrait: yêu cầu là «chỉ răng của người ĐƯỢC CHỌN
 * đổi», mà chỉ makeup có bộ riêng từng mặt (`FaceStrip` + đường `makeup.faces.N.`) — tham số
 * Portrait không có per-face. Răng thuộc cùng vùng miệng với son nên tab Môi là chỗ tay tìm tới.
 * Đứng SAU bảng màu son: «Lip Color» là của nhóm Lipstick ngay trên nó, chen vào giữa là tách thanh
 * son khỏi màu son. Reset nhóm đến từ `GroupList`/`defaultsOf` (hai thanh về 0 = ảnh gốc từng bit).
 */
const TEETH_GROUPS: readonly GroupDef[] = [
  {
    id: 'makeup.teeth',
    title: 'Teeth Whitening',
    defaultOpen: true,
    info: 'Only acts where teeth are clearly visible on this face — a closed or barely parted mouth is left untouched, and gums, tongue and lips are never brightened. Braces removal or reshaping teeth is not part of this tool.',
    rows: [
      {
        kind: 'slider',
        label: 'Yellow Reduction',
        path: P.teethWhiten,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        info: 'Pulls the yellow cast out of the enamel without touching its brightness, so tooth shading and the gaps between teeth stay exactly as shot. A little ivory is always kept — teeth never turn blue or grey.',
      },
      {
        kind: 'slider',
        label: 'Teeth Brightness',
        path: P.teethBrighten,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        info: 'Lifts the teeth gently; highlights are protected so they never burn out. The ceiling of both sliders lives in Control Center.',
      },
    ],
  },
];

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TAB MÁ · MÀY · KHỐI — hằng ngoài component, không hàng nào có điều kiện
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Cặp L/R + nút khoá là `kind: 'pair'` sẵn có, KHÔNG phải hai hàng slider đặt cạnh nhau: cả cơ
 * chế khoá, cờ chặn đệ quy, và double-click-trả-cả-hai-bên-về-mặc-định đều đã nằm trong
 * `PairSlider`. Dựng lại bằng tay ở đây là dựng lại ba thứ đó và làm sai một trong ba. Cờ
 * `ruler` đi xuyên qua nó tới hai `RulerStrip` cỡ `sm` — B.5 nói "tất cả các thanh", cặp L/R
 * cũng là thanh.
 *
 * `unipolar` — má hồng là một LƯỢNG phấn, không có chiều âm. Cặp unipolar thứ hai của cả app,
 * sau `wrinkle.smile_line_*`; đúng lý do vì sao `polarity` phải khai chứ không suy từ "có L/R".
 */
/**
 * PHẤN MẮT — dải mí trên, hai bên chỉnh riêng.
 *
 * `unipolar` cùng lẽ với má hồng: đây là một LƯỢNG phấn, không có chiều âm. Kéo về 0 là sạch
 * mặt, không có "phấn mắt âm".
 *
 * Bề CAO của dải là núm engine (`makeup_lid_reach`), không phải núm người dùng — cố ý theo đúng
 * lệ của Highlight/Contour. Lý do đo được: trên ảnh mẫu, khe từ mí lên mày chỉ 0,072–0,147 IPD,
 * nên gần như luôn là CHÂN MÀY quyết định trần chứ không phải con số người dùng gõ vào.
 */
const EYESHADOW_GROUPS: readonly GroupDef[] = [
  {
    id: 'makeup.eyeshadow',
    title: 'Eyeshadow',
    defaultOpen: true,
    rows: [
      { kind: 'pair', label: 'Reduce source eyelid colour', left: 'makeup.eyeshadow.reduce_l', right: 'makeup.eyeshadow.reduce_r', polarity: 'unipolar', ruler: true, default: 0,
        info: 'Gently moves region colour towards other visible facial skin, before new makeup. Keeps brightness and texture. Does not remove eyeliner, glitter or reconstruct bare skin.' },
      {
        kind: 'pair',
        label: 'Amount',
        left: P.eyeshadowLeft,
        right: P.eyeshadowRight,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        info: 'Two eyes, two numbers — on purpose. The eye further from the lens usually needs a little more to balance the perspective, and an eye half-covered by hair looks wrong if you match it to the other one.',
      },
    ],
  },
];

/**
 * MẮT — nhóm THỨ MƯỜI HAI (MK-03, 18/09). Engine `makeup._eye_enhance` + `makeup.sclera_mask`.
 *
 * TWO PAIRED SLIDERS, not two single ones: the control is «Brightness L/R», and the measured
 * reason is that two eyes in one photo are rarely equally bright — one catches the key light, the
 * other sits in the nose's shadow. It uses `kind: 'pair'` like Eyeshadow/Mascara, so the hand
 * already knows the gesture.
 *
 * Đứng CUỐI tab Mắt, sau kẻ mắt: ba nhóm trên là TRANG ĐIỂM (đặt thêm một lớp lên mắt), nhóm này
 * là CHỈNH chính con mắt — hai việc khác nhau, và việc chỉnh nên nằm dưới việc trang điểm để
 * người dùng không tưởng nó là một màu phấn nữa.
 */
const EYE_GROUPS: readonly GroupDef[] = [
  {
    id: 'makeup.eye',
    title: 'Eye Clarity',
    defaultOpen: true,
    info: 'Adjusts the visible white and iris. New corrections start at zero and work independently for each eye. Closed eyes or eyes without enough visible white are skipped. Catchlights add a reflection; they do not replace existing reflections.',
    rows: [
      {
        kind: 'pair',
        label: 'Eye White',
        left: P.eyeWhiteLeft,
        right: P.eyeWhiteRight,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        info: 'Takes the yellow or red cast out of the white of the eye and lifts it very slightly. The ceiling is deliberately low — an eye white brighter than the brightest skin is the edit everyone spots. A little ivory is always kept, and the red vessels stay where they are.',
      },
      {
        kind: 'pair',
        label: 'Eye Brightness',
        left: P.eyeBrightLeft,
        right: P.eyeBrightRight,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        info: 'Opens up the whole eye — white and iris together, so the iris never ends up as a dark disc in a lifted white. Two numbers because one eye is usually in the shadow of the nose. The ceiling of both sliders lives in Control Center.',
      },
      { kind: 'pair', label: 'Red-eye Removal', left: 'makeup.eye.red_eye_l', right: 'makeup.eye.red_eye_r', polarity: 'unipolar', ruler: true, default: 0,
        info: 'Reduces red flash reflections only inside the pupil. Neutral highlights and the iris colour are preserved. Closed or covered eyes are skipped.' },
      { kind: 'pair', label: 'Iris Detail', left: 'makeup.eye.iris_detail_l', right: 'makeup.eye.iris_detail_r', polarity: 'unipolar', ruler: true, default: 0,
        info: 'Enhances existing iris texture gently. Does not generate missing detail or change eye shape. Use a small amount on noisy photos.' },
      { kind: 'choice', label: 'Catchlight Shape', path: 'makeup.eye.catchlight_style', default: 'round', options: [
        { value: 'round', label: 'Round reflection' }, { value: 'softbox', label: 'Softbox reflection' },
        { value: 'window', label: 'Window reflection' }, { value: 'ring', label: 'Ring reflection' },
        { value: 'strip', label: 'Strip reflection' }, { value: 'double', label: 'Double reflection' },
      ] },
      { kind: 'pair', label: 'Catchlight Amount', left: 'makeup.eye.catchlight_l', right: 'makeup.eye.catchlight_r', polarity: 'unipolar', ruler: true, default: 0,
        info: 'Adds a small studio reflection inside each visible iris. Both eyes share the same light direction. Start low to match the photo lighting.' },
    ],
  },
];

const BLUSH_GROUPS: readonly GroupDef[] = [
  {
    id: 'makeup.blush',
    title: 'Blush',
    defaultOpen: true,
    /* §C.15 — Blush và «Rosy Complexion» ĐỘC LẬP nhưng dùng chung mask má. Hai núm nằm ở hai
       section khác nhau và người dùng sẽ tự hỏi mình có đang cộng dồn hai lần không — hỏi một
       lần, nên là chấm «?» ở header (04/09), không phải một đoạn văn thường trực. */
    info: 'Blush and «Rosy Complexion» over in Portrait share the cheek mask but stay independent: Rosy pushes the SKIN tone, Blush is a powder layer in a color you choose — a soft patch on the cheekbone that fades in every direction.',
    rows: [
      { kind: 'pair', label: 'Reduce source cheek colour', left: 'makeup.blush.reduce_l', right: 'makeup.blush.reduce_r', polarity: 'unipolar', ruler: true, default: 0,
        info: 'Gently moves region colour towards other visible facial skin, before new makeup. Keeps brightness and texture. Does not remove eyeliner, glitter or reconstruct bare skin.' },
      {
        kind: 'pair',
        label: 'Amount',
        left: P.blushLeft,
        right: P.blushRight,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        info: 'The link button between the two rulers: drag one side and the other follows. The link lives in the UI — the engine only ever receives two numbers and knows nothing about it.',
      },
    ],
  },
];

/**
 * UPPER-LID EYELINER — the tenth group. Engine `makeup._eyeliner`.
 *
 * The stroke follows the real upper lash line: thin at the inner corner, thickening toward the
 * tail, with the tail lifted 28° by the «Wing» slider. Upper lid only — lower-lid liner on a
 * portrait reads as dark circles. L/R are separate, like eyeshadow; thickness, wing and softness
 * are engine knobs.
 */
const EYELINER_GROUPS: readonly GroupDef[] = [
  {
    id: 'makeup.eyeliner',
    title: 'Eyeliner',
    defaultOpen: true,
    info: 'Upper lid only — a lower line reads as a dark circle in a portrait. The line hugs this face’s real lash line: thin at the inner corner, fuller toward the tail, and it never enters the eye or climbs onto the brow.',
    rows: [
      {
        kind: 'pair',
        label: 'Amount',
        left: P.eyelinerLeft,
        right: P.eyelinerRight,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        info: 'Two eyes, two numbers — the eye further from the lens is usually lined a touch heavier to balance the perspective. The link button ties the two rulers together.',
      },
      {
        kind: 'slider',
        label: 'Wing',
        path: P.eyelinerWing,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        info: 'Length of the flick past the outer corner, along the lash line and tilted up. 0 stops the line at the corner; a wing is a look, not a default.',
      },
    ],
  },
];

/**
 * MẮT — MASCARA (engine: matte TỪNG SỢI MI của chính người trong ảnh, không phải sprite dán).
 *
 * HAI cặp L/R, cùng `kind: 'pair'` + nút khoá đồng bộ như Blush (§D.16 "má + mắt tách
 * trái/phải, kèm khoá đồng bộ như wrinkle") — khoá sống ở UI, engine chỉ nhận bốn con số.
 * Mi DƯỚI mặc định 0 theo chốt của Đại ca "làm luôn, tắt sẵn": chuốt mi dưới là một look
 * có chủ ý, không phải mặc định của ảnh studio. `ruler` theo B.5 — "tất cả các thanh".
 */
const MASCARA_GROUPS: readonly GroupDef[] = [
  {
    id: 'makeup.mascara',
    title: 'Mascara',
    defaultOpen: true,
    rows: [
      {
        kind: 'pair',
        label: 'Upper Lashes',
        left: P.mascaraLeft,
        right: P.mascaraRight,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        /* Nói thẳng cái giá của lượt đầu: model matte chạy ~1.5 s mỗi mắt MỘT LẦN cho mỗi
           ảnh, các lần kéo sau chỉ còn blend. Không nói thì 3 giây đầu đọc y như app treo. */
        info: 'Darkens and thickens the real upper lashes on their own matte — no stamped-on lash sprite. The first drag on a photo runs the lash model (~1.5 s per eye, once) — after that the sliders respond instantly.',
      },
      {
        kind: 'pair',
        label: 'Lower Lashes',
        left: P.mascaraLowerLeft,
        right: P.mascaraLowerRight,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        info: 'Lower lashes ship OFF (0) — coating them is a deliberate look, not a portrait default',
      },
    ],
  },
];

const BROW_GROUPS: readonly GroupDef[] = [
  {
    id: 'makeup.brow',
    title: 'Eyebrow Tint',
    defaultOpen: true,
    rows: [
      {
        kind: 'slider',
        label: 'Amount',
        path: P.browAmount,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        /* Brows are SHARED by both sides (§D.16) — there is no L/R pair here, and that is a
           deliberate decision, not a forgotten pair. */
        info: '0 leaves the brows untouched. Lowers L* and shifts the hue on the brow mask — it darkens the hairs that are there, it does not draw new ones. Shared by both brows (§D.16)',
      },
    ],
  },
];

const HIGHLIGHT_GROUPS: readonly GroupDef[] = [
  {
    id: 'makeup.highlight',
    title: 'Highlighter',
    defaultOpen: true,
    /* §A.4: đây KHÔNG phải một hệ khối thứ hai. Người dùng phải biết điều đó trước khi kéo, nếu
       không họ sẽ đi tìm "vì sao bắt sáng không ăn" trong khi Sculpt bên Portrait đang ở 0. */
    info: 'These two share their region system with «Sculpt (Dodge & Burn)» on the Portrait tab — Sculpt decides WHERE the light and shadow fall, this decides what color they carry.',
    rows: [
      {
        kind: 'slider',
        label: 'Amount',
        path: P.highlightAmount,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        info: 'The color added into the DODGE side of Sculpt — nose bridge, cheekbones, cupid’s bow, chin',
      },
    ],
  },
];

/**
 * TÓC — MỘT thanh cho cả mái, không tách L/R (§D.16 xếp tóc vào nhóm "chung" với môi và mày).
 *
 * `title` phải nói ra GIỚI HẠN chứ không chỉ nói công dụng: engine trộn trong Lab và GIỮ L*, nên
 * nó đổi được SẮC mà không đổi được ĐỘ SÁNG. Người kéo hết cỡ một màu vàng lên mái tóc đen sẽ ra
 * một tông ô-liu trầm; nếu câu tooltip không nói trước thì họ kết luận thanh này hỏng. Đó cũng là
 * lý do `APP_HAIR_COLORS` không có swatch bạch kim nào.
 */
const HAIR_GROUPS: readonly GroupDef[] = [
  {
    id: 'makeup.hair',
    title: 'Hair Color',
    defaultOpen: true,
    /* Vì sao bảng không có bạch kim/vàng bạch — câu này thuộc về CẢ tab, không thuộc một hàng
       nào, nên nó là chấm «?» của header nhóm (04/09). */
    info: 'No platinum or bleach blonde in this palette: the dye keeps the original brightness of the hair, so a light shade on dark hair comes out as a muted version of itself, never as blonde. Lifting dark hair needs a bleaching step the engine does not have.',
    rows: [
      {
        kind: 'slider',
        label: 'Amount',
        path: P.hairAmount,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        /* Nói ra chuyện engine chạy trên khung đầy đủ: lần kéo đầu tốn ~280 ms vì phải tách
           mái tóc, các nấc sau còn ~55–67 ms. Không nói thì nấc đầu đọc như app khựng. */
        info: 'Dyes the whole head one color while every strand, rim light and shadow stays — it changes the SHADE, not the brightness, so a dark head of hair stays dark. The first drag segments the hair on the FULL frame (~0.3 s, once per photo) — after that the slider responds in about 60 ms.',
      },
    ],
  },
];

/**
 * LENS — HAI biên độ L/R có khoá đồng bộ (cùng lệ với Blush và Mascara, §D.16), MỘT màu chung,
 * và một thanh `limbal`.
 *
 * `limbal` KHÔNG phải bề rộng vành mà là ĐỘ ĐẬM của nó — bề rộng suy từ bán kính mống mắt nên
 * nó tự đúng ở mọi khổ ảnh. Mặc định 35 chứ không 0: lens thật luôn có vành này, thiếu nó thì
 * mống mắt đổi màu trông như một đĩa màu dán.
 */
const LENS_GROUPS: readonly GroupDef[] = [
  {
    id: 'makeup.lens',
    title: 'Contact Lenses',
    defaultOpen: true,
    info: 'Natural shades only — this is a studio portrait tab. The iris keeps its own fibres and its own gradient, so the eye still reads as an eye at 100%.',
    rows: [
      {
        kind: 'pair',
        label: 'Amount',
        left: P.lensLeft,
        right: P.lensRight,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        info: 'Recolors the iris and keeps its real texture — the pupil and the catchlight are held out so neither picks up a tint. The link button between the two rulers: drag one side and the other follows. The link lives in the UI — the engine only ever receives two numbers.',
      },
      {
        kind: 'slider',
        label: 'Limbal Ring',
        path: P.lensLimbal,
        polarity: 'unipolar',
        ruler: true,
        default: 35,
        info: 'How DARK the ring around the edge of the iris is — its width follows the iris, so it holds at any image size. 0 reads as a flat colored disc; a real lens always has this ring',
      },
    ],
  },
];

const CONTOUR_GROUPS: readonly GroupDef[] = [
  {
    id: 'makeup.contour',
    title: 'Contour',
    defaultOpen: true,
    rows: [
      {
        kind: 'slider',
        label: 'Amount',
        path: P.contourAmount,
        polarity: 'unipolar',
        ruler: true,
        default: 0,
        info: 'The color added into the BURN side of Sculpt — cheek hollows, the sides of the nose, the jawline',
      },
    ],
  },
];

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẢNG MÀU CỦA APP — màu THẬT, có tên gọi được (§B.10, khảo sát [24])
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface NamedColor {
  /** Tên tiếng Anh — cũng là KHOÁ dịch. Bản Việt nằm trong `lib/i18n.ts`, mục Makeup. */
  name: string;
  hex: string;
}

/**
 * Hex viết THƯỜNG ở cả năm bảng: `bgrToHex` trả chữ thường, và trạng thái đang-chọn của swatch so
 * bằng `===` trên chuỗi. Một chữ hoa lọt vào là một swatch không bao giờ sáng.
 */

/**
 * SON — trải đủ bốn họ màu son studio hay gặp: đỏ (4) — hồng (4) — cam (2) — nude/nâu (4). Hex là
 * màu son đại diện của từng tên gọi thị trường, KHÔNG phải màu quang phổ: son thật luôn trầm và
 * đục hơn màu cùng tên trên bánh xe màu. "Brick Red" đứng đầu vì nó là giá trị mặc định trong
 * TEMPLATE (types.ts) — mở panel lần đầu phải có đúng một swatch đang sáng.
 */
export const APP_LIP_COLORS: readonly NamedColor[] = [
  { name: 'Brick Red', hex: '#a8402f' },
  { name: 'Bright Red', hex: '#c22332' },
  { name: 'Wine Red', hex: '#7b2231' },
  { name: 'Orange Red', hex: '#d2452c' },
  { name: 'Coral', hex: '#e96a50' },
  { name: 'Peach', hex: '#ea8d68' },
  { name: 'Rosewood', hex: '#ba6b60' },
  { name: 'Fuchsia Pink', hex: '#d34e7c' },
  { name: 'Baby Pink', hex: '#e79fac' },
  { name: 'Mauve Pink', hex: '#a85e78' },
  { name: 'Plum', hex: '#7d3a57' },
  { name: 'Pink Nude', hex: '#c99284' },
  { name: 'Coffee Nude', hex: '#a67258' },
  { name: 'Chocolate Brown', hex: '#7c4a38' },
];

/**
 * MÁ — nhạt và ĐỤC hơn son cùng tên một cách có chủ ý. Phấn má nằm trên diện rộng của gò má chứ
 * không trên một vệt nhỏ như môi, nên cùng một sắc độ bão hoà sẽ thành hai vết đỏ dán lên mặt.
 * "Peach Pink" đứng đầu vì nó là mặc định trong TEMPLATE.
 */
/** Tám tông phấn mắt đi được với da châu Á — trung tính trước, màu mạnh sau. */
export const APP_EYESHADOW_COLORS: readonly NamedColor[] = [
  { name: 'Taupe Brown', hex: '#9a6e5a' },
  { name: 'Soft Beige', hex: '#c8a48c' },
  { name: 'Warm Cocoa', hex: '#7d5443' },
  { name: 'Champagne', hex: '#d9bb92' },
  { name: 'Rose Brown', hex: '#a97070' },
  { name: 'Plum Smoke', hex: '#7a5a72' },
  { name: 'Slate Grey', hex: '#6f6f7a' },
  { name: 'Deep Espresso', hex: '#4a3630' },
];

export const APP_BLUSH_COLORS: readonly NamedColor[] = [
  { name: 'Peach Pink', hex: '#ef9e8a' },
  { name: 'Coral Pink', hex: '#ea7f70' },
  { name: 'Sun Orange', hex: '#e5924f' },
  { name: 'Powder Pink', hex: '#f2b1b8' },
  { name: 'Lotus Pink', hex: '#dd6d94' },
  { name: 'Dusty Pink', hex: '#c0837c' },
  { name: 'Terracotta', hex: '#b4705e' },
  { name: 'Berry', hex: '#9c5470' },
];

/**
 * MÀY — toàn nâu và một đen MỀM. Không có đen tuyền: mày đen tuyền trên ảnh chân dung là mày vẽ,
 * và nó lộ ngay ở chỗ chân mày thưa. "Cool Brown" đứng đầu (mặc định TEMPLATE) vì tóc đen Á Đông
 * hợp nâu ngả xám hơn nâu ngả đỏ.
 */
export const APP_BROW_COLORS: readonly NamedColor[] = [
  { name: 'Cool Brown', hex: '#6b5a4e' },
  { name: 'Warm Brown', hex: '#7a5a3c' },
  { name: 'Auburn', hex: '#74472f' },
  { name: 'Smoky Brown', hex: '#7d7168' },
  { name: 'Chestnut', hex: '#5b4032' },
  { name: 'Soft Black', hex: '#3a332e' },
];

/**
 * MI — đúng ba tông mascara ngoài đời: đen (mềm), nâu đen, nâu. Không có màu fantasy: đây là
 * tab chân dung studio, không phải filter. "Soft Black" đứng đầu vì nó là mặc định TEMPLATE
 * (#1a1614 — khớp từng n/255 với `MascaraParams.color` bên engine); KHÔNG có #000000 trong
 * bảng: mi đen tuyệt đối là mảng dán, mi thật đen ngả nâu và còn chuyển sáng dọc sợi.
 */
export const APP_MASCARA_COLORS: readonly NamedColor[] = [
  { name: 'Soft Black', hex: '#1a1614' },
  { name: 'Brown Black', hex: '#2e2018' },
  { name: 'Brown', hex: '#4a3220' },
];

/**
 * KẺ MẮT (05/09) — ba tông của mascara cộng hai tông kẻ mắt studio: than chì (xám sâu, mềm hơn đen
 * trên da sáng) và navy (kẻ tối mà không «đen», hợp tròng nâu). "Soft Black" đứng đầu vì nó là mặc
 * định TEMPLATE (#1a1614 — cùng n/255 với `EyelinerParams.color` bên engine).
 */
export const APP_EYELINER_COLORS: readonly NamedColor[] = [
  { name: 'Soft Black', hex: '#1a1614' },
  { name: 'Brown Black', hex: '#2e2018' },
  { name: 'Brown', hex: '#4a3220' },
  { name: 'Charcoal', hex: '#33363a' },
  { name: 'Deep Navy', hex: '#1c2440' },
];

/**
 * BẮT SÁNG — sáng và gần trung tính. Đây là SẮC của ánh sáng dội lại, không phải một lớp phấn:
 * độ sáng do Sculpt lo, bảng này chỉ quyết định ánh đó ngả vàng, ngả hồng hay ngả bạc.
 */
/**
 * TÓC — màu THUỐC NHUỘM salon, không phải màu tóc quang phổ: thuốc nhuộm trên tóc đen Á Đông
 * luôn ra trầm hơn mã màu của chính nó. "Chestnut Brown" đứng đầu vì nó khớp TỪNG n/255 với
 * `HairParams.color` bên engine (#6a4632 = BGR [50/255, 70/255, 106/255]) — swatch đầu bảng
 * phải tự sáng trạng thái đang-chọn ngay lần mở đầu tiên.
 *
 * NO platinum / light blonde: the engine's Lab blend KEEPS L* (§C.12), so it can change HUE but
 * not LIGHTNESS. Measured 01/08 on the demo set — dyeing "honey blonde" onto black hair (L* < 25)
 * gives a median ΔE of 7.7–15.1 but lands on a dull olive tone, not blonde. A platinum swatch here
 * would promise something this blend cannot do; that needs an extra L*-RAISING step (bleach), and
 * nobody has decided on it.
 */
export const APP_HAIR_COLORS: readonly NamedColor[] = [
  { name: 'Chestnut Brown', hex: '#6a4632' },
  { name: 'Dark Brown', hex: '#4a3325' },
  { name: 'Ash Brown', hex: '#6b5f56' },
  { name: 'Honey Brown', hex: '#8a6236' },
  { name: 'Caramel', hex: '#a0764a' },
  { name: 'Olive Brown', hex: '#5f5637' },
  { name: 'Wine Red', hex: '#6e2733' },
  { name: 'Copper Red', hex: '#8f4326' },
  { name: 'Ash Grey', hex: '#5d5f63' },
  { name: 'Blue Black', hex: '#22242c' },
];

/**
 * LENS — exactly four natural colour families (§C.13): brown · blue · grey · amber. NO fantasy
 * colours (purple, red, patterns): this is a studio-portrait tab.
 *
 * "Chestnut Brown" đứng đầu và khớp TỪNG n/255 với `LensParams.color` (#6e4b32). Hai bảng
 * tóc và lens có hai màu cùng TÊN mà khác HEX một chút — đó là chủ ý: thuốc nhuộm tóc và
 * mống mắt nâu không phải cùng một sắc, và trộn chung một bảng là bắt người dùng lọc bằng mắt.
 */
export const APP_LENS_COLORS: readonly NamedColor[] = [
  { name: 'Chestnut Brown', hex: '#6e4b32' },
  { name: 'Dark Brown', hex: '#4a3526' },
  { name: 'Honey Amber', hex: '#9a6a2c' },
  { name: 'Olive Green', hex: '#5c6b45' },
  { name: 'Ocean Blue', hex: '#3f6079' },
  { name: 'Grey Blue', hex: '#5d6b76' },
  { name: 'Stone Grey', hex: '#6b6b6b' },
];

export const APP_HIGHLIGHT_COLORS: readonly NamedColor[] = [
  { name: 'Champagne', hex: '#f2e2c8' },
  { name: 'Rose Quartz', hex: '#f4d9d2' },
  { name: 'Warm Gold', hex: '#f0d4a0' },
  { name: 'Cool Silver', hex: '#e8e6ea' },
  { name: 'Warm Copper', hex: '#e6bd97' },
];

/**
 * TẠO KHỐI — nâu ngả xám, KHÔNG ngả đỏ. Bóng thật trên mặt người là bóng lạnh; một vệt nâu đỏ
 * dưới gò má đọc ra thành vết bẩn chứ không thành chiều sâu. "Cool Brown" đứng đầu (mặc định).
 */
export const APP_CONTOUR_COLORS: readonly NamedColor[] = [
  { name: 'Cool Brown', hex: '#8a7566' },
  { name: 'Warm Brown', hex: '#9a7355' },
  { name: 'Taupe', hex: '#877a70' },
  { name: 'Deep Brown', hex: '#6f5c4e' },
  { name: 'Smoke Grey', hex: '#7c7873' },
];

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẢNG MÀU BRAND — USP §B.9, sống trong localStorage (đợt này; asset library sau)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

interface BrandColor {
  id: string;
  name: string;
  hex: string;
}

/**
 * Một khoá cho MỖI nhóm màu — xem ghi chú đầu file. `.v1` để mai này đổi hình dạng còn migrate
 * được thay vì parse hỏng rồi lặng lẽ mất bảng.
 *
 * Khoá của son KHÔNG theo cùng cách đặt tên với bốn khoá kia, và đó là chủ ý: nó là khoá đợt 1 đã
 * có dữ liệu thật của Đại ca trong máy. Đổi cho "đẹp đội hình" là xoá bảng màu đó mà không một
 * màn hình nào báo.
 */
const BRAND_KEYS = {
  lips: 'makeup.lip_brand_palette.v1',
  blush: 'makeup.brand_palette.blush.v1',
  brow: 'makeup.brand_palette.brow.v1',
  highlight: 'makeup.brand_palette.highlight.v1',
  contour: 'makeup.brand_palette.contour.v1',
  mascara: 'makeup.brand_palette.mascara.v1',
  eyeshadow: 'makeup.brand_palette.eyeshadow.v1',
  hair: 'makeup.brand_palette.hair.v1',
  lens: 'makeup.brand_palette.lens.v1',
  eyeliner: 'makeup.brand_palette.eyeliner.v1',
} as const;

/** Đọc khoan dung: localStorage là dữ liệu NGOÀI — thiếu, hỏng, hay bị tay người sửa đều trả []. */
function loadBrand(storeKey: string): BrandColor[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (x): x is BrandColor =>
        typeof x === 'object' && x !== null &&
        typeof (x as BrandColor).id === 'string' &&
        typeof (x as BrandColor).name === 'string' &&
        /^#[0-9a-f]{6}$/i.test((x as BrandColor).hex ?? ''),
    );
  } catch {
    return [];
  }
}

function useBrandPalette(storeKey: string) {
  const [colors, setColors] = React.useState<BrandColor[]>(() => loadBrand(storeKey));

  /* Khoá là THAM SỐ từ đợt 2, nên phải xử được chuyện nó đổi giữa hai lượt render. Người gọi đã
     đặt `key` để React dựng lại component khi đổi nhóm, nhưng chốt an toàn phải nằm ở đây: quên
     một cái `key` ở một chỗ gọi mới là effect bên dưới GHI bảng màu má vào khoá của mày — mất
     bảng, không lỗi, không dấu vết.
     Đây là pattern "chỉnh state khi prop đổi" chính thức của React: so ngay trong lúc render rồi
     setState, React bỏ lượt render đang chạy và render lại TRƯỚC khi commit, nên không có effect
     nào chạy với cặp (khoá mới, bảng cũ). */
  const [seenKey, setSeenKey] = React.useState(storeKey);
  if (seenKey !== storeKey) {
    setSeenKey(storeKey);
    setColors(loadBrand(storeKey));
  }

  React.useEffect(() => {
    if (seenKey !== storeKey) return;
    try {
      localStorage.setItem(storeKey, JSON.stringify(colors));
    } catch {
      /* localStorage đầy/bị chặn — bảng vẫn sống hết phiên, chỉ không qua được phiên sau. */
    }
  }, [storeKey, seenKey, colors]);

  return { colors, setColors };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MẢNH UI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * MỘT DÒNG MÀU của danh sách 2 cột (B.3).
 *
 * Trước 31/07 đây là một chip trôi trong `flex-wrap`; Đại ca gọi đúng tên vấn đề: "dạng tab bừa
 * bộn". Một dòng full chiều rộng cột thì mọi chấm màu thẳng một hàng dọc, mọi tên bắt đầu ở cùng
 * một cột — mắt quét dọc được, và 14 màu son đọc hết trong một lần nhìn.
 *
 * `aria-pressed` như `Swatch` của ColorPickerPopover: nhóm chọn-một trong repo này không nợ người
 * dùng phím mũi tên lăn. Dấu ✓ chứ không chỉ nền xanh: trạng thái không bao giờ chỉ nằm ở màu
 * nền — trên một hàng mà nội dung CHÍNH là một mảng màu thì nền tô càng dễ đọc nhầm.
 */
function ColorRow({
  name, hex, selected, disabled, onPick, meta, trailing,
}: {
  name: string;
  hex: string;
  selected: boolean;
  disabled?: boolean;
  onPick: () => void;
  /** Chữ phụ căn phải trong dòng — độ phủ của một màu vừa trích, chẳng hạn. */
  meta?: string;
  trailing?: React.ReactNode;
}) {
  return (
    <li
      className={cn(
        'flex min-w-0 items-center rounded-chip',
        selected ? 'bg-brand-tint' : 'hover:bg-sunken',
        disabled && 'pointer-events-none opacity-50',
      )}
    >
      <button
        type="button"
        disabled={disabled}
        aria-pressed={selected}
        title={`${name} · ${hex.toUpperCase()}`}
        onClick={onPick}
        className="flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-2 px-1.5 text-left"
      >
        {/* Viền hairline vì màu sáng (Baby Pink, Nude, Champagne) trên nền sunken là hai bề mặt
            gần nhau — không có viền thì chấm không có mép. */}
        <span
          aria-hidden="true"
          className="size-3.5 shrink-0 rounded-full border border-hairline"
          style={{ background: hex }}
        />
        <span className={cn('min-w-0 flex-1 truncate', nhanTheoChu(name), selected ? 'text-brand-ink' : 'text-ink-soft')}>
          {name}
        </span>
        {meta ? <span className="shrink-0 text-caption text-ink-mute">{meta}</span> : null}
        {selected ? <Check aria-hidden="true" className="size-3.5 shrink-0 text-brand-ink" /> : null}
      </button>
      {trailing}
    </li>
  );
}

/**
 * Khung 2 CỘT của mọi bảng màu (B.3).
 *
 * `grid-cols-2` cứng chứ không `auto-fill`: panel bên phải có bề ngang cố định trong app này, và
 * một lưới tự co sẽ nhảy từ 2 sang 1 cột ở đúng những bề ngang trung gian mà panel hay rơi vào —
 * tức là đúng thứ "bừa bộn" vừa bị bỏ. Lệnh nói "2 cột", nên là 2 cột.
 */
function ColorList({ children }: { children: React.ReactNode }) {
  return <ul className="grid grid-cols-2 gap-x-2 gap-y-0.5">{children}</ul>;
}

/** Một câu trạng thái ở mức panel — không phải nhãn của control nào. Chỉ còn một chỗ dùng (kết quả
 *  trích màu rỗng); bốn ghi chú thường trực của các tab đã thành chấm «?» ở header nhóm (04/09). */
function PanelNote({ children }: { children: React.ReactNode }) {
  return <p className="text-caption text-ink-soft">{children}</p>;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHU MÀU (bảng app + bảng brand + trích từ ảnh sản phẩm) — MỘT khối, dùng cho cả năm trường
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Đuôi ảnh cho hộp thoại chọn ảnh sản phẩm — CÙNG bộ với hàng Background Image. */
const PRODUCT_IMAGE_EXT = ['jpg', 'jpeg', 'png', 'tif', 'tiff', 'webp', 'bmp'];

/** Số tông xin engine. 8 là đủ cho một ảnh son/phấn: quá số đó là bảng để lướt, không phải để chọn. */
const EXTRACT_COUNT = 8;

/**
 * Đổi một lỗi bất kỳ thành câu nói đúng chuyện đang xảy ra.
 *
 * 404 là ca ĐÃ GẶP THẬT, không phải phòng xa: engine 8910 đang chạy từ trước khi
 * `POST /makeup/colors` được thêm, và nó trả nguyên văn «không có route POST /makeup/colors».
 * Người đọc câu đó không có cách nào biết mình chỉ cần khởi động lại dịch vụ.
 */
function extractErrorText(cause: unknown, t: TFunction): string {
  if (cause instanceof ApiError && cause.status === 404) {
    return t('This engine build has no color extraction yet — restart the engine service and this button works.');
  }
  if (cause instanceof ApiError && cause.status === 0) {
    return t('Cannot reach the retouch engine. Is the service running?');
  }
  return cause instanceof Error ? cause.message : String(cause);
}

interface ColorSectionProps {
  ctx: PanelContext;
  /** Trường màu BGR mà CẢ khu này ghi vào — swatch app, bảng brand, picker tự do, một đích. */
  path: ParamPath;
  /** Nhãn khu: "Lip Color", "Blush Color"… */
  label: string;
  palette: readonly NamedColor[];
  /** Khoá localStorage của bảng brand RIÊNG nhóm này — xem `BRAND_KEYS`. */
  brandKey: string;
  /** Ví dụ tên màu đúng nghề của nhóm này, hiện trong ô tên lúc thêm màu brand. */
  brandExample: string;
  /**
   * `true` = khu này là MỘT HÀNG trong nhóm cha (tab Mắt: mỗi nhóm Mascara/Eyeshadow chứa hàng
   * màu của mình) — chỉ một nhãn phụ. Mặc định là một nhóm riêng với `SectionHeader` gập được,
   * cùng header với mọi nhóm khác của Retouch (04/09).
   */
  nested?: boolean;
}

function ColorSection(props: ColorSectionProps) {
  const { ctx, path, label, nested } = props;
  if (nested) {
    return <ColorSectionBody {...props} />;
  }
  return (
    <Section id={path} title={label} ctx={ctx}>
      <ColorSectionBody {...props} />
    </Section>
  );
}

function ColorSectionBody({ ctx, path, label, palette, brandKey, brandExample, nested }: ColorSectionProps) {
  /* Khu này TỰ vẽ chữ của mình (không đi qua `translateGroupDef`), nên nó tự dịch — một chỗ, ở
     đây, thay vì rắc `t()` vào từng chỗ gọi `<ColorSection>`. */
  const t = useT();
  const disabled = ctx.disabled ?? false;
  const currentHex = bgrToHex(ctx.get(path) as unknown as number[] | undefined);
  const { colors: brand, setColors: setBrand } = useBrandPalette(brandKey);

  /** Form thêm/sửa màu brand. `id === null` là thêm mới. Đóng = `null`. */
  const [editor, setEditor] = React.useState<{ id: string | null; name: string; hex: string } | null>(null);

  /* Trạng thái của luồng "trích màu từ ảnh sản phẩm" (B.4). Bốn pha tách bạch vì mỗi pha nói một
     câu khác nhau, và pha `dialog` KHÔNG được quay spinner: lúc đó hộp thoại hệ thống đang mở,
     không có gì chạy cả (cùng lý luận với `FileRow` ở Group.tsx). */
  const [phase, setPhase] = React.useState<'idle' | 'dialog' | 'upload' | 'reading'>('idle');
  const [error, setError] = React.useState<string | null>(null);
  const [found, setFound] = React.useState<ProductColor[] | null>(null);
  const [note, setNote] = React.useState('');
  const [fromReference, setFromReference] = React.useState(false);
  const referenceRegion = path.includes('.lips.') ? 'lips' : path.includes('.blush.') ? 'cheeks' : path.includes('.eyeshadow.') ? 'eyeshadow' : undefined;

  const apply = (hex: string, phaseKind: 'drag' | 'commit') => {
    /* Mảng đi qua `SetParam` bằng cùng cú ép kiểu mà `background.color` đang dùng — `ParamValue`
       khai ba kiểu lá của params.py, còn màu là list; ranh giới ép nằm đúng một chỗ này. */
    ctx.set(path, hexToBgr(hex) as unknown as string, phaseKind);
  };

  /** Tên hiển thị của một hex: bảng app (đã dịch) → bảng brand (tên người dùng gõ) → không có. */
  const nameOf = (hex: string): string | null => {
    const app = palette.find((c) => c.hex === hex.toLowerCase());
    if (app) return t(app.name);
    return brand.find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.name ?? null;
  };

  const saveEditor = () => {
    if (!editor || !editor.name.trim()) return;
    const entry: BrandColor = {
      id: editor.id ?? crypto.randomUUID(),
      name: editor.name.trim(),
      hex: editor.hex.toLowerCase(),
    };
    setBrand((prev) =>
      editor.id === null ? [...prev, entry] : prev.map((c) => (c.id === editor.id ? entry : c)),
    );
    setEditor(null);
    /* Lưu xong áp luôn màu vừa lưu: người vừa đặt tên một màu là người sắp thử nó. */
    apply(entry.hex, 'commit');
  };

  /**
   * B.4 — chọn ảnh sản phẩm rồi hỏi engine.
   *
   * KHÔNG được `await` bất cứ thứ gì trước `pickOnePath`: hộp thoại chỉ mở được khi còn nằm trong
   * cử chỉ click của người dùng (cùng cái bẫy đã làm nút "Choose…" của Background Image chết câm).
   */
  const extract = async (reference = false) => {
    if (disabled || phase !== 'idle') return;
    setError(null);
    setFound(null);
    setNote('');
    setPhase('dialog');
    try {
      const picked = await pickOnePath('Photos', PRODUCT_IMAGE_EXT, () => setPhase('upload'));
      // `null` = người dùng đóng hộp thoại tay trắng. Im lặng: đổi ý không phải lỗi.
      if (!picked) return;
      setPhase('reading');
      const out = await makeupColors(picked, EXTRACT_COUNT, reference ? referenceRegion : undefined);
      setFromReference(reference);
      setFound(out.colors);
      setNote(out.note ?? '');
    } catch (cause) {
      setError(extractErrorText(cause, t));
    } finally {
      setPhase('idle');
    }
  };

  const busyLabel =
    phase === 'upload' ? t('Uploading…') : phase === 'reading' ? t('Reading colors…') : null;

  return (
    <div className="flex flex-col gap-4">
      <div>
        {/* Nhãn phụ chỉ khi khu này nằm TRONG một nhóm — đứng riêng thì header nhóm đã là tên. */}
        {nested ? <SectionLabel size="xs" className="mb-1.5">{t(label)}</SectionLabel> : null}
        {/* Picker tự do (khảo sát [10]: swatch app + picker) — nút mở của nó cũng chính là chỗ
            "màu đang chọn hiện rõ": chấm màu + TÊN nếu màu trùng bảng, + mã hex. Kéo trong
            picker đi phase drag/commit y như slider. */}
        <ColorPickerPopover
          value={currentHex}
          disabled={disabled}
          label={nameOf(currentHex) ?? t('Custom color')}
          onChange={apply}
        />
        <div className="mt-2">
          <ColorList>
            {palette.map((c) => (
              <ColorRow
                key={c.hex}
                name={t(c.name)}
                hex={c.hex}
                selected={c.hex === currentHex}
                disabled={disabled}
                onPick={() => apply(c.hex, 'commit')}
              />
            ))}
          </ColorList>
        </div>
      </div>

      <div>
        <SectionLabel
          size="xs"
          className="mb-1.5"
          actions={(
            <span className="flex shrink-0 items-center gap-0.5">
            {/* B.4 — nút này đứng CẠNH "Add color" chứ không ở một khu riêng: cả hai đổ vào cùng
                một bảng brand, chỉ khác nguồn màu (mắt người / ảnh sản phẩm). */}
            <Button
              variant="ghost"
              size="sm"
              icon={<Pipette />}
              disabled={disabled || phase !== 'idle'}
              aria-busy={phase !== 'idle' || undefined}
              title={t('Pick a product photo — the engine reads its colors and you name the ones you keep')}
              onClick={() => void extract()}
            >
              {busyLabel ?? t('From product photo')}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              icon={<Plus />}
              disabled={disabled || editor !== null}
              title={t('Save a brand color — named, and usable on every photo')}
              onClick={() => setEditor({ id: null, name: '', hex: currentHex })}
            >
              {t('Add color')}
            </Button>
            </span>
          )}
        >
          {t('Brand palette')}
        </SectionLabel>
        <div className="mb-2">
            {referenceRegion ? <Button variant="ghost" size="sm" icon={<Pipette />} disabled={disabled || phase !== 'idle'}
              title={t('Samples this region on the largest reference face. You choose the colour and strength; this does not detect or transfer a makeup look.')}
              onClick={() => void extract(true)}>{t('From reference face')}</Button> : null}
        </div>

        {brand.length === 0 && editor === null ? (
          /* Câu chỉ đường Ở LẠI, chỉ ngắn đi; phần giảng đã sang chấm «?» cạnh tiêu đề nhóm
             (mũi TEXT, 29/08). Xem ghi chú ở khối khoá mới trong `lib/i18n.ts`. */
          <p className="text-caption text-ink-soft">
            {t('No colors yet — save one with the buttons above.')}
          </p>
        ) : (
          <ColorList>
            {brand.map((c) => (
              <ColorRow
                key={c.id}
                name={c.name}
                hex={c.hex}
                selected={c.hex.toLowerCase() === currentHex}
                disabled={disabled}
                onPick={() => apply(c.hex, 'commit')}
                trailing={
                  <span className="flex shrink-0 items-center gap-0.5 pr-0.5">
                    <IconButton
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      aria-label={t('Edit {name}', { name: c.name })}
                      title={t('Rename or recolor')}
                      onClick={() => setEditor({ id: c.id, name: c.name, hex: c.hex })}
                      className="size-5 [&>svg]:size-3"
                    >
                      <Pencil />
                    </IconButton>
                    <IconButton
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      aria-label={t('Delete {name}', { name: c.name })}
                      title={t('Remove from the brand palette')}
                      onClick={() => setBrand((prev) => prev.filter((x) => x.id !== c.id))}
                      className="size-5 [&>svg]:size-3"
                    >
                      <X />
                    </IconButton>
                  </span>
                }
              />
            ))}
          </ColorList>
        )}

        {/* Lỗi của luồng trích màu. `role="status"`: người bấm nút bằng bàn phím không nhìn xuống
            đây, và một lỗi câm đọc ra y hệt một nút hỏng. */}
        {error ? (
          <p role="status" className="mt-2 text-caption text-danger">
            {error}
          </p>
        ) : null}

        {/* Kết quả trích: cũng là danh sách 2 cột, cùng ngôn ngữ hình với hai bảng trên. Tên tạm
            là mã hex — màu vừa trích CHƯA có tên, và đó chính là việc còn lại của Đại ca. */}
        {found ? (
          /* Hộp lõm, KHÔNG viền (04/09 — «không viền trong thẻ»): một mặt sunken đã đủ tách nó
             khỏi bảng màu phía trên. */
          <div className="mt-2 rounded-card bg-sunken p-3">
            {fromReference ? <p className="mb-2 text-caption text-ink-soft">{t('Colour sampled from the largest reference face. Choose it below, then adjust the makeup amount yourself.')}</p> : null}
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className={cn('min-w-0 truncate text-ink-soft', nhanTheoChu(found.length > 0 ? t('Pick a color to name and save') : t('Nothing to save'), 'label-xs'))}>
                {found.length > 0 ? t('Pick a color to name and save') : t('Nothing to save')}
              </span>
              <IconButton
                variant="ghost"
                size="sm"
                aria-label={t('Close the extracted colors')}
                onClick={() => {
                  setFound(null);
                  setNote('');
                }}
                className="size-5 [&>svg]:size-3"
              >
                <X />
              </IconButton>
            </div>

            {found.length > 0 ? (
              <ColorList>
                {found.map((c) => {
                  /* Engine trả hex CHỮ HOA — hạ chữ NGAY tại đây, xem ghi chú đầu file. */
                  const hex = c.hex.toLowerCase();
                  return (
                    <ColorRow
                      key={hex}
                      name={hex.toUpperCase()}
                      hex={hex}
                      selected={hex === currentHex}
                      /* Độ phủ trong số pixel MANG MÀU — thứ tự bảng là thứ tự nổi bật, con số
                         này nói rõ khoảng cách giữa hạng nhất và hạng bét. */
                      meta={`${Math.round(c.ratio * 100)}%`}
                      onPick={() => {
                        /* Chọn một tông là MỞ FORM ĐẶT TÊN, không phải lưu ngay: bảng brand không
                           bao giờ nhận một màu không tên (§B.9). Áp luôn lên ảnh để Đại ca thấy
                           màu đó trên mặt người trong lúc còn đang nghĩ tên. */
                        apply(hex, 'commit');
                        setEditor({ id: null, name: '', hex });
                      }}
                    />
                  );
                })}
              </ColorList>
            ) : (
              <PanelNote>
                {note
                  ? t('The engine found no usable color: {note}', { note })
                  : t('The engine found no usable color in that photo.')}
              </PanelNote>
            )}
          </div>
        ) : null}

        {editor ? (
          <div className="mt-2 flex flex-col gap-2 rounded-card bg-sunken p-3">
            {/* Ô tên thường trực (không phải bấm-mới-thành-input) — cùng lý do NumField của
                ColorPickerPopover: form này tồn tại ĐỂ gõ, giấu ô sau một cú bấm là bấm thừa. */}
            <input
              autoFocus
              value={editor.name}
              placeholder={t('Color name — e.g. {example}', { example: brandExample })}
              aria-label={t('Brand color name')}
              onChange={(e) => setEditor({ ...editor, name: e.currentTarget.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveEditor();
                if (e.key === 'Escape') setEditor(null);
              }}
              className="h-control-sm w-full rounded-chip bg-sunken px-2 text-body text-ink"
            />
            {/* Popover đã chứa sẵn ô HEX + ô vuông SV — đúng yêu cầu "hex input + color picker"
                trong MỘT control, không chế thêm bản thứ hai. */}
            <ColorPickerPopover
              value={editor.hex}
              label={t('Color')}
              onChange={(hex) => setEditor((prev) => (prev ? { ...prev, hex } : prev))}
            />
            <div className="flex justify-end gap-1.5">
              <Button variant="ghost" size="sm" onClick={() => setEditor(null)}>
                {t('Cancel')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!editor.name.trim()}
                title={editor.name.trim() ? undefined : t('A brand color must have a name — the name is why this palette exists')}
                onClick={saveEditor}
              >
                {editor.id === null ? t('Save color') : t('Update')}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NỘI DUNG CỦA MỘT TAB
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * `key={path}` trên mỗi `<ColorSection>`: đổi tab là React thấy CÙNG một loại component ở CÙNG
 * một vị trí và sẽ tái dùng nó — bảng brand của má sẽ trôi sang tab mày. Một cái `key` khác nhau
 * là cách rẻ nhất nói "đây là component khác", và `path` thì bảo đảm khác nhau theo định nghĩa.
 */
/**
 * TAB MẮT = HAI NHÓM (04/09): Mascara và Eyeshadow, mỗi nhóm chứa HÀNG MÀU của mình
 * dưới dạng hàng tự vẽ — thay vì bốn khối rời (nhóm · màu · nhóm · màu) mà người dùng phải tự
 * ghép cặp. `render` nhận `ctx` của nhóm, tức ctx ĐÃ bọc per-face, nên chọn màu cho «Người 2»
 * vẫn ghi đúng bộ riêng của người đó.
 */
const EYES_GROUPS: readonly GroupDef[] = [
  {
    ...MASCARA_GROUPS[0],
    rows: [
      ...MASCARA_GROUPS[0].rows,
      {
        kind: 'custom',
        id: 'mascara-color',
        render: (c) => (
          <ColorSection
            nested
            ctx={c}
            path={P.mascaraColor}
            label="Mascara Color"
            palette={APP_MASCARA_COLORS}
            brandKey={BRAND_KEYS.mascara}
            brandExample="Sky High Brown"
          />
        ),
      },
    ],
  },
  {
    ...EYESHADOW_GROUPS[0],
    rows: [
      ...EYESHADOW_GROUPS[0].rows,
      {
        kind: 'custom',
        id: 'eyeshadow-color',
        render: (c) => (
          <ColorSection
            nested
            ctx={c}
            path={P.eyeshadowColor}
            label="Eyeshadow Color"
            palette={APP_EYESHADOW_COLORS}
            brandKey={BRAND_KEYS.eyeshadow}
            brandExample="Taupe Brown"
          />
        ),
      },
    ],
  },
  /* Nhóm THỨ BA của tab Mắt (05/09): kẻ mắt, đứng SAU phấn mắt và TRƯỚC mascara theo thứ tự tay
     làm — engine cũng vẽ theo đúng thứ tự ấy (`makeup.apply`: phấn → kẻ → mi). Trên màn hình
     mascara đứng đầu vì nó là món có sớm nhất của tab; không đổi để không dời chỗ thứ Đại ca quen. */
  {
    ...EYELINER_GROUPS[0],
    rows: [
      ...EYELINER_GROUPS[0].rows,
      {
        kind: 'custom',
        id: 'eyeliner-color',
        render: (c) => (
          <ColorSection
            nested
            ctx={c}
            path={P.eyelinerColor}
            label="Eyeliner Color"
            palette={APP_EYELINER_COLORS}
            brandKey={BRAND_KEYS.eyeliner}
            brandExample="Stila Stay All Day"
          />
        ),
      },
    ],
  },
  /* Nhóm THỨ TƯ của tab Mắt (MK-03, 18/09): chỉnh chính con mắt, sau ba nhóm trang điểm — xem
     `EYE_GROUPS`. Không có hàng màu: đây không phải một lớp phủ có màu. */
  EYE_GROUPS[0],
];

function TabBody({ tab, ctx }: { tab: MakeupTab; ctx: PanelContext }) {
  switch (tab) {
    case 'lips':
      return (
        <>
          <GroupList groups={lipsGroups(ctx.get)} ctx={ctx} />
          <Divider className="my-4" />
          <ColorSection
            key={P.lipColor}
            ctx={ctx}
            path={P.lipColor}
            label="Lip Color"
            palette={APP_LIP_COLORS}
            brandKey={BRAND_KEYS.lips}
            brandExample="Dior 999 Red"
          />
          {/* Răng (MK-02): sau bảng màu son — xem `TEETH_GROUPS`. */}
          <Divider className="my-4" />
          <GroupList groups={TEETH_GROUPS} ctx={ctx} />
        </>
      );

    case 'cheek':
      return (
        <>
          <GroupList groups={BLUSH_GROUPS} ctx={ctx} />
          <Divider className="my-4" />
          <ColorSection
            key={P.blushColor}
            ctx={ctx}
            path={P.blushColor}
            label="Blush Color"
            palette={APP_BLUSH_COLORS}
            brandKey={BRAND_KEYS.blush}
            brandExample="Rom&nd Peach Bunny"
          />
        </>
      );

    case 'eyes':
      /* Hai nhóm, mỗi nhóm mang hàng màu của mình — xem `EYES_GROUPS`. */
      return <GroupList groups={EYES_GROUPS} ctx={ctx} />;

    case 'brow':
      return (
        <>
          <GroupList groups={BROW_GROUPS} ctx={ctx} />
          <Divider className="my-4" />
          <ColorSection
            key={P.browColor}
            ctx={ctx}
            path={P.browColor}
            label="Brow Color"
            palette={APP_BROW_COLORS}
            brandKey={BRAND_KEYS.brow}
            brandExample="Studio Smoky Brown"
          />
        </>
      );

    case 'hair':
      return (
        <>
          <GroupList groups={HAIR_GROUPS} ctx={ctx} />
          <Divider className="my-4" />
          <ColorSection
            key={P.hairColor}
            ctx={ctx}
            path={P.hairColor}
            label="Hair Color"
            palette={APP_HAIR_COLORS}
            brandKey={BRAND_KEYS.hair}
            brandExample="L’Oréal 6.35 Caramel"
          />
        </>
      );

    case 'lens':
      return (
        <>
          <GroupList groups={LENS_GROUPS} ctx={ctx} />
          <Divider className="my-4" />
          <ColorSection
            key={P.lensColor}
            ctx={ctx}
            path={P.lensColor}
            label="Lens Color"
            palette={APP_LENS_COLORS}
            brandKey={BRAND_KEYS.lens}
            brandExample="Freshlook Pure Hazel"
          />
        </>
      );

    case 'sculpt':
      return (
        <div className="flex flex-col gap-4">
          <GroupList groups={HIGHLIGHT_GROUPS} ctx={ctx} />
          <ColorSection
            key={P.highlightColor}
            ctx={ctx}
            path={P.highlightColor}
            label="Highlighter Color"
            palette={APP_HIGHLIGHT_COLORS}
            brandKey={BRAND_KEYS.highlight}
            brandExample="Champagne Pop"
          />

          <Divider />

          <GroupList groups={CONTOUR_GROUPS} ctx={ctx} />
          <ColorSection
            key={P.contourColor}
            ctx={ctx}
            path={P.contourColor}
            label="Contour Color"
            palette={APP_CONTOUR_COLORS}
            brandKey={BRAND_KEYS.contour}
            brandExample="Fujiko Taupe"
          />
        </div>
      );

    /* Nhánh này tồn tại để `switch` vét hết kiểu `MakeupTab` — thêm một tab mới mà quên nối là
       một khoảng trắng, không phải một lỗi biên dịch, nên nó phải trả ra một cái gì đó nói thật. */
    default:
      return null;
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   G2 — CHỌN MẶT: ẢNH NHIỀU NGƯỜI THÌ MỖI NGƯỜI MỘT BỘ TRANG ĐIỂM
   ══════════════════════════════════════════════════════════════════════════════════════════

   CHỌN MẶT LÀ TRẠNG THÁI CỦA MÀN HÌNH, KHÔNG PHẢI CỦA ẢNH — và đó là quyết định quan trọng
   nhất ở cả khối này. Bấm sang "Người 2" KHÔNG ghi gì vào params: chưa có bộ riêng thì panel
   hiện đúng bộ chung, và chỉ khi Đại ca kéo thanh ĐẦU TIÊN thì một bộ riêng mới được tạo (chép
   nguyên bộ chung tại thời điểm đó). Nếu bấm-là-tạo thì mỗi lần liếc qua mặt khác lại thành
   một bước undo và một chấm "đã sửa" sáng lên trên tấm ảnh chưa đổi một pixel nào.

   BỘ RIÊNG LÀ BỘ ĐẦY ĐỦ, KHÔNG PHẢI BẢN VÁ. `from_dict` bên engine không phân biệt được "khoá
   vắng mặt" với "khoá bằng mặc định", nên một bản vá thưa sẽ mất đúng những chỗ người dùng cố ý
   đặt về 0. Vì thế `copySharedSet` chép cả cây rồi bỏ đi mỗi khoá `faces`.

   HAI CON SỐ KHÁC NHAU, ĐỪNG LẪN:
     · `index` — thứ tự khuôn mặt trong ảnh do engine dò (đã sắp theo IPD giảm dần, nên mặt 0
       luôn là mặt to nhất khung). Đây là thứ ĐI VÀO preset, và nó ổn định qua mọi khổ ảnh.
     · `slot`  — vị trí của entry trong mảng `makeup.faces`. Thuần nội bộ, đổi khi xoá entry.
   Đường ghi là `makeup.faces.<slot>.<nhóm>.<trường>`, còn thứ hiện trên chip là `index + 1`.

   BẤM THẲNG VÀO MẶT TRÊN ẢNH thì vẫn còn nợ: lớp bắt chuột nằm ở `components/Viewer.tsx` /
   `FaceOverlay.tsx` — hai file đang do luồng khác giữ. Dãy ảnh nhỏ ở đây làm được trọn việc
   chọn người, chỉ là không chọn được bằng cách trỏ vào mặt. */

/** Cỡ một ô mặt, px. Đủ để nhận ra ai là ai ở một dải ngang trong panel 320px. */
const FACE_THUMB = 44;

/** Nới hộp bao mặt ra 1.35 lần: hộp khít quá thì ô nào cũng chỉ là một mảng da không nhận ra ai. */
const FACE_THUMB_ZOOM = 1.35;

/**
 * Cắt một ô vuông quanh khuôn mặt từ CHÍNH ảnh xem trước, bằng `background-position` chứ không
 * bằng canvas: không tốn một lượt vẽ nào, và ô tự cập nhật theo mỗi lượt render mới.
 *
 * `bbox` là toạ độ 0..1 của ảnh ĐÃ render, nên phải quy về pixel trước khi ép vuông — ép vuông
 * trong hệ 0..1 trên một tấm 2:3 sẽ cho ra một ô dẹt.
 */
function faceThumbStyle(url: string, bbox: [number, number][], w: number, h: number): React.CSSProperties {
  const [[x0, y0], [x1, y1]] = bbox;
  const cx = ((x0 + x1) / 2) * w;
  const cy = ((y0 + y1) / 2) * h;
  const side = Math.min(
    Math.max((x1 - x0) * w, (y1 - y0) * h) * FACE_THUMB_ZOOM,
    Math.min(w, h),
  );
  const fw = side / w;
  const fh = side / h;
  const left = Math.min(Math.max(cx - side / 2, 0), w - side);
  const top = Math.min(Math.max(cy - side / 2, 0), h - side);
  return {
    backgroundImage: `url("${url}")`,
    backgroundSize: `${100 / fw}% ${100 / fh}%`,
    /* Phần trăm của `background-position` đo trên phần THỪA RA, không trên cả ảnh — nên mẫu số
       là `1 − fw`. Khi ô phủ trọn một chiều (fw = 1) mẫu số bằng 0: canh giữa. */
    backgroundPosition: `${fw >= 1 ? 50 : ((left / w) / (1 - fw)) * 100}% ${fh >= 1 ? 50 : ((top / h) / (1 - fh)) * 100}%`,
  };
}

/** Mảng bộ riêng hiện có. Đọc khoan dung — preset cũ không có khoá này. */
function readFaceSets(get: GetParam): MakeupFaceParams[] {
  const raw = get(P.faces) as unknown;
  return Array.isArray(raw) ? (raw as MakeupFaceParams[]) : [];
}

/** Chép bộ CHUNG thành một bộ riêng đầy đủ của mặt `index`. `null` = cây params chưa sẵn sàng. */
function copySharedSet(get: GetParam, index: number): MakeupFaceParams | null {
  /* `get` đi theo TỪNG đoạn đường dẫn nên `'makeup'` trả về CẢ nhánh, không phải một trường lá
     — đúng thứ cần ở đây. Kiểu trả về khai là `ParamValue` vì mọi chỗ gọi khác đều đọc lá; ép
     về `unknown` rồi kiểm bằng tay là cách trung thực nhất, thay vì nới lỏng `GetParam`. */
  const shared = get('makeup') as unknown;
  if (shared == null || typeof shared !== 'object') return null;
  const clone = structuredClone(shared) as Record<string, unknown>;
  delete clone.faces;
  return { ...(clone as unknown as MakeupGroupSet), index };
}

/**
 * `ctx` đã ĐỔI ĐÍCH: mọi đường `makeup.*` đi vào bộ riêng của mặt đang chọn.
 *
 * Cách này giữ NGUYÊN bảng `P` và cả sáu bảng `GroupDef` phía trên — không một hàng nào phải
 * biết per-face tồn tại. Dựng một bảng thứ hai cho per-face là hai bảng sẽ trôi khỏi nhau, đúng
 * lỗi mà `MakeupGroups` bên engine sinh ra để tránh.
 *
 * `makeup.faces` KHÔNG bị đổi đích (một bộ riêng không chứa bộ riêng), và mọi nhóm ngoài makeup
 * cũng vậy.
 */
function useFaceScopedCtx(ctx: PanelContext, faceIndex: number | null): PanelContext {
  const sets = readFaceSets(ctx.get);
  const slot = faceIndex === null ? -1 : sets.findIndex((f) => Number(f?.index) === faceIndex);

  /* Ô nhớ CHỈ SỐNG TRONG MỘT NHỊP: giữa lúc entry vừa được tạo và lúc React render lại với mảng
     mới. Không có nó thì `PairSlider` khoá hai bên — hai lời gọi `set` trong CÙNG một handler —
     tạo HAI entry cho cùng một khuôn mặt, và `makeup.for_face` lấy entry đầu nên entry thứ hai
     thành một bộ ma: ghi vào được mà không bao giờ có tác dụng. */
  const justMade = React.useRef<{ index: number; slot: number } | null>(null);
  React.useEffect(() => {
    justMade.current = null;
  }, [faceIndex, sets.length]);

  return React.useMemo<PanelContext>(() => {
    if (faceIndex === null) return ctx;

    /* `makeup.faces` và mọi nhóm khác đi thẳng. Chỉ chín nhóm makeup mới đổi đích. */
    const scoped = (path: string, s: number): string =>
      path.startsWith('makeup.') && !path.startsWith('makeup.faces')
        ? `makeup.faces.${s}.${path.slice('makeup.'.length)}`
        : path;

    const ensureSlot = (): number => {
      if (slot >= 0) return slot;
      if (justMade.current?.index === faceIndex) return justMade.current.slot;
      const entry = copySharedSet(ctx.get, faceIndex);
      if (entry === null) return -1;
      const next = readFaceSets(ctx.get);
      const at = next.length;
      ctx.set(P.faces, [...next, entry] as unknown as string, 'commit');
      justMade.current = { index: faceIndex, slot: at };
      return at;
    };

    return {
      ...ctx,
      /* Per-face KHÔNG lan sang ảnh khác (`makeup.faces` bị `except` khỏi mọi tab) ⇒ thanh không được
         hiện «—» theo giá trị bộ CHUNG của nhóm (HM-RT-15 pha 2b). */
      nhom: undefined,
      /* Chưa có bộ riêng thì ĐỌC bộ chung — thanh trượt hiện giá trị mặt này đang thật sự nhận,
         chứ không phải một hàng số 0 giả. */
      get: (path) => ctx.get(slot >= 0 ? scoped(path, slot) : path),
      set: (path, value, phase, cach) => {
        if (!path.startsWith('makeup.') || path.startsWith('makeup.faces')) {
          ctx.set(path, value, phase, cach);
          return;
        }
        const s = ensureSlot();
        if (s < 0) return;
        ctx.set(scoped(path, s), value, phase, cach);
      },
    };
  }, [ctx, faceIndex, slot]);
}

/**
 * Dải ảnh nhỏ chọn người + trạng thái "người này đang dùng bộ nào".
 *
 * CHỈ HIỆN KHI ẢNH CÓ TỪ HAI MẶT TRỞ LÊN: một mặt thì không có gì để chọn, và một dải chọn-một-
 * trong-một là một hàng chiếm chỗ vĩnh viễn ở đầu panel để nói một câu ai cũng biết.
 */
function FaceStrip({
  ctx, faceIndex, onSelect,
}: {
  ctx: PanelContext;
  faceIndex: number | null;
  onSelect: (index: number | null) => void;
}) {
  const t = useT();
  const geom = useStore((s) => s.faceGeom);
  const photo = useStore((s) => (s.photoId ? s.photos[s.photoId] : undefined));
  const phase = useStore((s) => s.previewState.phase);
  const loadFaceGeom = useStore((s) => s.loadFaceGeom);

  /* HỎI HÌNH HỌC LÚC RẢNH, KHÔNG LÚC ĐANG KÉO. `/landmarks` đi qua đúng một worker với
     `/preview`; chen vào giữa cú kéo là đẩy chính khung hình đang chờ ra sau. Store đã memo
     theo (ảnh, nonce) nên gọi lại nhiều lần không tốn thêm vòng nào. */
  React.useEffect(() => {
    if (phase === 'idle' && photo) void loadFaceGeom();
  }, [phase, photo, loadFaceGeom]);

  const faces = geom?.faces ?? [];
  const url = photo?.afterUrl ?? photo?.beforeUrl ?? null;
  const sets = readFaceSets(ctx.get);
  const own = faceIndex !== null && sets.some((f) => Number(f?.index) === faceIndex);

  /* Đổi sang ảnh ít người hơn chỉ số đang giữ → đưa về bộ chung thay vì chỉ vào mặt không tồn tại. */
  React.useEffect(() => {
    if (faceIndex !== null && faces.length > 0 && faceIndex >= faces.length) {
      onSelect(null);
    }
  }, [faceIndex, faces.length, onSelect]);

  if (faces.length < 2) return null;

  const chip = (selected: boolean) =>
    cn(
      'flex shrink-0 cursor-pointer flex-col items-center gap-1 rounded-chip p-1',
      selected ? 'bg-brand-tint' : 'hover:bg-sunken',
      ctx.disabled && 'pointer-events-none opacity-50',
    );

  return (
    <div className="mt-2.5">
      <div
        role="tablist"
        aria-label={t('Face to make up')}
        className="flex items-start gap-1.5 overflow-x-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={faceIndex === null}
          title={t('One set of makeup for everyone in the photo')}
          onClick={() => onSelect(null)}
          className={chip(faceIndex === null)}
        >
          <span
            aria-hidden="true"
            className="grid place-items-center rounded-chip bg-sunken text-ink-mute"
            style={{ width: FACE_THUMB, height: FACE_THUMB }}
          >
            <Users className="size-5" />
          </span>
          <span className={cn('text-caption', faceIndex === null ? 'text-brand-ink' : 'text-ink-mute')}>
            {t('All')}
          </span>
        </button>

        {faces.map((face, index) => {
          const selected = faceIndex === index;
          const hasOwn = sets.some((f) => Number(f?.index) === index);
          return (
            <button
              key={index}
              type="button"
              role="tab"
              aria-selected={selected}
              title={
                hasOwn
                  ? t('Person {n} — has its own makeup', { n: index + 1 })
                  : t('Person {n} — using the shared makeup', { n: index + 1 })
              }
              onClick={() => onSelect(index)}
              className={chip(selected)}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'block rounded-chip bg-sunken bg-no-repeat',
                  /* Chấm nhỏ ở góc = "người này có bộ riêng". Không dùng riêng màu nền: nền đã
                     mang nghĩa "đang chọn", một hình mang hai nghĩa là hình đọc không ra nghĩa
                     nào. */
                  hasOwn && 'ring-1 ring-brand-ink ring-inset',
                )}
                style={{
                  width: FACE_THUMB,
                  height: FACE_THUMB,
                  ...(url && geom ? faceThumbStyle(url, face.bbox, geom.w, geom.h) : undefined),
                }}
              />
              <span className={cn('text-caption', selected ? 'text-brand-ink' : 'text-ink-mute')}>
                {index + 1}
              </span>
            </button>
          );
        })}
      </div>

      {/* Câu trạng thái phải nói ĐANG GHI VÀO ĐÂU. Đây là chỗ duy nhất trả lời được câu "tôi
          kéo thanh này thì ai đổi", và không có nó thì cả cụm per-face là một cái bẫy. */}
      {faceIndex !== null ? (
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p className="min-w-0 text-caption text-ink-soft">
            {own
              ? t('Editing person {n} only.', { n: faceIndex + 1 })
              : t('Person {n} is on the shared makeup — the first slider you move gives them their own.', { n: faceIndex + 1 })}
          </p>
          {own ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={ctx.disabled}
              title={t('Drop this person’s own set and put them back on the shared makeup')}
              onClick={() => {
                ctx.set(
                  P.faces,
                  sets.filter((f) => Number(f?.index) !== faceIndex) as unknown as string,
                  'commit',
                );
              }}
            >
              {t('Back to shared')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PANEL
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export function MakeupPanel({ className, ...ctx }: PanelProps) {
  const t = useT();
  const [tab, setTab] = React.useState<MakeupTab>('lips');
  /**
   * Người đang được trang điểm. `null` = bộ CHUNG, áp cho mọi mặt (mặc định §D.24).
   *
   * Sống ở `useToolStore` (state phiên, không vào undo/preset) để dãy chip ở đây và cú bấm
   * trực tiếp lên khuôn mặt trong `Viewer.tsx` luôn đồng bộ hai chiều.
   */
  const faceIndex = useToolStore((s) => s.makeupFaceIndex);
  const setFaceIndex = useToolStore((s) => s.setMakeupFaceIndex);

  /* MỌI THỨ DƯỚI DẢI CHIP dùng ctx ĐÃ ĐỔI ĐÍCH. Công tắc "Makeup" ở khối sticky thì KHÔNG:
     nó là công tắc CẢ STAGE (§D.23) — tắt nó là so "có/không trang điểm" trên toàn ảnh, và
     việc đó phải làm được kể cả khi đang tinh chỉnh riêng một người. */
  const scoped = useFaceScopedCtx(ctx, faceIndex);

  /* `!== false` chứ không `=== true`: params chưa có nhóm makeup (engine builder đang chạy song
     song, preset cũ) thì panel vẫn phải hiện trạng thái mặc định BẬT của TEMPLATE. */
  const enabled = ctx.get(P.enabled) !== false;

  const toggleEnabled = () => !ctx.disabled && ctx.set(P.enabled, !enabled, 'commit');

  /* ── BA LOOK MỘT CHẠM (S6-look, 08/09) ────────────────────────────────────────────────────
     Đọc bằng `scoped.get` chứ không `ctx.get`: đang tinh chỉnh riêng «Người 2» thì câu hỏi
     «look nào đang dùng» phải hỏi về BỘ CỦA NGƯỜI ẤY. `scoped` tự đọc bộ chung khi người này
     chưa có bộ riêng — đúng thứ mọi thanh trượt bên dưới đang hiện. */
  const lookDangDung: MakeupLookId | null =
    MAKEUP_LOOKS.find((look) =>
      Object.entries(look.values).every(([path, value]) => scoped.get(path as ParamPath) === value),
    )?.id ?? null;

  /* GHI qua store CHỨ KHÔNG qua `ctx.set`, và đây là ngoại lệ có chủ ý của luật «panel không
     import store» — cùng ngoại lệ mà `faceGeom` đã mở ở đầu file. Lý do đo được: một look ghi 17
     đường, mà `ctx.set` là cửa MỘT-LÁ-MỘT-LƯỢT ⇒ 17 bước Hoàn tác cho một cú bấm, và 17 lượt gọi
     `/preview`. `applyMakeupLook` gộp cả 17 vào MỘT `next` rồi commit một lần. */
  const apLook = (id: MakeupLookId): void => {
    if (ctx.disabled) return;
    useStore.getState().applyMakeupLook(id, faceIndex);
  };

  return (
    <div className={className}>
      <div className="sticky top-0 z-10 -mx-5 mb-4 bg-surface px-5 pb-3">
        <Switch
          on={enabled}
          role="switch"
          aria-checked={enabled}
          aria-disabled={ctx.disabled || undefined}
          tabIndex={ctx.disabled ? -1 : 0}
          title={t('Turn off to compare with and without makeup — the engine skips the whole stage and every slider keeps its value')}
          onClick={toggleEnabled}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              toggleEnabled();
            }
          }}
          className={cn(
            'w-full cursor-pointer justify-between',
            ctx.disabled && 'pointer-events-none opacity-50',
          )}
          name={t('Makeup')}
        />

        {/* HÀNG LOOK — mở lại 08/09 (S6-look). Ba chip là NÚT THẬT: `role="button"` + Enter/Space,
            cùng khuôn với công tắc Makeup ngay trên nó — một chip chỉ bấm được bằng chuột là một
            chip người dùng bàn phím không với tới.

            Chip đang sáng = mọi thanh của look ấy ĐANG ĐÚNG y bộ số (đo bằng chính `scoped.get`,
            xem `lookDangDung`), chứ không phải một biến nhớ «vừa bấm cái nào». Nhớ bằng biến thì
            kéo tay một thanh xong chip vẫn sáng — nó sẽ nói dối đúng lúc người dùng cần tin nó
            nhất. Không look nào khớp thì không chip nào sáng, và đó là trạng thái đúng. */}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {MAKEUP_LOOKS.map((look) => {
            const on = look.id === lookDangDung;
            return (
              <Chip
                key={look.id}
                tone={on ? 'blue' : 'neutral'}
                role="button"
                aria-pressed={on}
                aria-disabled={ctx.disabled || undefined}
                tabIndex={ctx.disabled ? -1 : 0}
                title={t('One tap sets every makeup slider to this look. Hair dye, contact lenses and the Makeup switch are left alone.')}
                onClick={() => apLook(look.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    apLook(look.id);
                  }
                }}
                className={cn(
                  'cursor-pointer select-none',
                  ctx.disabled && 'pointer-events-none opacity-50',
                )}
              >
                {t(look.label)}
              </Chip>
            );
          })}
        </div>

        {/* CHỌN NGƯỜI đứng TRÊN chọn bộ phận: "trang điểm cho ai" là câu hỏi đến trước "trang
            điểm chỗ nào". Tự ẩn khi ảnh chỉ có một mặt. */}
        <FaceStrip ctx={ctx} faceIndex={faceIndex} onSelect={setFaceIndex} />

        <div className="mt-2.5">
          {/* `iconLabel`: hình + chữ. Chỉ-hình như tab Reshape không dùng được ở đây — bốn trong
              tám bộ phận (Má, Tóc, Lens, Khối) không có pictogram nào nói đúng tên chúng trong
              bất kỳ bộ icon nào, và một dải mà nửa số chip phải đoán là một dải chậm hơn chữ. */}
          <ChipTabs
            label="Makeup area"
            appearance="iconLabel"
            options={TABS.map((entry) => ({ value: entry.value, label: entry.label, icon: entry.icon }))}
            value={tab}
            disabled={ctx.disabled}
            onChange={setTab}
          />
        </div>
      </div>

      {/* Nhóm tắt vẫn CHỈNH ĐƯỢC — mờ đi nghĩa là "không nằm trong bản render đang nhìn", không
          phải "khoá" (cùng luật với bypass của Group). */}
      <div className={cn(!enabled && 'opacity-50')}>
        {/* `scoped`, KHÔNG phải `ctx`. Đây là một dòng duy nhất và nó là cả cơ chế per-face:
            sáu bảng `GroupDef` cùng năm khu màu ở trên không biết per-face tồn tại, chúng chỉ
            ghi vào `makeup.lips.amount` như mọi khi — `scoped` là thứ đổi đích của chúng. */}
        <TabBody tab={tab} ctx={scoped} />
      </div>
    </div>
  );
}
