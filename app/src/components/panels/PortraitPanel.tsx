/**
 * PORTRAIT RETOUCHING — chỉ hiện control đã có pixel consumer thật.
 *
 * Bảng dưới đây LÀ nguồn chuẩn của ánh xạ giao diện ↔ tham số cho tab này: mỗi hàng một trường
 * trong `engine/retouch/params.py`. (Trước 02/08 nó được chép từ bản mô tả màn hình cũ; bản ấy
 * đã bỏ vì bảng ở đây mới là thứ đang chạy.) KHÔNG hàng nào được đặt tên theo trí nhớ: sai một chữ trong
 * `path` là một slider im lặng — nó kéo được, nó lưu vào preset, và nó không đổi một pixel.
 *
 * BỐN GIÁ TRỊ MẶC ĐỊNH KHÔNG PHẢI 0, và chúng là lý do nút reset phải đọc bảng này chứ không
 * phải "gán 0 cho mọi thứ":
 *
 *     blemish.acne_weight     100      trọng số, không phải cường độ
 *     blemish.freckle_weight  100
 *     skin.high_frequency      10      tỉ lệ 10/50 của Evoto: động mạnh vào tần thấp,
 *     skin.low_frequency       50      gần như không đụng tần cao — đó là chỗ giữ lỗ chân lông
 *     skin.sculpt_features     80
 *     skin.sculpt_contours     80
 *     skin.grain_match       true
 *
 * BỐN TRƯỜNG TỪNG BỊ ẨN — TỪ 01/08 CHÚNG CHẠY THẬT VÀ ĐỀU CÓ MẶT Ở PANEL NÀY:
 *
 *     tone.unify_body          `skintone.unify_body()`   — 44k–231k px đổi, maxΔ 8.3–11.7/255
 *     blemish.nostril_cleanup  `nostril.cleanup()`       — 970–1.538 px đổi, maxΔ 6.5–12.1/255
 *     blemish.lip_flakes       `makeup.lip_flakes()`     — 1.750–3.429 px đổi, maxΔ 18.2–20.3/255
 *     skin.grain_amount        `noise.add_grain` tay lái — 94k–137k px đổi, maxΔ 25.3–26.8/255
 *
 * (Ba ảnh demo, đo qua `pipeline.apply` thật; mỗi núm ở 0 ra ĐÚNG 0 px đổi.) Câu cũ ở chỗ này
 * nói chúng "chưa có consumer" — đó là lý do chúng bị giấu, và câu đó nay SAI. Ai đọc lại file
 * này đừng dựa vào trí nhớ: đường dây nằm ở `pipeline._stages`, grep tên hàm là thấy.
 *
 * Surface và Glossiness đã có consumer thật trong `freqsep.surface()`.
 */
import React from 'react';
import { useNhipKhiHien } from '../../hooks/useNhipKhiHien';

import {
  SubjectChildGlyph, SubjectElderlyFemaleGlyph, SubjectElderlyMaleGlyph, SubjectFemaleGlyph,
  SubjectMaleGlyph,
} from './FaceGlyphs';
import { BrushBar, ChipTabs, GroupList, numberAt, SectionHeader } from './Group';
import type { BrushBarLabels, GetParam, GroupDef, PanelContext, PanelProps } from './Group';
import { readStrokes, removeStroke, toggleStroke } from '../../lib/brushStrokes';
import { HEAL_MODE_LABEL, HEAL_MOVE_FEATURE, HEAL_OBJECT_FEATURE, HEAL_VAN_FEATURE, VAN_KIEU_LABEL } from '../../lib/healTools';
import type { HealStrokeAny, VanKieu } from '../../lib/healTools';
import { HEAL_RADIUS_MAX, HEAL_RADIUS_MIN, useHealStore } from '../../store/useHealStore';
import type { HealTool } from '../../store/useHealStore';
import { engineFeatures } from '../../lib/api';
import { BrushToolbar, Button, Callout, ConfirmPopover, Divider, PopoverAnchor, ResizeGrip, SegmentedControl, Slider } from '../ui';
import { khoSanSang as khoChieuSauSanSang } from '../../lib/depth/cuaAnhSang';
import { khoSanSang as khoPhucHoiSanSang } from '../../lib/facerestore/cuaPhucHoi';
import { TocLongMi } from './portrait/TocLongMi';
import { HangChonDom } from './portrait/ChonDom';
import { nhomMinDaDaTang } from './portrait/MinDaDaTang';
import { useStore } from '../../store/useStore';
import { useTocLongMiStore } from '../../store/useTocLongMiStore';
import { CLEANUP_GROUP, PIPELINE_VERSION_CURRENT, PIPELINE_VERSION_LEGACY, PROTECT_GROUP, SKIN_CBDL_FEATURE, pipelineVersionOf } from '../../lib/types';
import type { LocalMaskStroke } from '../../lib/types';
/* `translate`/`getLang` (bản KHÔNG-hook) chứ không `useT`: `format` của một hàng là hàm thuần
   nằm trong hằng `GROUPS` ngoài component, không gọi hook được. Nó vẫn đổi theo ngôn ngữ vì
   `<Group>` có `useT()` nên đổi ngôn ngữ là cả cây render lại và `format` được gọi lại. */
import { getLang, translate, useT } from '../../lib/i18n';
import { fetchHealCost } from '../../lib/healCost';
import type { HealCost } from '../../lib/healCost';

/**
 * Năm nhóm chủ thể của `SUBJECT_PRESETS`. Chọn một chip GHI ĐÈ toàn bộ cây params, nên vỏ
 * panel phải hỏi lại khi ảnh đang dirty — đó là việc của `onSubjectChange`.
 *
 * CHỈ CÓ HÌNH, KHÔNG CÓ CHỮ — theo quy ước tóc dài / tóc ngắn như Evoto. Đo trong chính app:
 * bề ngang nội dung panel là 320px, mà năm chip CHỮ cộng lại 62+48+52+77+81 = 320px cộng 4 khe
 * 6px = 344px. Chúng XUỐNG HAI HÀNG, cao 54px. Năm chip hình cao 32px, rộng 184px, một hàng.
 * Với dải này dính đầu panel thì chênh lệch đó là chiều cao mất VĨNH VIỄN, không phải mất một lần.
 *
 * `label` KHÔNG mất đi khi có `icon`: `ChipTabs` đẩy nó vào `aria-label`, còn `title` ở đây đưa
 * nó ra tooltip. Một hình không tự nói ra tên của nó, và "Elderly F" so với "Elderly M" là thứ
 * không hình vẽ 18px nào phân biệt chắc chắn bằng chữ.
 */
const SUBJECTS: ReadonlyArray<{ value: string; label: string; title: string; icon: React.ReactNode }> = [
  { value: 'female', label: 'Female', title: 'Female', icon: <SubjectFemaleGlyph /> },
  { value: 'male', label: 'Male', title: 'Male', icon: <SubjectMaleGlyph /> },
  { value: 'child', label: 'Child', title: 'Child', icon: <SubjectChildGlyph /> },
  { value: 'elderly_female', label: 'Elderly F', title: 'Elderly F', icon: <SubjectElderlyFemaleGlyph /> },
  { value: 'elderly_male', label: 'Elderly M', title: 'Elderly M', icon: <SubjectElderlyMaleGlyph /> },
];

/**
 * Bốn mẫu bề mặt da. Gradient chép từ hằng `TEX` của `prototype/index.html` theo yêu cầu của
 * §8.5 — đây là NỘI DUNG (một mẩu da mẫu), không phải màu của giao diện, nên nó không đi qua
 * token màu và không được dùng cho bất cứ thứ gì khác.
 */
const TEXTURE_SWATCH: Record<string, string> = {
  none: 'var(--color-sunken)',
  matte: 'linear-gradient(135deg,#f3d9c8,#e3bda6)',
  satin: 'linear-gradient(135deg,#fbe4d4,#edc4ac 60%,#fff)',
  dewy: 'radial-gradient(circle at 32% 28%,#fff,#fbdcc7 42%,#e9b99e)',
};

/**
 * Nhãn lựa chọn Surface = một chấm da mẫu + chữ. Là COMPONENT chứ không phải hàm trả JSX, để nó
 * gọi được `useT()`: `translateGroupDef` chỉ dịch được nhãn lựa chọn khi nhãn là CHUỖI, còn ở đây
 * nhãn là một node. Component tự dịch phần chữ của mình là đường ngắn nhất giữ được cả hai.
 */
function TextureSwatch({ value, label }: { value: string; label: string }) {
  const t = useT();
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="size-3 shrink-0 rounded-full shadow-flat"
        style={{ background: TEXTURE_SWATCH[value] }}
        aria-hidden="true"
      />
      {t(label)}
    </span>
  );
}

function swatch(value: string, label: string) {
  return <TextureSwatch value={value} label={label} />;
}

/**
 * `apply()` bỏ qua grain khi không có gì được làm mịn:
 * `smoothing = max(freq_sep, textured_smoothing, skin_softening, blemish_amount) / 100`.
 * Nên hai control grain tắt theo đúng điều kiện đó, chứ không tắt theo cảm tính.
 */
function noSmoothing(get: GetParam): boolean {
  const smoothing = Math.max(
    numberAt(get, 'skin.freq_sep', 0),
    numberAt(get, 'skin.textured_smoothing', 0),
    numberAt(get, 'skin.skin_softening', 0),
    numberAt(get, 'blemish.blemish_amount', 0),
  );
  return smoothing === 0;
}

/**
 * THỨ TỰ NHÓM = THỨ TỰ TAY LÀM, KHÔNG PHẢI THỨ TỰ CỦA BẢNG ÁNH XẠ Ở TRÊN.
 *
 * `Skin Retouching` đứng ĐẦU vì đó là nhóm được chạm mỗi tấm ảnh; năm nhóm còn lại giữ nguyên
 * thứ tự cũ. Đây thuần là thứ tự HIỆN — không nhóm nào đổi `id`, đổi `path`, hay đổi mặc định,
 * nên preset cũ đọc lên vẫn khớp từng trường một.
 *
 * SÁU NHÓM ĐỀU `defaultOpen: true`: `Group.tsx` đọc `ctx.openGroups?.[id] ?? openLocal`, mà
 * store khởi tạo `openGroups: {}` (`useStore.ts:623`) — nên cờ này chính là trạng thái lúc mở
 * app, và chỉ có nó. Bỏ hẳn `defaultOpen: false` thay vì để nhóm nào đó đóng: cuộn qua một
 * nhóm đóng rẻ hơn nhiều so với việc không biết là nó có ở đó.
 */
const GROUPS: readonly GroupDef[] = [
  {
    id: 'skin',
    title: 'Skin Retouching',
    defaultOpen: true,
    rows: [
      {
        kind: 'slider',
        label: 'Frequency Separation',
        path: 'skin.freq_sep',
        polarity: 'unipolar',
        default: 0,
        nest: [
          { kind: 'slider', label: 'High Frequency', path: 'skin.high_frequency', polarity: 'unipolar', default: 10 },
          { kind: 'slider', label: 'Low Frequency', path: 'skin.low_frequency', polarity: 'unipolar', default: 50 },
        ],
      },
      /* HAI HÀNG THƯỚC của section này. Cờ `ruler` là của HÀNG (`SliderRowDef.ruler`), nên khai
         ở đây không đụng tới `Group.tsx` và không đổi hàng nào khác — bốn hàng còn lại của nhóm
         vẫn là track+núm. Thước chỉ đổi ÁO: `path`, `polarity`, mặc định 0 giữ nguyên. */
      {
        kind: 'slider',
        label: 'Textured Smoothing',
        path: 'skin.textured_smoothing',
        polarity: 'unipolar',
        default: 0,
        ruler: true,
      },
      {
        kind: 'slider',
        label: 'Skin Softening',
        path: 'skin.skin_softening',
        polarity: 'unipolar',
        default: 0,
        ruler: true,
      },
      { kind: 'slider', label: 'Even (Dodge & Burn)', path: 'skin.even', polarity: 'unipolar', default: 0 },
      {
        kind: 'slider',
        label: 'Sculpt (Dodge & Burn)',
        path: 'skin.sculpt',
        polarity: 'unipolar',
        default: 0,
        nest: [
          { kind: 'slider', label: 'Facial Features', path: 'skin.sculpt_features', polarity: 'unipolar', default: 80 },
          { kind: 'slider', label: 'Facial Contours', path: 'skin.sculpt_contours', polarity: 'unipolar', default: 80 },
        ],
      },
    ],
  },
  {
    id: 'cleanup',
    title: 'Cleanup',
    defaultOpen: true,
    /* HAIR-01 (18/09) — nhóm DUY NHẤT mà nút Cọ sửa một MASK chứ không tô một hiệu ứng, nên
       chấm «?» phải nói ra ĐÚNG việc engine làm, kể cả chỗ nó làm không tốt:
       (a) cọ KHÔNG vá cả vòng cọ — trong vùng tô, chỉ vật MẢNH nổi lên khỏi chung quanh mới
           được vá (`strayhair.strand_gate`); tô lên khối tóc hay da trơn gần như không đổi gì.
           Nói ra vì nếu không, người dùng tô một vòng lên mái tóc rồi tưởng cọ hỏng;
       (b) chân mày / lông mi / môi / mũi KHÔNG bao giờ bị cọ này vá — vùng cấm giải phẫu nằm
           trong engine (`strayhair.ADD_FEATURE_GROW`), vì chúng cũng là vật MẢNH nên cổng
           «có sợi không» một mình không phân biệt nổi. Bản đầu để lọt và đo được 3 071 px chân
           mày bị ăn mất, đỉnh 74,8/255;
       (c) sợi bay trên phông CÓ VÂN vá bằng Telea (suy từ lân cận) chứ không bằng mức nền, nên
           kém hơn trên phông studio phẳng;
       (d) cọ chỉ có hiệu lực khi thanh trượt > 0 — engine không đọc mask tóc con ở mức 0. Nút
           Cọ tự mờ ở đó (`MASK_BRUSH_REQUIRES` trong Group.tsx), nên câu này chỉ để giải thích. */
    info: 'Stray Hair Removal finds loose strands by itself. Hold the brush to correct it: paint over a strand it missed, hold Alt to take one back out so it stays. Inside what you paint only thin strands get patched — solid hair and plain skin are left alone, and brows, lashes, lips and the nose are never touched. Flying hairs over a plain studio backdrop repair best; over a patterned background the fill is guessed from the surroundings and stays rougher. The brush is only available while the slider is above 0, because that is when the engine reads the mask at all.',
    rows: [
      {
        kind: 'slider',
        label: 'Stray Hair Removal',
        path: 'blemish.stray_hair',
        polarity: 'unipolar',
        default: 0,
      },
    ],
  },
  {
    id: 'blemish',
    title: 'Blemish Removal',
    defaultOpen: true,
    rows: [
      {
        kind: 'slider',
        label: 'Freckles & Acne',
        path: 'blemish.blemish_amount',
        polarity: 'unipolar',
        default: 0,
        /* Hai hàng con là TRỌNG SỐ giữa hai loại khuyết điểm — `blemish.classify` tách mụn
           viêm đỏ (a* cao trong Lab) khỏi tàn nhang melanin (b* cao) — chứ không phải cường
           độ. Chúng chỉ có nghĩa khi master > 0, nên `SliderRow` tự tắt chúng ở lúc đó. */
        nest: [
          { kind: 'slider', label: 'Acne', path: 'blemish.acne_weight', polarity: 'unipolar', default: 100 },
          { kind: 'slider', label: 'Freckles', path: 'blemish.freckle_weight', polarity: 'unipolar', default: 100 },
        ],
      },
      {
        kind: 'switch',
        label: 'Face Mole Removal',
        path: 'blemish.remove_moles',
        default: false,
        title: 'Off by default: a mole is how a face is recognised — removing it is the operator’s call, not the app’s',
      },
      /* CHỌN TỪNG ĐỐM (SPOT-01, 18/09) — đứng ngay dưới ba điều khiển quyết định «đốm nào bị
         xoá» (thanh chính · hai trọng số · công tắc nốt ruồi) vì nó là nấc mịn nhất của cùng câu
         hỏi ấy. Hàng `custom`: nút Đặt lại nhóm KHÔNG đụng `spots_off` (đốm giữ tay đi theo ảnh,
         không theo mặc định của nhóm) — hàng tự mang nút «Remove all again» của nó. */
      {
        kind: 'custom',
        id: 'spot-markers',
        render: (ctx, disabled) => <HangChonDom ctx={ctx} disabled={disabled} />,
      },
      { kind: 'slider', label: 'Reduce Face Shine', path: 'blemish.reduce_shine', polarity: 'unipolar', default: 0 },
      { kind: 'slider', label: 'Dark Circles', path: 'blemish.dark_circles', polarity: 'unipolar', default: 0 },
      { kind: 'slider', label: 'Eye Bags', path: 'blemish.eye_bags', polarity: 'unipolar', default: 0 },
      /* SCREENS #28 và #29 — hai hàng ⛔ suốt từ đầu, sống từ 01/08. Cả hai đứng ở cuối nhóm
         theo đúng thứ tự bảng, và cả hai đều nói ra ĐIỀU MÌNH KHÔNG LÀM: một cái chừa lỗ mũi
         đen, một cái chừa vân môi. Đó là câu người dùng cần trước khi kéo, vì "làm sạch mũi"
         nghe rất giống "xoá luôn hai cái lỗ". */
      {
        kind: 'slider',
        label: 'Nostril Cleanup',
        path: 'blemish.nostril_cleanup',
        polarity: 'unipolar',
        default: 0,
        title: 'Cleans the skin AROUND the nostrils — dark specks, stray hairs, the greasy shadow in the crease. The nostril openings themselves stay black.',
      },
      {
        kind: 'slider',
        label: 'Lip Wrinkles & Flakes',
        path: 'blemish.lip_flakes',
        polarity: 'unipolar',
        default: 0,
        /* Nói rõ nó KHÁC son ở chỗ nào: hàng này nằm ở tab Retouch chứ không ở Makeup vì
           dưỡng môi là bước TRƯỚC son, và người không đánh son vẫn cần nó. */
        title: 'Dry, flaky lips lose the flakes — the lip’s own lines stay. This is lip care, and it runs BEFORE any lipstick, so it never scrapes the color off.',
      },
    ],
  },
  {
    id: 'wrinkle',
    title: 'Facial Wrinkles',
    defaultOpen: true,
    rows: [
      { kind: 'slider', label: 'Forehead Wrinkles', path: 'wrinkle.forehead', polarity: 'unipolar', default: 0 },
      { kind: 'slider', label: 'Eleven Lines', path: 'wrinkle.eleven_lines', polarity: 'unipolar', default: 0 },
      { kind: 'slider', label: 'Eye Wrinkles', path: 'wrinkle.eye_wrinkles', polarity: 'unipolar', default: 0 },
      { kind: 'slider', label: 'Nasal Wrinkles', path: 'wrinkle.nasal', polarity: 'unipolar', default: 0 },
      /* Cặp L/R `unipolar` DUY NHẤT của cả app — mọi cặp khác là warp và là `bipolar`.
         Đây chính là lý do `polarity` phải khai, không được suy ra từ "có L/R hay không". */
      {
        kind: 'pair',
        label: 'Smile Line',
        left: 'wrinkle.smile_line_l',
        right: 'wrinkle.smile_line_r',
        polarity: 'unipolar',
        default: 0,
      },
      { kind: 'slider', label: 'Cheek Wrinkles', path: 'wrinkle.cheek', polarity: 'unipolar', default: 0 },
      { kind: 'slider', label: 'Marionette Lines', path: 'wrinkle.marionette', polarity: 'unipolar', default: 0 },
      { kind: 'slider', label: 'Perioral Wrinkles', path: 'wrinkle.perioral', polarity: 'unipolar', default: 0 },
      { kind: 'slider', label: 'Neck Wrinkles', path: 'wrinkle.neck', polarity: 'unipolar', default: 0 },
    ],
  },
  {
    id: 'texture',
    title: 'Skin Texture',
    defaultOpen: true,
    /* HAIR-01 (18/09) — nhóm này vừa mở nút Cọ, nên chấm «?» phải nói ra NGOẠI LỆ đã có sẵn
       trong engine: nhánh hạt TỰ KHỚP (công tắc Match Grain) đi theo cọ của nhóm «Skin
       Retouching», không theo cọ ở đây, vì nó chỉ là phần BÙ cho thứ bước làm mịn lấy đi. Không
       nói ra thì người dùng tô một vùng, thấy hạt không đổi, và kết luận là cọ hỏng. */
    info: 'Surface, Glossiness, Texture, Clarity and a hand-set Grain Amount follow this group’s brush. Match Grain is the exception: it only replaces what smoothing removed, so it follows the Skin Retouching brush instead.',
    rows: [
      {
        kind: 'choice',
        label: 'Surface',
        path: 'skin.texture_preset',
        default: 'none',
        options: [
          { value: 'none', label: swatch('none', 'None') },
          { value: 'matte', label: swatch('matte', 'Matte') },
          { value: 'satin', label: swatch('satin', 'Satin') },
          { value: 'dewy', label: swatch('dewy', 'Dewy') },
        ],
      },
      { kind: 'slider', label: 'Glossiness', path: 'skin.glossiness', polarity: 'bipolar', default: 0 },
      /* `skin.texture` KHÔNG phải `color.texture`. Cùng nhãn, khác section, khác trường — và
         một cái chạy còn một cái thì không. Chỉ `path` phân biệt được hai cái này. */
      { kind: 'slider', label: 'Texture', path: 'skin.texture', polarity: 'bipolar', default: 0 },
      { kind: 'slider', label: 'Clarity', path: 'skin.clarity', polarity: 'unipolar', default: 0 },
      {
        kind: 'switch',
        label: 'Match Grain',
        path: 'skin.grain_match',
        default: true,
        title: 'Only has an effect while something is being smoothed',
        disabledWhen: noSmoothing,
      },
      /* SCREENS #54. HAI ĐIỀU PHẢI GIỮ ĐÚNG, cả hai đều đã có người trả giá:
         · 0 KHÔNG phải "tắt hạt" mà là "TỰ ĐỘNG" — engine tự đo nhiễu vùng ngoài da rồi khớp
           lại. Nên số đọc ở 0 là chữ, không phải con số 0. Muốn tắt hẳn hạt thì dùng công tắc
           Match Grain ngay trên.
         · KHÔNG gắn `disabledWhen: noSmoothing` cho hàng này, dù hàng công tắc phía trên có.
           Nhánh tay của engine cố ý chạy KỂ CẢ khi không làm mịn gì (xem `pipeline._stages`):
           gác thêm điều kiện ở UI là thanh lại câm trên preset không làm mịn — đúng cái bệnh
           mà đợt 01/08 đi chữa. */
      {
        kind: 'slider',
        label: 'Grain Amount',
        path: 'skin.grain_amount',
        polarity: 'unipolar',
        default: 0,
        format: (v) => (v <= 0 ? translate(getLang(), 'AUTO') : `${Math.round(v)}`),
        title: '0 = the engine measures the noise outside the skin and matches it. Above 0 you set the amount yourself and the engine stops guessing — it works even with no smoothing at all.',
      },
    ],
  },
  {
    id: 'tone',
    title: 'Skin Tone',
    defaultOpen: true,
    rows: [
      { kind: 'slider', label: 'Unify Face Complexion', path: 'tone.unify_face', polarity: 'unipolar', default: 0 },
      /* SCREENS #16. Đích của nó là TRUNG VỊ SẮC (a·b trong Lab) CỦA KHUÔN MẶT đã retouch, không phải màu
         trung bình của chính cổ/vai — việc cần làm là "cổ khớp mặt", không phải "cổ đều màu".
         GIỚI HẠN PHẢI NÓI THẲNG (y như `unify_face`): nó GIỮ NGUYÊN L*, tức sửa được SẮC mà
         không sửa được SÁNG. Ảnh nào mặt và thân lệch nhau vì đèn key chỉ đánh vào mặt thì
         thanh này không cứu được — và người dùng phải biết trước, chứ không phải kéo hết cỡ
         rồi mới ngờ là thanh hỏng. */
      {
        kind: 'slider',
        label: 'Unify Body Complexion',
        path: 'tone.unify_body',
        polarity: 'unipolar',
        default: 0,
        title: 'Pulls the neck, chest and shoulders onto the SAME skin tone as the retouched face. It shifts colour only — a body left darker than the face by the lighting stays darker. The face itself is never touched.',
      },
      { kind: 'slider', label: 'Temperature', path: 'tone.temperature', polarity: 'bipolar', default: 0 },
      { kind: 'slider', label: 'Tint', path: 'tone.tint', polarity: 'bipolar', default: 0 },
      { kind: 'slider', label: 'Skin Radiance', path: 'tone.radiance', polarity: 'unipolar', default: 0 },
      { kind: 'slider', label: 'Rosy Complexion', path: 'tone.rosy', polarity: 'bipolar', default: 0 },
    ],
  },
];

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ÁNH SÁNG 3D — nhóm THỨ BẢY, và là nhóm DUY NHẤT MỌC RA CÓ ĐIỀU KIỆN
   ══════════════════════════════════════════════════════════════════════════════════════════

   VÌ SAO KHÔNG NẰM TRONG `GROUPS`. Sáu nhóm kia chạy được trên mọi bản cài; nhóm này cần một
   model 99 MB nằm NGOÀI bản cài (`retouch/relight.py`, kho chung `…/SKY_Engine/DEPTH`). Vẽ năm
   thanh trượt khi chưa có trọng số là năm thanh CÂM — kéo được, lưu vào preset, và lượt xuất
   chết bằng một câu `ThieuTrongSo`. Đúng lớp hỏng mà chính file này đã đi chữa một đợt (xem
   khối «BỐN TRƯỜNG TỪNG BỊ ẨN» ở đầu file), nên ở đây làm ngược lại: **thiếu trọng số thì nhóm
   vẫn có mặt, nhưng thân nó là MỘT DÒNG chỉ đường về Trung tâm cấu hình**, không phải năm thanh.

   Nhóm vẫn CÓ MẶT chứ không biến mất, và đó là chủ ý: một tính năng vắng hẳn khỏi màn hình là
   một tính năng người dùng không biết là có — họ sẽ không bao giờ đi tải cái model ấy.

   VÌ SAO HAI NÚM HƯỚNG LÀ LƯỠNG CỰC. Slider polarity rule (§C-15 of `docs/BAY-RETOUCH.md`): đơn
   cực là «một LƯỢNG» (núm nghỉ bên trái), lưỡng cực là «một CHIỀU» (núm nghỉ ở GIỮA). Hướng đèn
   đúng là một chiều: 0 = đèn ngay trên trục ống kính, trái/phải là hai phía của cùng một trục.
   Một thanh 0…360° cho góc phương vị thì đọc được về mặt toán nhưng núm nghỉ của nó nằm ở một
   chỗ vô nghĩa, và người kéo phải nhớ 180 là bên nào. `pipeline.GOC_TOI_DA` đổi ±100 thành ±70°.
*/

const NHOM_ANH_SANG: GroupDef = {
  id: 'light',
  title: '3D Lighting',
  defaultOpen: true,
  /* 05/09: câu «it cannot move the light that was already there» đã hết đúng — thanh «Fade
     Existing Light» ngay dưới là nửa còn lại của việc dời đèn (`relight.lam_diu_den_co_san`). */
  info: 'Estimates the subject’s depth, derives surface normals from it, and lights that form. Fade the light the photo already has, then add a lamp from a new direction — that is how a light gets moved.',
  rows: [
    {
      kind: 'slider',
      label: 'Relight Strength',
      path: 'light.relight',
      polarity: 'unipolar',
      default: 0,
      title: 'Adds one virtual directional lamp onto the subject only. It works in luminance, so skin colour never shifts, and it soft-clips, so highlights never blow out.',
      nest: [
        { kind: 'slider', label: 'Light Left / Right', path: 'light.light_yaw', polarity: 'bipolar', default: 0 },
        { kind: 'slider', label: 'Light Low / High', path: 'light.light_pitch', polarity: 'bipolar', default: 0 },
        { kind: 'slider', label: 'Light Softness', path: 'light.light_softness', polarity: 'unipolar', default: 30 },
      ],
    },
    {
      /* LÀM DỊU ĐÈN CÓ SẴN (05/09, feedback vòng 2 mục 3.6). Đứng SAU thanh đèn mới trên màn hình
         dù engine chạy nó TRƯỚC: người dùng nghĩ «thêm đèn» trước, rồi mới thấy cần dịu đèn cũ —
         thứ tự đọc là thứ tự phát hiện ra nhu cầu, còn thứ tự chạy là chuyện của `pipeline`. */
      kind: 'slider',
      label: 'Fade Existing Light',
      path: 'light.neutralize',
      polarity: 'unipolar',
      default: 0,
      title: 'Flattens the directional shading the photo’s own key light left on the subject — fitted on the face’s real form, applied in proportion, so pores and hair strands stay. Hard-edged cast shadows and specular hot-spots are not touched: pair it with Remove Cast Shadows for those.',
    },
    {
      kind: 'slider',
      label: 'Remove Cast Shadows',
      path: 'light.shadow_removal',
      polarity: 'unipolar',
      default: 0,
      title: 'Lifts the dark patches on skin that the face’s own shape cannot explain — a nose shadow on the cheek, a fringe across the forehead. The shaded side of a face is form, not a cast shadow, so it is left alone.',
    },
  ],
};

/** Nhóm THAY THẾ khi chưa có trọng số: một dòng, chỉ đường, kèm nút mở Trung tâm cấu hình. */
function nhomThieuModel(t: (s: string) => string, onOpenControlCenter?: () => void): GroupDef {
  return {
    id: 'light',
    title: '3D Lighting',
    defaultOpen: true,
    rows: [
      {
        kind: 'custom',
        id: 'thieu-model',
        render: () => (
          <Callout
            tone="neutral"
            size="sm"
            actions={
              onOpenControlCenter ? (
                <Button size="sm" variant="secondary" onClick={onOpenControlCenter}>
                  {t('Open Config Hub')}
                </Button>
              ) : undefined
            }
          >
            {/* Câu NGẮN trên mặt, cái giá (99 MB) trong `title` — luật chữ gọn của Đại ca: một
                dòng chỉ đường không được ăn bằng ba dòng giảng. */}
            <span title={t('3D lighting needs a 99 MB depth model — download it in Config Hub › Retouch.')}>
              {t('Needs the depth model — get it in Config Hub.')}
            </span>
          </Callout>
        ),
      },
    ],
  };
}

/**
 * «Đã có trọng số chiều sâu chưa» — `null` là CHƯA KỊP HỎI, không phải «không có».
 *
 * Hỏi tầng RUST (`depth_kho_san_sang`) — engine không có route trạng thái riêng (`GET /relight` đã
 * gỡ 23/09 vì không ai gọi). Rust và Python đọc CHUNG một `depth-settings.json` và chung một kho,
 * nên câu trả lời không thể lệch phía engine — và đường Rust còn đúng cả khi engine chưa dậy. Ngoài vỏ
 * app (dev `vite`, mọi bộ kiểm) thì không có Tauri ⇒ `false` ⇒ hiện dòng chỉ đường, đúng thứ
 * người xem bản web nên thấy.
 */
function useCoModelChieuSau(): boolean | null {
  const [co, setCo] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) {
      setCo(false);
      return undefined;
    }
    let song = true;
    void khoChieuSauSanSang()
      .then((k) => { if (song) setCo(k.sanSang); })
      .catch(() => { if (song) setCo(false); });
    return () => { song = false; };
  }, []);
  return co;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PHỤC HỒI CHI TIẾT — nhóm THỨ TÁM, nhóm thứ HAI mọc ra có điều kiện
   ══════════════════════════════════════════════════════════════════════════════════════════

   CÙNG KHUÔN `NHOM_ANH_SANG` ngay trên, cùng lý do: model 292 MB nằm NGOÀI bản cài
   (`retouch/face_restore.py`, kho chung `…/SKY_Engine/FaceRestore`). Thiếu trọng số thì nhóm vẫn
   CÓ MẶT nhưng thân nó là một dòng chỉ đường — một tính năng vắng hẳn khỏi màn hình là một tính
   năng người dùng không biết là có.

   VÌ SAO ĐỨNG TRƯỚC «Skin Retouching» KHI ĐƯỢC GHÉP VÀO DANH SÁCH. Thứ tự nhóm của panel này là
   THỨ TỰ TAY LÀM (xem khối trên `GROUPS`), và engine chạy phục hồi chi tiết TRƯỚC mọi bước chân
   dung (`pipeline._portrait`: ngay sau dò mặt, trước blemish/wrinkle/skin). Dựng lại kết cấu rồi
   mới làm mịn là đúng chiều; làm ngược là làm mịn xong rồi bắt mạng dựng lại chính cái vừa xoá.
   Màn hình phải đọc ra đúng thứ tự ấy.

   HAI THANH, KHÔNG PHẢI MỘT — và đây là hai NÚM chứ không phải một núm với hai mức:
     · «Face Detail»  hoà trong TOÀN vòng viền mặt: mắt, mi, mày, môi, răng, da.
     · «Skin Detail»  chỉ trong vùng DA (`faceparse` đã trừ mắt/mày/môi/răng) và engine pha yếu
       một nửa. Đây là núm dùng hằng ngày: nó dọn kết cấu da mà KHÔNG cho mạng vẽ lại đôi mắt.
   Chúng cùng MỘT lượt suy diễn nên bật cả hai không tốn gấp đôi thời gian.

   CẢ HAI ĐƠN CỰC, MẶC ĐỊNH 0. Slider polarity rule (§C-15 of `docs/BAY-RETOUCH.md`): đơn cực là «một
   LƯỢNG», núm nghỉ bên trái — và đây đúng là một lượng (pha bao nhiêu phần bản phục hồi vào).
   Mặc định 0 là một quyết định về ẢNH KHÁCH, không phải một giá trị khởi tạo: một mạng dựng lại
   khuôn mặt không được tự bật, và không preset chủ thể nào chạm tới nhóm này.
*/

const NHOM_PHUC_HOI: GroupDef = {
  id: 'restore',
  title: 'Detail Restoration',
  defaultOpen: true,
  info: 'Rebuilds facial texture that compression, low light or a soft lens erased. It runs on the face you photographed — it does not generate a new one. Costs about 1.2 s per face, no matter how large the image is.',
  rows: [
    {
      kind: 'slider',
      label: 'Face Detail',
      path: 'restore.face_detail',
      polarity: 'unipolar',
      default: 0,
      title: 'Rebuilds the whole face inside the face outline — eyes, lashes, brows, lips, teeth and skin. Strong values let the network redraw a squinting eye, so keep it low on faces you must not change.',
    },
    {
      kind: 'slider',
      label: 'Skin Detail',
      path: 'restore.skin_detail',
      polarity: 'unipolar',
      default: 0,
      title: 'Same pass, skin only — eyes, brows, lips and teeth are excluded, and it is blended at half strength. This is the everyday setting: it cleans up texture without letting the network redraw the eyes.',
    },
  ],
};

/** Nhóm THAY THẾ khi chưa có trọng số: một dòng, chỉ đường, kèm nút mở Trung tâm cấu hình. */
function nhomThieuModelPhucHoi(t: (s: string) => string, onOpenControlCenter?: () => void): GroupDef {
  return {
    id: 'restore',
    title: 'Detail Restoration',
    defaultOpen: true,
    rows: [
      {
        kind: 'custom',
        id: 'thieu-model-phuc-hoi',
        render: () => (
          <Callout
            tone="neutral"
            size="sm"
            actions={
              onOpenControlCenter ? (
                <Button size="sm" variant="secondary" onClick={onOpenControlCenter}>
                  {t('Open Config Hub')}
                </Button>
              ) : undefined
            }
          >
            <span title={t('Detail restoration needs a 292 MB model — download it in Config Hub › Retouch.')}>
              {t('Needs the restore model — get it in Config Hub.')}
            </span>
          </Callout>
        ),
      },
    ],
  };
}

/**
 * «Đã có trọng số phục hồi chưa» — `null` là CHƯA KỊP HỎI, không phải «không có».
 *
 * Hỏi tầng RUST (`facerestore_kho_san_sang`) — engine không có route trạng thái riêng
 * (`GET /facerestore` đã gỡ 23/09 vì không ai gọi). Rust và Python đọc CHUNG một
 * `facerestore-settings.json` và chung một kho, và đường Rust còn đúng cả khi engine chưa dậy.
 * Cùng lập luận với `useCoModelChieuSau` ngay trên.
 */
function useCoModelPhucHoi(): boolean | null {
  const [co, setCo] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) {
      setCo(false);
      return undefined;
    }
    let song = true;
    void khoPhucHoiSanSang()
      .then((k) => { if (song) setCo(k.sanSang); })
      .catch(() => { if (song) setCo(false); });
    return () => { song = false; };
  }, []);
  return co;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CÁC CÔNG CỤ VÁ — Spot Healing Brush · Healing Brush · Patch Tool · Xoá vật thể nền (V4).
   Đứng ĐẦU section (lệnh Đại ca), trên cả Skin Retouching.
   ══════════════════════════════════════════════════════════════════════════════════════════

   FIFTH BUTTON `nen` — remove a background object. The gesture is a LASSO (Patch's lasso phase
   with no drag phase: LaMa synthesises content from context, it does not copy from where the
   user points). Same stroke list and same `heal.strokes` replay at export — the mechanism that
   keeps preview = export; `radius` is the edge-blend width, as for Patch. The engine inpaints in
   tiles with a RAM ceiling for large areas (`inpaint_lama.inpaint_lon_vao`). This button does not
   touch `localmask`; it goes through the healing path.

   BỐN NÚT CHO BA CÔNG CỤ GỐC, VÀ CON SỐ BỐN LÀ CÓ LÝ DO
   Quyết định E1 của Boss 01/08 (hàng E1, bảng §M1 của `docs/BAY-RETOUCH.md`):
   *"HAI NÚT RIÊNG — 'xoá nhanh' và 'xoá bằng AI'; Đại ca tự quyết, biết trước có phải
   chờ"*. Spot Healing Brush vì thế có HAI nút (cùng thao tác rà, hai đường vá chênh nhau 1 000
   lần về thời gian), còn Healing Brush và Patch mỗi thứ một nút. Không có nút nào tự đổi sang
   nút khác theo cỡ vết — đó chính là điều E1 cấm.

   VÌ SAO KHỐI NÀY LÀ JSX VIẾT TAY CHỨ KHÔNG PHẢI MỘT `GroupDef`
   `GroupDef` chỉ biết năm kiểu hàng: thanh trượt · cặp L/R · công tắc · lựa chọn · file. Cái ba
   công cụ này cần thì không có kiểu nào trong đó: bốn NÚT cầm công cụ, một trạng thái NGUỒN có
   thể xoá, một ĐỒNG HỒ đếm giây chạy thật, và một DANH SÁCH nét bật/tắt/xoá được từng dòng.
   `BackgroundPanel.SpotControls` đã đi đúng đường này cho cọ rà phông — panel tự vẽ phần của
   mình, `GroupList` lo phần còn lại.

   ĐỒNG HỒ PHẢI ĐẾM THẬT, VÀ DỰ BÁO PHẢI ĐẾN TỪ ENGINE
   E1 nói lý do tồn tại của hai nút là *"biết trước có phải chờ"*. Trước khi bấm thì dự báo là
   thứ duy nhất có; sau khi bấm thì một dự báo đứng yên là thứ tệ nhất — người ngồi chờ không
   phân biệt được "đang chạy" với "treo rồi". Nên nút AI hiện:
     · lúc rảnh   — dự báo LẤY TỪ `healing.cost_estimate()` qua `GET /heal/cost`, gồm cả phí nạp
                    model nếu tiến trình engine chưa nạp lần nào;
     · lúc chạy   — giây thật, cập nhật 10 lần/giây từ `performance.now()`.
   Bản trước chép hai hằng số `2082`/`2721` vào ngay dưới câu chú thích "không phải hằng số chép
   tay ở đây". Chúng đã bị gỡ: máy khác cho con số khác, và một cái nút hứa sai còn tệ hơn một
   cái nút không hứa gì. */

function elapsedLabel(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

/* ── NĂM NÚT ICON, KHÔNG CÒN MỘT CHỮ NÀO TRÊN MÀN HÌNH (lệnh 02/08) ────────────────────────
   Nguyên văn Đại ca: *"tôi ko muốn, tôi muốn chỉ là button icon, simple như photoshop"*, và về
   đoạn văn dài phía trên: *"nó đang để 1 phần ghi chứ dài ngoằng => bỏ, ko cần"*.

   Chữ chỉ RỜI KHỎI MÀN HÌNH chứ không mất: tên + mô tả đầy đủ của từng công cụ vẫn nằm trong
   `title` (tooltip) và `aria-label` (trình đọc màn hình).

   VẼ LẠI 13/09 — Boss: *"Bộ icon của Heal by hand cần design lại đẹp hơn, giống của Photoshop hơn
   để dễ hình dung"*. Bản 02/08 vẽ trên lưới 16 với một thân băng dán 11,8×4,4 không có miếng gạc,
   nên ở cỡ nút ba cái đầu đọc ra ba vạch nghiêng gần giống nhau; và gán ký hiệu NGƯỢC với Photoshop
   (băng dán TRƠN là «Quick», trong khi ở Photoshop băng dán trơn là Healing Brush). Bản này chép
   đúng ký hiệu Photoshop, trên lưới 24 nét 2 — cùng lưới, cùng độ đậm với mọi icon lucide cạnh nó:
     · Quick  (Spot Healing Brush) — băng dán + CUNG CHẤM của «vết» ở góc trên-trái;
     · AI     (Remove Tool)        — băng dán + HAI TIA SÁNG (dấu «máy dựng lại» của Photoshop 2023);
     · Clone  (Healing Brush)      — băng dán TO, TRƠN — đúng hình Healing Brush;
     · Patch  (Patch Tool)         — miếng vá bo góc nghiêng, ĐƯỜNG KHÂU nét đứt chạy sát mép;
     · Nền    (xoá vật thể)        — vòng LASSO nét đứt + tia sáng: khoanh một vòng, máy vẽ lại.
   Băng dán nào cũng có MIẾNG GẠC và bốn LỖ THOÁNG — thứ làm nó đọc ra «băng dán» chứ không phải một
   viên thuốc. Đã soi ở 96 px và ở 16 px trên nền tối lẫn nút đang bật (Browser pane, 13/09). */

/** Khung chung của năm hình — cùng lưới 24, cùng nét 2, vẽ ra 16 px, nên hàng nút không nhấp nhô. */
function HealIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

/**
 * Băng dán nghiêng 45° quanh tâm (cx, cy): thân bo tròn hai đầu, miếng gạc giữa hai vạch, bốn lỗ
 * thoáng. `dai`/`rong` theo trục của chính băng dán.
 */
function bangDan(cx: number, cy: number, dai: number, rong: number, lo: number): React.ReactNode {
  const x = cx - dai / 2;
  const y = cy - rong / 2;
  const gac = rong * 0.85;
  return (
    <g transform={`rotate(-45 ${cx} ${cy})`}>
      <rect x={x} y={y} width={dai} height={rong} rx={rong / 2} />
      <path d={`M${cx - gac / 2} ${y}v${rong}M${cx + gac / 2} ${y}v${rong}`} />
      <g fill="currentColor" stroke="none">
        <circle cx={cx - lo} cy={cy - lo} r="0.85" />
        <circle cx={cx + lo} cy={cy - lo} r="0.85" />
        <circle cx={cx - lo} cy={cy + lo} r="0.85" />
        <circle cx={cx + lo} cy={cy + lo} r="0.85" />
      </g>
    </g>
  );
}

/** Tia sáng bốn cánh TÔ ĐẶC — ở 16 px một ngôi sao viền rỗng thành một vệt mờ. */
function tiaSang(cx: number, cy: number, r: number): React.ReactNode {
  const k = r * 0.18;
  return (
    <path
      fill="currentColor"
      stroke="none"
      d={`M${cx} ${cy - r}Q${cx + k} ${cy - k} ${cx + r} ${cy}Q${cx + k} ${cy + k} ${cx} ${cy + r}Q${cx - k} ${cy + k} ${cx - r} ${cy}Q${cx - k} ${cy - k} ${cx} ${cy - r}Z`}
    />
  );
}

const ICON_QUICK = (
  <HealIcon>
    {bangDan(14.5, 14.5, 17, 7.5, 1.2)}
    {/* Cung chấm = «vết» mà Spot Healing tự tìm — vạch dài ~0 + đầu tròn cho ra chấm tròn. */}
    <path d="M3 10.5A7.5 7.5 0 0 1 10.5 3" strokeDasharray="0.01 3.4" />
  </HealIcon>
);
const ICON_AI = (
  <HealIcon>
    {bangDan(14.5, 14.5, 17, 7.5, 1.2)}
    {tiaSang(6, 6, 4)}
    {tiaSang(11.5, 2.8, 1.6)}
  </HealIcon>
);
const ICON_CLONE = <HealIcon>{bangDan(12, 12, 21, 9, 1.4)}</HealIcon>;
const ICON_PATCH = (
  <HealIcon>
    <g transform="rotate(-12 12 12)">
      <rect x="4.5" y="4.5" width="15" height="15" rx="3.2" />
      <rect x="7.6" y="7.6" width="8.8" height="8.8" rx="1.2" strokeWidth="1.6" strokeDasharray="1.7 1.9" />
    </g>
  </HealIcon>
);
/* Xoá vật thể nền (V4, mode `nen`): vòng LASSO nét đứt có đuôi — thao tác của nó là khoanh — cộng
   tia sáng của «máy vẽ lại». KHÔNG mang thân băng dán vì nó không thuộc họ «vết trên da». */
const ICON_OBJECT = (
  <HealIcon>
    <path
      d="M8.2 16.6C4.9 15.7 2.8 13.6 2.8 11.2 2.8 7.5 7.4 4.6 13 4.6s10.2 2.9 10.2 6.6c0 3.7-4.6 6.6-10.2 6.6-.7 0-1.4 0-2-.1"
      strokeDasharray="2.6 2.2"
    />
    <path d="M8.2 16.6c-1.6.9-1.8 2.9-.3 4.4" />
    {tiaSang(18.5, 18.6, 3.4)}
  </HealIcon>
);

/* Dời vật thể (RT-03, mode `move`): VÒNG KHOANH KÍN nét đứt + MŨI TÊN CHÉO DÀY nằm trong nó —
   «vùng đã chọn, và nó đi hướng kia».
   VÌ SAO KHÔNG MƯỢN THÂN VÒNG-CÓ-ĐUÔI CỦA NÚT XOÁ-NỀN. Bản đầu làm đúng thế (cùng vòng lasso,
   đổi tia sáng thành một mũi tên nhỏ bên phải) và nó HỎNG ở đúng chỗ đã đo: rasterise THẬT ở
   16 px rồi phóng 8× nearest-neighbour (`evidence/T7/rt03/icon`), hai nút đứng cạnh nhau cho ra
   cùng một bóng — vòng mờ + một cục ở góc dưới-phải. Ở 96 px thì phân biệt được, nhưng người
   dùng không bao giờ thấy nó ở 96 px. Nên đổi cả BÓNG: vòng KÍN (không đuôi) + nét chéo dày cắt
   qua giữa — khác hẳn silhouette «vòng hở có đuôi + tia sáng» của nút bên cạnh, ở cả nền tối lẫn
   nút đang bật. Nét mũi tên 2,4 (dày hơn lưới 2 của bộ) vì ở 16 px nét 2 tan vào nền. */
const ICON_MOVE = (
  <HealIcon>
    <ellipse cx="12" cy="12" rx="9.2" ry="7.6" strokeDasharray="2.6 2.2" />
    <path d="M8.6 15.4 15.4 8.6" strokeWidth="2.4" />
    <path d="M11.2 8.6h4.6v4.6" strokeWidth="2.4" />
  </HealIcon>
);

/* Vá giữ vân da (HM-RT-12, mode `van`): CÙNG thân băng dán của «Quick» — cùng họ Spot Healing
   Brush, cùng thao tác — nhưng góc trên-trái là một MẢNH DA VUÔNG có hai lỗ chân lông thay cho cung
   chấm: «lấy một mảnh da thật quanh vết». Photoshop không có icon riêng cho kiểu Content-Aware (nó là
   một «Type» trên thanh tuỳ chọn), nên giữ đúng ký hiệu Spot Healing và đổi đúng cái dấu góc — ba nút
   họ này đọc ra ba dấu góc KHÁC BÓNG ở 16 px: cung chấm (Quick) · sao đặc (AI) · ô vuông rỗng có chấm
   (Vân). Soi thật ở 16 px, xem `scripts/retouch/check-heal-van.ts` (HV-ICON). */
const ICON_VAN = (
  <HealIcon>
    {bangDan(14.5, 14.5, 17, 7.5, 1.2)}
    <rect x="2" y="2" width="7.6" height="7.6" rx="1.6" />
    <g fill="currentColor" stroke="none">
      <circle cx="4.9" cy="4.9" r="1.05" />
      <circle cx="6.8" cy="6.8" r="1.05" />
    </g>
  </HealIcon>
);

/** Bảy nút, theo đúng thứ tự rẻ → đắt → chuyên dụng (hai nút vật thể đứng cuối — không phải da).
 *  «Vá giữ vân» đứng NGAY SAU «Quick»: cùng họ Spot Healing, cùng giá tức thì. */
const HEAL_BUTTONS: ReadonlyArray<{
  tool: Exclude<HealTool, 'off'>;
  label: string;
  icon: React.ReactNode;
  title: string;
}> = [
  {
    tool: 'quick',
    label: 'Quick erase',
    icon: ICON_QUICK,
    title: 'Spot Healing Brush. Brush over the flaw and the app patches it from the skin around it. Diffusion patch on a small crop — measured 0.2–4.5 ms.',
  },
  {
    tool: 'van',
    label: 'Texture heal',
    icon: ICON_VAN,
    title: 'Spot Healing Brush, content-aware. Brush over the flaw: the app finds nearby skin whose surroundings match, copies its real pores in, and blends the tone into the edge. Instant, no AI model.',
  },
  {
    tool: 'ai',
    label: 'AI erase',
    icon: ICON_AI,
    title: 'Spot Healing Brush, generative. LaMa rebuilds what should have been there. Measured 2.1 s per stroke, plus 2.7 s the first time in a session.',
  },
  {
    tool: 'clone',
    label: 'Healing brush',
    icon: ICON_CLONE,
    title: 'Alt+click a clean area to set the source, then brush. Texture comes from the source; brightness and colour are matched to where you brush.',
  },
  {
    tool: 'patch',
    label: 'Patch',
    icon: ICON_PATCH,
    title: 'Draw around the flaw, then drag that selection onto clean skin. The region is refilled and the seam is blended away.',
  },
  {
    tool: 'nen',
    label: 'Object eraser',
    icon: ICON_OBJECT,
    title: 'Draw a loop around a background object — a power line, a passer-by — and AI repaints the backdrop behind it. Big areas take longer; the timer below counts the real seconds, and ⌘Z undoes it.',
  },
  {
    tool: 'move',
    label: 'Move object',
    icon: ICON_MOVE,
    title: 'Draw a loop around an object, then drag it where it should go. AI repaints the backdrop it came from, and the object is composited in at the new place — one stroke, one ⌘Z. It moves the object as it is: no rescaling, no rotation, and it is not re-lit for the new spot.',
  },
];

/* ── STROKE LIST FRAME — THE LAYER MANAGER PATTERN ────────────────────────────────────────
   The stroke list must not grow without end inside the tab: at most FIVE rows, then it scrolls,
   using the Layer Manager's pattern rather than a new one.

   That pattern (`useLayerListHeight` in `components/panels/DesignLayers.tsx`): a FIXED-HEIGHT
   frame + a bottom-edge handle to drag it taller + double-click back to the default + remembered in
   localStorage. All four points are copied; only the storage key and default height differ.

   WHY IT LIVES HERE, AND WHY `ReshapePanel` IMPORTS IT: both users are STROKE LISTS (retouch strokes
   here, manual reshape strokes in Reshape), so they must stay identical — two copies would drift.
   The shared home would be `components/ui`; moving this group (and `useLayerListHeight`) there as
   one `useListHeight` is the eventual cleanup. */

/** ĐO TRÊN DOM: một dòng nét cao 28px, khe giữa hai dòng 4px → một bước là 32px, năm dòng 160px
 *  (156px chữ + 4px hở, đủ để dòng thứ năm không bị cắt ngang). */
const STROKE_ROW_H = 32;
const STROKE_LIST_MAX_ROWS = 5;
export const STROKE_LIST_H_DEFAULT = STROKE_ROW_H * STROKE_LIST_MAX_ROWS;
const STROKE_LIST_H_MIN = STROKE_ROW_H * 2;
const STROKE_LIST_H_MAX = 520;

export function useStrokeListHeight(key: string): [number, (h: number) => void] {
  const [h, setH] = React.useState(() => {
    const raw = Number.parseInt(localStorage.getItem(key) ?? '', 10);
    return Number.isFinite(raw)
      ? Math.min(STROKE_LIST_H_MAX, Math.max(STROKE_LIST_H_MIN, raw))
      : STROKE_LIST_H_DEFAULT;
  });
  const put = React.useCallback((next: number) => {
    const v = Math.min(STROKE_LIST_H_MAX, Math.max(STROKE_LIST_H_MIN, Math.round(next)));
    setH(v);
    try {
      localStorage.setItem(key, String(v));
    } catch {
      // Chế độ riêng tư chặn localStorage — mất trí nhớ chiều cao là chuyện nhỏ, đừng nổ.
    }
  }, [key]);
  return [h, put];
}

/** Tay nắm mép dưới — kéo để nới, nhấp đúp về mặc định. Từ 04/09 (mũi VỎ) là vỏ mỏng quanh
 *  `ResizeGrip` dùng chung (cùng hình với splitter Fast Cut và tay cầm lớp / bộ lọc), giữ nguyên
 *  chữ ký cũ vì `ReshapePanel` import sang. Danh sách ở TRÊN tay cầm: con trỏ đi xuống = cao thêm. */
export function StrokeListGrip({ h, setH, label, title }: {
  h: number; setH: (v: number) => void; label: string; title: string;
}) {
  return (
    <ResizeGrip
      orientation="horizontal"
      label={label}
      title={title}
      value={h}
      min={STROKE_LIST_H_MIN}
      max={STROKE_LIST_H_MAX}
      className="mt-0.5"
      onDrag={(delta, h0) => setH(h0 + delta)}
      onReset={() => setH(STROKE_LIST_H_DEFAULT)}
    />
  );
}

function HealControls({ ctx }: { ctx: PanelContext }) {
  const t = useT();
  const tool = useHealStore((s) => s.tool);
  const setTool = useHealStore((s) => s.setTool);
  const radius = useHealStore((s) => s.radius);
  const setRadius = useHealStore((s) => s.setRadius);
  const source = useHealStore((s) => s.source);
  const setSource = useHealStore((s) => s.setSource);
  /* Trạng thái "đang render" là của STORE ẢNH, không phải một cờ riêng do panel tự bật/tắt: một
     cờ tự bật sẽ có ngày quên tắt, và lúc đó cái nút đếm giây mãi mãi. `BackgroundPanel` cũng
     đọc thẳng store cho phần điều khiển cọ của nó — panel biết store là đường đã có. */
  const phase = useStore((x) => x.previewState.phase);

  const strokes = readStrokes<HealStrokeAny>(ctx.get('heal.strokes'));
  const setStrokes = (next: HealStrokeAny[]) =>
    ctx.set('heal.strokes', next as unknown as string, 'commit');

  /* Chỉ nét LaMa mới đáng bật đồng hồ (`ai`, `nen` và `move` — cùng một model, khác cỡ vùng;
     khớp ĐÚNG `healing.uses_ai` bên engine, `move` lấp lỗ nguồn bằng chính đường LaMa của `nen`).
     Lượt render vì một nét `quick` xong trong vài mili giây — hiện "Working… 0.0s" cho nó là
     nhấp nháy vô nghĩa. */
  const hasAi = strokes.some((s) => s.enabled
    && (s.mode === 'ai' || s.mode === 'nen' || s.mode === 'move'));
  const busy = phase === 'rendering' && hasAi;

  /* ĐỒNG HỒ. `startedAt` là ref chứ không phải state: đặt nó trong lúc render là ghi vào một
     giá trị mà chính lần render đó phải đọc, và state sẽ trễ đúng một khung. */
  const startedAt = React.useRef(0);
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    if (!busy) return;
    startedAt.current = performance.now();
    setTick(0);
  }, [busy]);
  /* NHỊP CHỈ ĐỂ VẼ ⇒ NGỦ KHI BỊ CHE (§A-13, 12/09). Lượt render bên engine không treo vào đồng
     hồ này; `startedAt` là mốc tuyệt đối nên lúc hiện lại con số nhảy đúng chứ không lùi. */
  useNhipKhiHien(() => setTick(performance.now() - startedAt.current), busy, { msHien: 100 });

  /* DỰ BÁO TỪ ENGINE. Hỏi lại sau MỖI lượt render xong: `model_loaded` đổi ngay sau nét AI đầu
     tiên của phiên, và từ lúc đó dự báo phải rụng đi 2.7 giây phí nạp. Hỏi lúc rảnh thôi —
     `phase` về `idle` là engine đã trả lời xong, không giành băng thông với chính lượt render. */
  const [cost, setCost] = React.useState<HealCost | null>(null);
  /* NÚT XOÁ VẬT THỂ NỀN GATE QUA CỜ `/health.features` — bắt buộc, không phải lịch sự: engine
     CŨ gặp `mode: 'object'` là âm thầm rơi về `quick` (Telea), tức người dùng rà "xoá người lạ"
     và nhận một vệt khuếch tán không lời nào báo. `engineFeatures()` trả `[]` cho MỌI thất bại
     (hợp đồng của nó: vắng cờ = coi như không làm được — cùng hàng rào với collage/canvas), nên
     engine chết ↦ nút mờ, engine cũ ↦ nút mờ; `null` chỉ là «chưa kịp hỏi» lúc mới mount. Hỏi
     lại mỗi lần engine rảnh, cùng nhịp với dự báo giá — engine có thể dậy muộn hơn app. */
  const [objectReady, setObjectReady] = React.useState<boolean | null>(null);
  /* CỜ RIÊNG cho «Dời vật thể» (RT-03): một bản cài có `healNen` mà chưa có `healMove` là chuyện
     bình thường (hai đường vào engine, hai bản), nên dùng chung một cờ là dựng lại đúng cái bẫy
     mà cờ này sinh ra để chặn — xem `HEAL_MOVE_FEATURE`. */
  const [moveReady, setMoveReady] = React.useState<boolean | null>(null);
  /* CỜ RIÊNG cho «Vá giữ vân» (HM-RT-12): engine khai `healVan` THEO THƯ VIỆN C — bản cài thiếu
     `libheal.dylib` thì nét `van` rơi về `quick` trong im lặng, nên nút mờ kèm lý do. */
  const [vanReady, setVanReady] = React.useState<boolean | null>(null);
  const vanKieu = useHealStore((s) => s.vanKieu);
  const setVanKieu = useHealStore((s) => s.setVanKieu);
  React.useEffect(() => {
    if (phase !== 'idle') return undefined;
    const ac = new AbortController();
    void fetchHealCost(ac.signal).then((c) => {
      if (!ac.signal.aborted) setCost(c);
    });
    void engineFeatures().then((f) => {
      if (ac.signal.aborted) return;
      setObjectReady(f.includes(HEAL_OBJECT_FEATURE));
      setMoveReady(f.includes(HEAL_MOVE_FEATURE));
      setVanReady(f.includes(HEAL_VAN_FEATURE));
    });
    return () => ac.abort();
  }, [phase]);

  /* Đang cầm công cụ nen/move mà engine (vừa đổi/vừa dậy lại) KHÔNG công bố cờ → buông ngay. Không
     buông thì người dùng tiếp tục khoanh, stroke ghi vào params, và engine cũ lặng lẽ vá Telea. */
  React.useEffect(() => {
    if (objectReady === false && tool === 'nen') setTool('off');
    if (moveReady === false && tool === 'move') setTool('off');
    if (vanReady === false && tool === 'van') setTool('off');
  }, [objectReady, moveReady, vanReady, tool, setTool]);

  const count = strokes.length;
  const isPatch = tool === 'patch';
  const isNen = tool === 'nen';
  const isMove = tool === 'move';
  /* Ba chế độ KHOANH VÙNG — không cái nào có cọ, nên con số là bề rộng HOÀ BIÊN ở cả ba. */
  const laKhoanh = isPatch || isNen || isMove;

  /* DỰ BÁO / ĐỒNG HỒ CỦA NÚT AI. Bốn nút giờ không mang chữ nữa, nhưng E1 ("biết trước có phải
     chờ") là một lời hứa của cả tính năng chứ không phải một dòng chữ trang trí — nên con số dời
     xuống MỘT dòng nhỏ, và chỉ hiện đúng lúc nó có nghĩa: khi đang cầm nút AI, hoặc khi một nét
     AI đang chạy. Không cầm AI thì dòng này biến mất hẳn, panel không dài thêm một pixel nào. */
  const aiEta = cost && cost.model_available ? `~${elapsedLabel(cost.next_ai_ms)}` : '';
  const aiNote = busy
    ? t('Working… {t}', { t: elapsedLabel(tick) })
    : tool === 'ai' && aiEta
      ? `${t('AI erase')} · ${aiEta}`
      : '';

  const [listH, setListH] = useStrokeListHeight('retouch.healStrokeListH');

  return (
    <section>
      {/* Cùng header với mọi nhóm của Retouch (04/09): tiêu đề tĩnh câu thường, số nét ở mép phải.
          Không Mắt/Cọ/Đặt lại — vá không phải nhóm tham số, và nút vắng mặt là nút không áp dụng. */}
      <SectionHeader
        title={t('Healing')}
        actions={count > 0 ? (
          <span className="text-caption tabular-nums text-ink-mute">{t('{count} strokes', { count })}</span>
        ) : undefined}
      />

      {/* MỘT KHUÔN CỌ CHO CẢ RETOUCH (04/09, `ui/BrushToolbar`): nút bật/tắt trọn dòng ở trên
          («Heal by hand» ↔ «Healing… drag on the photo» — bật là cầm Xoá nhanh, tắt là buông),
          hàng NĂM NÚT ICON ở dưới. Mỗi nút vẫn là một công tắc: bấm lần nữa là buông công cụ.
          Không nhãn chữ — xem khối ghi chú `HEAL_BUTTONS`. Nút `object` MỜ (không ẩn — luật
          «nút cọ mờ chứ không ẩn», I.10) khi engine chưa công bố cờ vùng-lớn: xem ghi chú
          `objectReady` ở trên. */}
      <BrushToolbar
        className="mt-2"
        disabled={ctx.disabled}
        action={{
          on: tool !== 'off',
          label: t('Heal by hand'),
          onLabel: t('Healing… drag on the photo'),
          title: t('Free-hand healing. Paint over a blemish and the engine fills it from the skin around it. Every drag is saved as its own stroke.'),
          onToggle: () => setTool(tool === 'off' ? 'quick' : 'off'),
        }}
        tools={HEAL_BUTTONS.map((b) => {
          const gated = (b.tool === 'nen' && objectReady !== true)
            || (b.tool === 'move' && moveReady !== true)
            || (b.tool === 'van' && vanReady !== true);
          return {
            value: b.tool,
            label: t(b.label),
            icon: b.icon,
            disabled: gated,
            title: `${t(b.title)}${b.tool === 'ai' && aiEta ? ` (${aiEta})` : ''}${
              gated
                ? ` (${t(b.tool === 'van'
                  ? 'Needs the engine build with texture healing — this engine has not announced it.'
                  : 'Needs the engine build with large-area healing — this engine has not announced it.')})`
                : ''
            }`,
          };
        })}
        value={tool === 'off' ? null : tool}
        onChange={(v) => setTool(v === tool ? 'off' : v)}
      />
      {aiNote ? (
        <p className="mt-1 text-caption tabular-nums text-ink-soft">{aiNote}</p>
      ) : null}

      {/* KIỂU CỦA CỌ GIỮ VÂN (HM-RT-12) — đúng «Type» trên thanh tuỳ chọn của Spot Healing Brush
          Photoshop: ba đoạn, chỉ hiện khi đang cầm cọ này (không cầm thì panel không dài thêm một
          pixel). Kiểu CHỐT vào nét lúc nhả chuột; đổi kiểu không sửa nét đã có. Lời giải thích
          từng kiểu nằm trong `title` của đoạn — màn hình chỉ mang tên (luật chữ gọn, Q7). */}
      {tool === 'van' && (
        <SegmentedControl<VanKieu>
          className="mt-2"
          size="sm"
          fullWidth
          aria-label={t('Texture heal type')}
          value={vanKieu}
          onChange={setVanKieu}
          options={[
            { value: '', label: t(VAN_KIEU_LABEL['']), disabled: ctx.disabled,
              title: t('Copies the patch of skin nearby whose surroundings match best.') },
            { value: 'gan', label: t(VAN_KIEU_LABEL.gan), disabled: ctx.disabled,
              title: t('Only looks right next to the flaw — for spots by the eyes, lips or hairline, where a patch from further away can bring in the wrong detail.') },
            { value: 'tao', label: t(VAN_KIEU_LABEL.tao), disabled: ctx.disabled,
              title: t('Copies nothing: fills smoothly from the edge and adds grain measured from the skin around it.') },
          ]}
        />
      )}

      {/* TRẠNG THÁI NGUỒN — chỉ có nghĩa với Healing Brush, nên chỉ hiện khi đang cầm nó. Không
          có dòng này thì "Alt+bấm" là một luật bất thành văn và người dùng rà mãi không ăn. */}
      {tool === 'clone' && (
        <div className="mt-2 flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-caption tabular-nums text-ink-soft">
            {source
              ? t('Source at {x}%, {y}%', {
                  x: (source.x * 100).toFixed(0),
                  y: (source.y * 100).toFixed(0),
                })
              : t('No source yet — Alt+click a clean area on the photo')}
          </span>
          {source && (
            <Button
              variant="ghost"
              size="sm"
              disabled={ctx.disabled}
              title={t('Forget this source and pick another')}
              onClick={() => setSource(null)}
            >
              {t('Clear')}
            </Button>
          )}
        </div>
      )}

      {tool === 'patch' && (
        <p className="mt-2 text-caption text-ink-soft">
          {t('Draw a closed shape around the flaw, then drag inside it onto clean skin. Esc clears the shape.')}
        </p>
      )}

      {/* XOÁ VẬT THỂ NỀN — nói ra ba điều người cầm công cụ này cần biết mà màn hình không tự
          nói: vòng khoanh là vùng vẽ lại (thấy ngay bằng vòng hổ phách), nhả chuột là nét chốt
          và engine bắt đầu vá (đồng hồ ở trên đếm giây thật), và đường lui là ⌘Z hoặc ✕ trên
          dòng nét — xoá dòng là lượt render kế vá lại KHÔNG có nét đó. */}
      {isNen && (
        <p className="mt-2 text-caption text-ink-soft">
          {t('Draw a loop around the object — the amber region is exactly what the AI will repaint. Release to start; the timer above counts. ⌘Z, or ✕ on the stroke row, takes it back out.')}
        </p>
      )}
      {/* NÓI THẲNG preview ≠ export ở vùng AI vẽ lại cỡ lớn — không phải câu phòng hờ, là số đo
          26/08: cùng nét nen trên ảnh thật 45 MP, vùng vá ở khổ xuất lệch tông với vành lân cận
          ~25/255 trong khi ở khổ preview 1600 chỉ ~5/255 (model sinh chạy hai khổ là hai nội
          dung); bất biến A2 «xem trước = ảnh xuất» cho phép đúng một đường thoát: nói ra ở UI
          thay vì hứa suông. Hợp đồng ghi ở v4-sync/done-ui mục 6. */}
      {(isNen || isMove) && (
        <p className="mt-1 text-caption text-ink-soft">
          {t('On large AI-repainted areas, the exported photo can differ in fine detail and tone from this preview — the AI redraws the region at full size.')}
        </p>
      )}

      {/* DỜI VẬT THỂ — nói ra đúng ba điều màn hình không tự nói, và GIỚI HẠN thì nói trước chứ
          không để người dùng tự phát hiện sau khi kéo: vật đi NGUYÊN CỠ, không phóng/xoay, và
          không được chiếu sáng lại theo chỗ mới (chỉ vành ngoài khớp sáng — xem `_move_paste`).
          Cùng câu preview↔xuất với `nen` ở trên vì nó chạy đúng đường LaMa ấy để lấp lỗ nguồn. */}
      {isMove && (
        <p className="mt-2 text-caption text-ink-soft">
          {t('Draw a loop around the object, then drag it to its new place. The backdrop it leaves behind is repainted by AI; the object itself moves as it is — same size, same angle, same lighting. ⌘Z, or ✕ on the stroke row, takes it back out.')}
        </p>
      )}

      {/* Cùng `Slider` với mọi thanh của app (04/09) — trước là một `<input type="range">` trần
          với nhãn/số tự vẽ. Cùng một con số, hai cái tên: với các công cụ cọ nó là CỠ CỌ, với
          Patch và Xoá vật thể nền nó là bề rộng HOÀ BIÊN (hai chế độ khoanh vùng, không có cọ
          nào). Gọi nó là "Brush size" trong lúc không có cọ nào là nói dối. Thang giữ nguyên
          (`HEAL_RADIUS_MIN..MAX`, bước 0.001) — `verify-retouch` đọc `max` của chính input này. */}
      <Slider
        className="mt-3"
        label={laKhoanh ? t('Feather') : t('Brush size')}
        aria-label={laKhoanh ? t('Feather') : t('Brush size')}
        value={radius}
        min={HEAL_RADIUS_MIN}
        max={HEAL_RADIUS_MAX}
        step={0.001}
        disabled={ctx.disabled}
        onChange={setRadius}
        format={(v: number) => (v * 100).toFixed(1)}
      />

      {/* DANH SÁCH NÉT. Đây là nửa còn lại của quyết định "lưu từng nét": lưu mà không cho trỏ
          tay vào thì y hệt lưu cả trường. Mỗi dòng có công tắc (tắt để SO SÁNH, không mất việc
          đã làm) và nút xoá hẳn. */}
      {count > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-label text-ink-soft uppercase">{t('Strokes')}</span>
            <Button
              variant="ghost"
              size="sm"
              disabled={ctx.disabled}
              title={t('Remove every healing stroke')}
              onClick={() => setStrokes([])}
            >
              {t('Clear')}
            </Button>
          </div>
          {/* KHUNG CAO CỐ ĐỊNH ~5 DÒNG + KÉO MÉP DƯỚI ĐỂ NỚI — xem `useStrokeListHeight`. */}
          <ul
            data-heal-stroke-list
            className="flex select-none flex-col gap-1 overflow-x-hidden overflow-y-auto pr-0.5"
            style={{ height: listH }}
          >
            {strokes.map((s, i) => (
              /* `key` theo CHỈ SỐ là đúng ở đây: nét không có id, và danh sách chỉ đổi ở đuôi
                 (thêm nét) hoặc bằng cách xoá một dòng — không có sắp xếp lại. */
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
                  {/* Patch đếm ĐỈNH của vùng khoanh, ba cái kia đếm CHẤM của nét — cùng công
                      thức `points.length / 2`, nhưng nói ra bằng hai chữ khác nhau vì chúng là
                      hai thứ khác nhau. */}
                  {`${i + 1}. ${t(HEAL_MODE_LABEL[s.mode] ?? s.mode)}${
                    s.mode === 'van' && s.kieu && VAN_KIEU_LABEL[s.kieu] ? ` · ${t(VAN_KIEU_LABEL[s.kieu])}` : ''
                  } · ${(s.radius * 100).toFixed(1)}% · ${Math.floor(s.points.length / 2)}`}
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
        </div>
      )}
      <Divider className="mt-4" />
    </section>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CỌ BẢO VỆ (MASK-01, 18/09) — «chỗ này ĐỪNG ĐỤNG VÀO»
   ══════════════════════════════════════════════════════════════════════════════════════════
   Một công cụ TAY như Healing, nên đứng ngay dưới nó và trên mọi thanh tự động. Nó KHÔNG phải
   một nhóm tham số: không có `GroupDef`, không Mắt/Đặt lại — nét nằm trong `params.local.strokes`
   với id nhóm giả 'protect' (`erase` = bỏ bảo vệ), đi theo ẢNH (luật §C-3: không vào preset tab,
   không bị «Đặt lại tab» xoá), một nét = một bước ⌘Z, «Clear» = một bước.

   PHẠM VI nói thẳng trong chấm «?» vì nó quyết định người dùng có tin công cụ hay không: các phép
   DỌN DA nghe theo (vá đốm · nếp nhăn · làm mịn/dodge&burn · tóc con · texture/clarity/hạt);
   tông da, makeup, phục hồi chi tiết và NÉT VÁ TAY thì không — vá tay là lệnh trực tiếp, và tông
   da mà thủng một lỗ quanh nốt ruồi là một lỗi màu, không phải một sự bảo vệ (`PROTECT_SCOPE`
   bên `engine/retouch/localmask.py`).

   THANH CỌ dùng lại `BrushBar` của `Group.tsx` với cặp chữ Protect/Unprotect (SHARED-C) — cùng
   cỡ cọ, cùng Alt đảo chiều, cùng `[` `]` với bảy cọ hiệu ứng. Cầm/nhả qua `ctx.onBrush` — đúng
   cửa của nút Cọ trên tiêu đề nhóm, nên khoá chéo với cọ vá/Liquify và «rời tab là nhả» có sẵn.

   NÚT «Auto guard» bật lớp `guard` của `/hair/masks` (cùng `TocLongMiOverlay`): phần TRONG viền
   mặt mà engine TỰ từ chối dọn (mắt, mày, môi, lỗ mũi, chân tóc). Audit đòi đúng điều này —
   khi một thanh «không ăn» ở đâu đó, người dùng phải nhìn ra được là do chốt chặn tự động chứ
   không phải do cọ của mình. Công cụ SOI: không vào params, không vào undo. */
const PROTECT_LABELS: BrushBarLabels = {
  add: 'Protect',
  addTitle: 'Paint the area skin cleanup must leave untouched',
  erase: 'Unprotect',
  eraseTitle: 'Paint protection away — same as holding Alt',
  clearTitle: 'Remove every protection stroke from this photo',
};

function useCoLopGuard(): boolean | null {
  const [co, setCo] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    let song = true;
    void engineFeatures()
      .then((f) => { if (song) setCo(f.includes('maskGuard')); })
      .catch(() => { if (song) setCo(false); });
    return () => { song = false; };
  }, []);
  return co;
}

function ProtectControls({ ctx }: { ctx: PanelContext }) {
  const t = useT();
  const holding = ctx.brushGroup === PROTECT_GROUP;
  const count = readStrokes<LocalMaskStroke>(ctx.get('local.strokes'))
    .filter((s) => s.group === PROTECT_GROUP).length;
  const guardOn = useTocLongMiStore((s) => s.lop.guard);
  const datLop = useTocLongMiStore((s) => s.datLop);
  const coGuard = useCoLopGuard();

  return (
    <section>
      <SectionHeader
        title={t('Protect')}
        info={t('Paint over anything skin cleanup must leave exactly as it is — a mole, a scar, a tattoo edge, a stray lock you want to keep. Blemish Removal, Wrinkles, Skin Retouching, Stray Hair Removal and Texture skip the protected area; Skin Tone, makeup, detail restoration and your own healing strokes still apply there. Strokes belong to this photo, not to presets.')}
        actions={count > 0 ? (
          <span className="text-caption tabular-nums text-ink-mute">{t('{count} strokes', { count })}</span>
        ) : undefined}
      />
      <BrushToolbar
        className="mt-2"
        disabled={ctx.disabled || !ctx.onBrush}
        action={{
          on: holding,
          label: t('Protect by hand'),
          onLabel: t('Protecting… drag on the photo'),
          title: t('Paint areas that skin cleanup must not change. Hold Alt to unprotect.'),
          onToggle: () => ctx.onBrush?.(PROTECT_GROUP),
        }}
        aside={(
          <Button
            variant={guardOn ? 'primary' : 'ghost'}
            size="sm"
            aria-pressed={guardOn}
            disabled={ctx.disabled || coGuard !== true}
            title={coGuard === false
              ? t('Needs a newer engine — update it in Config Hub.')
              : t('Show where the engine already holds skin cleanup back on its own: eyes, brows, lips, nostrils and the hairline.')}
            onClick={() => datLop('guard', !guardOn)}
          >
            {t('Auto guard')}
          </Button>
        )}
      />
      {holding ? <BrushBar groupId={PROTECT_GROUP} labels={PROTECT_LABELS} disabled={ctx.disabled} /> : null}
      <Divider className="mt-4" />
    </section>
  );
}

/**
 * CÔNG THỨC THEO THỨ TỰ CŨ ⇒ MỜI NÂNG CẤP, KHÔNG TỰ NÂNG (CORE-01b, 19/09).
 *
 * Ảnh mở từ một phiên/preset lưu trước bản này mang `pipeline_version` 1 — thứ tự của bản 1.9, và nó
 * GIỮ NGUYÊN pixel lần xuất trước (xem khối 1b `lib/types.ts`). Nâng lên bản hiện hành là việc của
 * NGƯỜI NGỒI MÁY: nó đổi pixel (ít, chủ yếu trong đĩa vá mụn) để đổi lấy ~1 s mỗi cú chốt màu và bản
 * xuất trùng bản xem. Một bước undo — ⌘Z trả lại thứ tự cũ.
 *
 * Đứng ở tab Chân dung vì cái khác nằm ở đây (vá mụn + mọi stage ăn mask). Chữ trên mặt NGẮN, lời
 * giảng trong `tooltip` — luật chữ gọn của Boss. Ảnh mới nhập không bao giờ thấy khối này.
 */
function NangCapThuTu({ ctx }: { ctx: PanelContext }) {
  const t = useT();
  const ban = pipelineVersionOf(ctx.get('pipeline_version'));
  if (ban >= PIPELINE_VERSION_CURRENT) return null;
  return (
    <Callout
      tone="neutral"
      size="sm"
      className="mb-4"
      data-nang-cap-thu-tu=""
      tooltip={t('Saved edits keep their original processing. Upgrade for faster colour edits, less background movement with Face Size, consistent Head Pose processing across preview and export, the largest faces kept in group photos, and RAW highlights that no longer clip. Repaired regions, reshaped faces, RAW highlights and very strong Multi-scale smoothing near the hairline may look different. One undo step.')}
      actions={
        <Button size="sm" variant="secondary" disabled={ctx.disabled}
          onClick={() => { useStore.getState().upgradePipeline(); }}>
          {t('Upgrade')}
        </Button>
      }
    >
      {/* Bản 1 = thứ tự của 1.9; bản 2 chưa từng ra bản cài; bản 3 là thứ tự của bản cài 2.1 — hai bản sau không gắn số
          bản app (một nhãn chung), lời giảng khác nhau nằm trong tooltip. */}
      {ban <= PIPELINE_VERSION_LEGACY ? t('Older processing order (1.9).') : t('Older processing order.')}
    </Callout>
  );
}

export interface PortraitPanelProps extends PanelProps {
  /**
   * Chọn nhóm chủ thể: store đặt lại CÁC NHÓM CHÂN DUNG (blemish/wrinkle/skin/tone) theo preset
   * của chủ thể, giữ nguyên heal/liquify/mask/crop/màu/LUT (UX-02, 22/08). Không truyền thì chỉ
   * ghi trường `subject` — không thanh nào đổi theo.
   */
  onSubjectChange?: (subject: string) => void;
  /**
   * Các nhóm chân dung đang mang chỉnh tay của người dùng → chip mới sẽ xoá chúng, nên panel HỎI
   * LẠI trước khi gọi `onSubjectChange`. Vỏ app tính bằng `hasSubjectGroupEdits(params)`.
   */
  subjectEditsPending?: boolean;
  /** Mở Trung tâm cấu hình — gắn vào nút tải model cho nhóm Phục hồi chi tiết & Ánh sáng 3D. */
  onOpenControlCenter?: () => void;
}

export function PortraitPanel({
  onSubjectChange,
  subjectEditsPending = false,
  onOpenControlCenter,
  className,
  ...ctx
}: PortraitPanelProps) {
  const t = useT();
  const subject = typeof ctx.get('subject') === 'string' ? (ctx.get('subject') as string) : 'female';
  /* Chip đang CHỜ XÁC NHẬN (UX-02): bấm chip khi các nhóm chân dung có chỉnh tay thì chưa ghi,
     mở hộp hỏi; Đổi = ghi, Huỷ = thôi. Không hỏi khi chưa có gì để mất. */
  const [pending, setPending] = React.useState<string | null>(null);
  const applySubject = (next: string) =>
    onSubjectChange ? onSubjectChange(next) : ctx.set('subject', next, 'commit');
  const onPick = (next: string) => {
    if (next === subject) return;
    if (subjectEditsPending) setPending(next);
    else applySubject(next);
  };

  /* NHÓM «Ánh sáng 3D» MỌC RA THEO TRỌNG SỐ — xem khối chú thích ở `NHOM_ANH_SANG`.
     `null` (chưa kịp hỏi) đi cùng nhánh «chưa có»: một dòng chỉ đường hiện trong nửa giây rồi
     đổi thành năm thanh là nhấp nháy, nhưng năm thanh hiện ra rồi biến mất là mất niềm tin. */
  const coModelChieuSau = useCoModelChieuSau();
  /* Nhóm «Phục hồi chi tiết» đứng ĐẦU danh sách, trước Skin Retouching — xem khối chú thích ở
     `NHOM_PHUC_HOI` về việc vì sao thứ tự ấy phải khớp thứ tự engine chạy. */
  const coModelPhucHoi = useCoModelPhucHoi();
  /* Cờ `skinCbdl` (HM-RT-21) — hỏi MỘT lần lúc panel mount, cùng lệ `sharpenRld` của tab Màu. Vắng cờ (engine cũ,
     hoặc `engineFeatures()` thất bại ⇒ `[]`) thì hàng «Cách làm mịn» GIẤU: engine cũ bỏ qua khoá lạ ⇒ nút câm. */
  const [coCbdl, setCoCbdl] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    void engineFeatures().then((features) => {
      if (live) setCoCbdl(features.includes(SKIN_CBDL_FEATURE));
    });
    return () => {
      live = false;
    };
  }, []);
  const daTang = ctx.get('skin.smooth_method') === 'cbdl';
  const nhomHien = React.useMemo(
    () => [
      coModelPhucHoi === true ? NHOM_PHUC_HOI : nhomThieuModelPhucHoi(t, onOpenControlCenter),
      ...(coCbdl ? nhomMinDaDaTang(GROUPS, daTang) : GROUPS),
      coModelChieuSau === true ? NHOM_ANH_SANG : nhomThieuModel(t, onOpenControlCenter),
    ],
    [coModelChieuSau, coModelPhucHoi, coCbdl, daTang, t, onOpenControlCenter],
  );

  /* CẦM CỌ SỬA MASK TÓC CON ⇒ BẬT LỚP MASK «stray» (HAIR-01, 18/09).
     Cọ này sửa một mask MÁY DỰNG, nên khác mọi cọ khác ở một điều: không nhìn thấy mask thì
     người dùng không biết mình đang thêm vào cái gì, hay đang tô lên chỗ detector đã tìm ra rồi.
     Nhả cọ thì TRẢ LẠI đúng trạng thái công tắc trước đó — mượn rồi trả, không âm thầm bật hộ
     một lớp chẩn đoán và để nó ở đó. (Người dùng tự bật lớp trước khi cầm cọ thì `truoc` là
     `true` và lượt trả không tắt của họ.) */
  const brushGroup = ctx.brushGroup;
  React.useEffect(() => {
    if (brushGroup !== CLEANUP_GROUP) return undefined;
    const truoc = useTocLongMiStore.getState().lop.stray;
    if (!truoc) useTocLongMiStore.getState().datLop('stray', true);
    return () => {
      if (!truoc) useTocLongMiStore.getState().datLop('stray', false);
    };
  }, [brushGroup]);

  return (
    <div className={className}>
      {/* DÍNH ĐẦU PANEL — chép NGUYÊN khối sticky của `ReshapePanel` (cùng `top-0 z-10 -mx-5 mb-4
          bg-surface px-5 pb-3`), không phải vì lười mà vì người dùng nhảy qua lại giữa hai
          section này liên tục: lệch một mức padding là dải chip nhảy chỗ mỗi lần đổi section.
          `-mx-5 px-5` kéo nền ra sát mép panel — vùng cuộn của `RetouchWorkspace.tsx` có `px-5`, thiếu hai
          class này thì thanh trượt cuộn qua sẽ lú ra hai bên dải chip.

          40 slider của section này dài hơn 3 màn hình. Chủ thể là thứ quyết định MỌI giá trị bên
          dưới, nên nó phải còn nhìn thấy khi đang ở giữa Skin Tone — nếu không, đổi chủ thể là
          cuộn ngược lên đầu, và người dùng sẽ không đổi.

          KHÔNG có nhãn "Subject" và KHÔNG có `Divider` nữa: cả hai đều là chiều cao vĩnh viễn
          trên một dải luôn hiện. Nhãn còn kéo dải chip lệch sang phải so với `ReshapePanel` —
          đúng cái nhảy chỗ vừa nói ở trên. Tên từng chip nằm ở `title` + `aria-label`. */}
      <div className="sticky top-0 z-10 -mx-5 mb-4 bg-surface px-5 pb-3">
        <PopoverAnchor
          popover={
            pending ? (
              <ConfirmPopover
                title={t('Switch the subject group? Your portrait sliders will be reset.')}
                detail={t('Blemish, wrinkle, skin and tone go back to the preset for this group. Healing strokes, liquify, brush masks, crop and colour are kept.')}
                confirmLabel={t('Switch')}
                cancelLabel={t('Cancel')}
                onConfirm={() => {
                  const next = pending;
                  setPending(null);
                  applySubject(next);
                }}
                onCancel={() => setPending(null)}
              />
            ) : null
          }
          onDismiss={() => setPending(null)}
        >
          <ChipTabs
            label="Subject group"
            appearance="solidIcon"
            options={SUBJECTS}
            value={subject}
            disabled={ctx.disabled}
            onChange={onPick}
          />
        </PopoverAnchor>
      </div>
      {/* HEALING ĐỨNG ĐẦU — lệnh Đại ca ("đặt đầu tiên trong tab Portrait Retouching"). Nó là
          việc làm TAY, và việc làm tay đi trước mọi thanh trượt tự động: xoá cái đáng xoá rồi
          mới đến chuyện làm mịn phần còn lại. Làm ngược thì thanh trượt vừa làm mịn xong cái
          vết mà lát nữa mình xoá đi. */}
      <NangCapThuTu ctx={ctx} />
      <HealControls ctx={ctx} />
      <ProtectControls ctx={ctx} />
      <GroupList groups={nhomHien} ctx={ctx} />
      <TocLongMi ctx={ctx} />
    </div>
  );
}
