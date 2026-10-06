/**
 * BACKGROUND ADJUSTMENTS — sửa phông đang có, hoặc thay hẳn nó.
 *
 * ==========================================================================================
 * HAI NHÓM VIỆC, HAI MẶT NẠ, HAI BẬC GIÁ CÁCH NHAU 65 LẦN
 * ==========================================================================================
 * Ba thanh làm sạch chỉ cần biết ĐẠI KHÁI đâu là nền — chúng khớp một mặt đa thức lên vùng
 * phông, và biên lệch vài pixel thì không ai thấy. Chúng chạy trên mask MediaPipe 256², ~138 ms.
 *
 * Đổi nền thì BIÊN LÀ TẤT CẢ. Mask 256² bệt hết sợi tóc, và ghép người lên nền mới bằng nó là ra
 * ngay "ảnh cắt dán". Nhóm đó chạy BiRefNet 1024² — **~9 giây cho ảnh đầu tiên**, rồi cache dùng
 * chung cho cả preview lẫn export.
 *
 * Đó là lý do `mode` mặc định là `keep`, và là lý do panel này nói thẳng cái giá đó ra: người
 * dùng bấm một nút rồi chờ chín giây mà không biết vì sao là một app hỏng, dù engine chạy đúng.
 *
 * ==========================================================================================
 * BACKGROUND BLUR ĐỨNG BÊN NÀO — VÀ NÓ ĐÃ ĐỔI BÊN
 * ==========================================================================================
 * Nó đứng cùng bên với ĐỔI NỀN, không cùng bên với ba thanh làm sạch. Xoá phông là việc mà một
 * sợi tóc lọt ra ngoài mặt nạ sẽ bị làm mờ mất, và một sợi tóc lọt vào trong sẽ kéo theo một
 * mảng phông nét quanh đầu — cả hai đều là dấu "ảnh cắt dán". Đo trên demo_train_7 @1600px:
 * trong dải sợi tóc, mask thô lệch mask tinh trung bình 0.177 và ảnh mờ ra khác nhau tới 0.587
 * trên thang 0..1. Nên `blur > 0` cũng mở cổng BiRefNet — xem `needsMatte` dưới đây và
 * `background.needs_matte()` bên engine. HAI ĐẦU CỦA MỘT QUYẾT ĐỊNH, phải nói cùng một câu.
 *
 * ==========================================================================================
 * HAI THANH MẶC ĐỊNH KHÁC 0 — CỐ Ý, VÀ ĐÂY LÀ CHỖ NÓI RA
 * ==========================================================================================
 * `Depth Falloff` mặc định 100 và `Background Grain` mặc định 15, trong khi mọi thanh khác của
 * tab này mặc định 0. Lý do: cả hai là ĐỘ ĐÚNG VẬT LÝ chứ không phải hiệu ứng. Một ống kính
 * thật KHÔNG mờ đều theo khoảng cách, và một tấm nền thật KHÔNG mịn như nhựa. Để chúng ở 0 là
 * dựng xong hai tính năng rồi tắt đi, và người dùng chỉ tìm ra chúng nếu tình cờ kéo thử.
 *
 * Hệ quả phải biết trước: chúng chỉ có tác dụng khi `Background Blur > 0`, nên tab vẫn KHÔNG
 * đụng vào ảnh cho tới khi người dùng kéo thanh mờ — không có "mặc định khác 0" nào tự chạy.
 *
 * ==========================================================================================
 * BỐN THANH ĐẦU LÀ SLIDER, KHÔNG PHẢI CÔNG TẮC
 * ==========================================================================================
 * Prototype vẽ chúng thành `.ds-switch`. `params.py` khai cả bốn là `float`. Một công tắc ghi
 * `True` vào một trường float là lỗi kiểu chỉ nổ ra ở Python, sau khi người dùng đã bấm xuất và
 * đã đợi 8 giây một tấm. Render `unipolar` — và "làm phẳng nếp phông" vốn dĩ là một LƯỢNG, không
 * phải một trạng thái bật/tắt: 20 và 90 là hai kết quả rất khác nhau.
 */
import React from 'react';

import { ColorPickerPopover, GradientEditor } from '../ColorPickerPopover';
import type { GradientValue } from '../ColorPickerPopover';
import { bgrToHex, hexToBgr } from '../../lib/bgr';
import { useGiuModel } from '../../lib/giuModel';
import { needsMatte } from '../../lib/types';
import { useStore } from '../../store/useStore';
import { BrushToolbar, Button, Callout, ProgressAsymptote, Slider } from '../ui';
import { GroupList, numberAt } from './Group';
import type { GetParam, GroupDef, PanelContext, PanelProps, RowDef, SetParam } from './Group';
import { useT } from '../../lib/i18n';

/** `keep` là mặc định vì nó là lựa chọn KHÔNG tốn 9 giây. Xem đầu file. */
function mode(get: GetParam): string {
  const v = get('background.mode');
  return v === 'color' || v === 'gradient' || v === 'image' || v === 'transparent' ? v : 'keep';
}

/* ================================================================================================
 * THANH TIẾN ĐỘ TÁCH CHỦ THỂ
 * ============================================================================================== */

/**
 * Hằng số thời gian cho dải tiến độ bên dưới — cỡ một lần chạy điển hình trên CPU 10 nhân.
 * Thời gian THẬT đo được trải từ 7,7 giây (ảnh 1200px) tới 27,4 giây (ảnh 44,8 MP), nên con số
 * này chỉ được dùng để uốn dải cho dễ nhìn — câu chữ hiện cho người dùng KHÔNG ghim nó ra.
 */
const MATTE_SECONDS = 9;

/* ================================================================================================
 * Ô CHỌN MÀU
 * ============================================================================================== */

/* Phép đảo BGR 0..1 ↔ hex sống ở `lib/bgr.ts` — CHUYỂN NHÀ khỏi file này khi tab Makeup thành
 * người dùng thứ hai (`makeup.lips.color` cùng convention `background.color`). Vẫn đúng luật cũ:
 * chỉ có MỘT bản của phép đảo trong cả app, giờ ở một chỗ trung lập. */

/** Sáu phông studio hay dùng nhất, để không phải mò trong bộ chọn màu cho một tấm nền xám. */
const SWATCHES = ['#ffffff', '#f2f2f2', '#d9d9d9', '#8c8c8c', '#3a3a3a', '#000000'];

/**
 * Cầu nối giữa `GradientEditor` (nói bằng HEX) và cây tham số (giữ BGR 0..1).
 *
 * Phép đảo BGR↔hex chỉ tồn tại ở `bgrToHex`/`hexToBgr` phía trên và không có bản thứ hai. Đây
 * là chỗ đã sai một lần ở `grading._wheel_direction` bên engine, và triệu chứng rất khó ngờ:
 * chọn lam ra nền đỏ, trong khi mọi phép đo biên độ vẫn đúng.
 *
 * Sáu trường ghi RIÊNG chứ không ghi một cục: `set` là cửa duy nhất vào store và mỗi lời gọi là
 * một mục undo. Ghi cả sáu ở phase `commit` cho một cú nhả chuột là sáu bước undo, và người
 * dùng phải bấm Ctrl+Z sáu lần để quay lại. Chỉ ghi trường THẬT SỰ đổi.
 */
function GradientField({ ctx }: { ctx: PanelContext }) {
  const { get, set, disabled } = ctx;
  const readColor = (path: string, fallback: string) => {
    const raw = get(path) as unknown;
    return Array.isArray(raw) ? bgrToHex(raw as number[]) : fallback;
  };
  const readPair = (path: string, fallback: [number, number]): [number, number] => {
    const raw = get(path) as unknown;
    return Array.isArray(raw) && raw.length >= 2
      ? [Number(raw[0]), Number(raw[1])]
      : fallback;
  };

  const value: GradientValue = {
    kind: get('background.gradient_kind') === 'radial' ? 'radial' : 'linear',
    from: readColor('background.gradient_from', '#ffffff'),
    to: readColor('background.gradient_to', '#737373'),
    angle: numberAt(get, 'background.gradient_angle', 90),
    center: readPair('background.gradient_center', [0.5, 0.42]),
    scale: numberAt(get, 'background.gradient_scale', 100),
  };

  const onChange = (next: GradientValue, phase: 'drag' | 'commit') => {
    if (next.kind !== value.kind) set('background.gradient_kind', next.kind, phase);
    if (next.from !== value.from) {
      set('background.gradient_from', hexToBgr(next.from) as unknown as string, phase);
    }
    if (next.to !== value.to) {
      set('background.gradient_to', hexToBgr(next.to) as unknown as string, phase);
    }
    if (next.angle !== value.angle) set('background.gradient_angle', next.angle, phase);
    if (next.scale !== value.scale) set('background.gradient_scale', next.scale, phase);
    if (next.center[0] !== value.center[0] || next.center[1] !== value.center[1]) {
      set('background.gradient_center', next.center as unknown as string, phase);
    }
  };

  return <GradientEditor value={value} disabled={disabled} onChange={onChange} />;
}


function ColorField({ get, set, disabled }: { get: GetParam; set: SetParam; disabled?: boolean }) {
  const t = useT();
  const raw = get('background.color') as unknown;
  const hex = bgrToHex(Array.isArray(raw) ? (raw as number[]) : undefined);
  /* `set` khai kiểu `ParamValue` (số / chuỗi / bool) vì mọi hàng khác đều là một trong ba thứ
     đó. Màu nền là mảng ba số — đường duy nhất trong cả cây tham số. Ép kiểu tại ĐÚNG một chỗ
     này thay vì nới `ParamValue` cho cả app: nới ra là mở cửa cho mọi hàng ghi mảng vào một
     trường float, đúng cái lỗi mà đầu file này đang cảnh báo. */
  const write = (next: string, phase: 'drag' | 'commit') =>
    set('background.color', hexToBgr(next) as unknown as string, phase);

  return (
    <div className="flex flex-col gap-2">
      <ColorPickerPopover value={hex} disabled={disabled} label={t('Backdrop Color')} onChange={write} />
      {/* Dải ô mẫu giữ lại BÊN CẠNH bộ chọn đầy đủ, không thay thế nó. Chín phần mười lần dùng
          thật là chọn một mức xám studio, và bắt người ta mở popover rồi mò trong ô SV cho một
          màu xám là bắt họ trả giá cho tính năng họ không cần lần này. */}
      <div className="flex items-center gap-1.5">
        {SWATCHES.map((sw) => (
          <button
            key={sw}
            type="button"
            disabled={disabled}
            onClick={() => write(sw, 'commit')}
            aria-label={t('Backdrop {sw}', { sw })}
            title={sw.toUpperCase()}
            className="size-6 shrink-0 rounded-chip border border-hairline transition-transform hover:scale-110 disabled:cursor-not-allowed"
            style={{ background: sw }}
          />
        ))}
      </div>
    </div>
  );
}


/* ================================================================================================
 * Nhóm
 * ============================================================================================== */

/* ================================================================================================
 * NĂM Ô CHỌN NỀN — VÌ SAO CHỮ NGẮN VÀ VÌ SAO TỪNG Ô CÓ TOOLTIP RIÊNG
 * ==============================================================================================
 * Lỗi Đại ca bắt 02/08: ở tiếng Việt, ô cuối («Chưa chọn») THÒ RA NGOÀI panel 34 px — đo bằng
 * `scrollWidth − clientWidth` của ô cuộn tab Chỉnh nền. Trước đây còn dải xám mách "cuộn ngang
 * được"; nay dải đó đã bỏ, nên ô cuối chỉ đơn giản là bị cắt mất.
 *
 * ĐO TRƯỚC KHI CHỮA. Thanh chia năm ô rộng đúng 320 px, trừ 4 px viền trong và 8 px khe, mỗi ô
 * còn 10 px đệm mỗi bên ⇒ NĂM NHÃN CỘNG LẠI ĐƯỢC PHÉP RỘNG 208 px. Đo bằng chính font của ô
 * (Inter 500/13):
 *
 *     tiếng Anh   Keep 31.7 · Color 33.5 · Gradient 53.3 · Image 38.2 · None 33.1  = 189.8  VỪA
 *     tiếng Việt  Giữ nguyên 71.1 · Màu 27.1 · Chuyển sắc 73.2 · Ảnh 24.9 · Chưa chọn 67.4 = 263.6
 *
 * Tức đây KHÔNG phải lỗi bố cục — nó là lỗi CHỮ VIỆT DÀI HƠN CHỮ ANH 39%. Nên chữa ở chữ:
 *
 *   · «Keep» → tiếng Việt rút còn «Giữ» (21.2). Khoá này chỉ dùng ở đúng đây, đổi không đụng ai.
 *   · «None» → ĐỔI HẲN CÂU TIẾNG ANH thành «Cutout». Hai lý do, và lý do thứ hai mới là chính:
 *       (1) "None" ở đây KHÔNG có nghĩa "chưa chọn gì" — nó là "không có phông, cắt rời chủ thể,
 *           xuất ra file trong suốt". Bản dịch cũ «Chưa chọn» nói sai hẳn việc mà nút này làm.
 *       (2) Khoá tra cứu của app LÀ CHÍNH CÂU TIẾNG ANH, mà 'None' còn đang được ba chỗ khác
 *           dùng đúng nghĩa "chưa chọn" (hàng chọn file, nút tắt lớp phủ, ô màu môi). Sửa bản
 *           dịch chung là làm hỏng ba chỗ đó. `i18n.ts` đã dặn sẵn đường ra cho đúng ca này:
 *           "hai chỗ khác nghĩa mà trùng chữ tiếng Anh thì… đổi câu tiếng Anh cho khác đi".
 *     «Cutout» rộng 41.8 — vẫn giữ hàng tiếng Anh ở 198.5, dưới trần 208.
 *
 * Sau khi đổi: tiếng Việt 189.5 · tiếng Anh 198.5 — cả hai đều lọt, còn dư ~10-18 px.
 *
 * NHÃN NGẮN THÌ NGHĨA PHẢI ĐI CHỖ KHÁC, nên mỗi ô nay mang `title` riêng. Một chữ «Giữ» trơ
 * trọi không nói được nó giữ cái gì; câu tooltip nói ra bằng thứ người dùng nhìn thấy.
 * ============================================================================================== */

const REPLACE_GROUP: GroupDef = {
  id: 'bg.replace',
  title: 'Remove & Replace',
  defaultOpen: true,
  rows: [
    {
      kind: 'choice',
      label: 'Background',
      path: 'background.mode',
      default: 'keep',
      info:
        'Anything but Keep runs the matting model — a few seconds up to half a minute on the first frame of each photo, then cached',
      options: [
        { value: 'keep', label: 'Keep', title: 'Leave the backdrop that was there when the photo was taken' },
        { value: 'color', label: 'Color', title: 'One flat colour behind the subject' },
        { value: 'gradient', label: 'Gradient', title: 'Two colours fading into each other behind the subject' },
        { value: 'image', label: 'Image', title: 'A photo of your own behind the subject' },
        {
          value: 'transparent',
          label: 'Cutout',
          title: 'No backdrop at all — the subject is cut out and everything behind it becomes transparent. Export as PNG to keep it that way',
        },
      ],
    },
  ],
};

const IMAGE_GROUP: GroupDef = {
  id: 'bg.replace.image',
  title: 'Background Image',
  defaultOpen: true,
  rows: [
    {
      kind: 'file',
      label: 'File',
      path: 'background.image_path',
      default: '',
      buttonLabel: 'Choose…',
      accept: { name: 'Photos', extensions: ['jpg', 'jpeg', 'png', 'tif', 'tiff', 'webp', 'bmp'] },
    },
    {
      kind: 'choice',
      label: 'Fit',
      path: 'background.fit',
      default: 'cover',
      options: [
        { value: 'cover', label: 'Cover' },
        { value: 'contain', label: 'Contain' },
        { value: 'stretch', label: 'Stretch' },
      ],
    },
    {
      kind: 'slider',
      label: 'Zoom',
      path: 'background.image_zoom',
      polarity: 'unipolar',
      default: 100,
      min: 50,
      max: 300,
      format: (v) => `${Math.round(v)}%`,
      title: 'Extra zoom on top of the fit. Above 100 there is overflow to pan around in.',
      disabledWhen: (get) => get('background.fit') === 'stretch',
    },
    {
      kind: 'slider',
      label: 'Position X',
      path: 'background.image_offset.0',
      polarity: 'bipolar',
      default: 0,
      info: 'Slides the backdrop sideways. In Cover mode this only moves within the overflow — zoom in first if nothing happens.',
      disabledWhen: (get) => get('background.fit') === 'stretch',
    },
    {
      kind: 'slider',
      label: 'Position Y',
      path: 'background.image_offset.1',
      polarity: 'bipolar',
      default: 0,
      info: 'Slides the backdrop up and down — put its horizon below the subject\u2019s shoulders without editing the file',
      disabledWhen: (get) => get('background.fit') === 'stretch',
    },
  ],
};

/** Chỉ hiện khi đã chọn Image mà chưa chọn file: engine vẫn giữ phông cũ, ba thanh Biên kéo mà
 *  ảnh đứng im — thiếu dòng này thì người dùng không hiểu vì sao, trong khi cả ba đang nối đúng. */
const IMAGE_GROUP_CHUA_CO_FILE: GroupDef = {
  ...IMAGE_GROUP,
  rows: [
    ...IMAGE_GROUP.rows,
    { kind: 'custom', id: 'chua-co-file', render: () => <ChuaCoFile /> },
  ],
};

function ChuaCoFile() {
  const t = useT();
  return (
    <p className="text-caption text-ink-soft">
      {t('Pick a file to replace the background. Until then the original backdrop is kept.')}
    </p>
  );
}

/**
 * Ba thanh phân biệt một bản ghép NHÌN ĐƯỢC với một bản ghép nhìn ra ngay.
 *
 * Chỉ có nghĩa khi đang đổi nền, nên nhóm này ẩn hẳn ở chế độ `keep` thay vì hiện mờ: một thanh
 * trượt kéo được mà không đổi gì thì tệ hơn một thanh trượt không có ở đó.
 */
const EDGE_GROUP: GroupDef = {
  id: 'bg.edge',
  title: 'Edge',
  defaultOpen: true,
  rows: [
    {
      kind: 'slider',
      label: 'Edge Shift',
      path: 'background.edge_shift',
      polarity: 'bipolar',
      default: 0,
      info:
        'Negative eats into the subject, taking the last sliver of the old backdrop with it. Positive grows outward.',
    },
    {
      kind: 'slider',
      label: 'Feather',
      path: 'background.edge_feather',
      polarity: 'unipolar',
      default: 0,
      info:
        'Softens the cut without moving it. Needed when the new backdrop is much sharper or blurrier than the old one.',
    },
    {
      kind: 'slider',
      label: 'Spill Suppression',
      path: 'background.spill',
      polarity: 'unipolar',
      default: 0,
      info:
        'Removes the old backdrop colour bleeding into hair, by solving the blend equation backwards rather than desaturating',
    },
    {
      kind: 'slider',
      label: 'Light Wrap',
      path: 'background.light_wrap',
      polarity: 'unipolar',
      default: 0,
      info:
        'Lets light from the NEW backdrop spill onto the edge of the subject, the way it does in a real room. A bright backdrop wraps strongly, a dark one barely at all — because a dark backdrop has no light to give.',
    },
  ],
};

/* Hai nhóm này đổi tên 04/09: «Solid Backdrop Refinement» → «Dọn phông» — ba thanh RẺ
   trên mask thô; «Background Refinement» → «Làm mờ nền» — nhóm ĐẮT mở cổng BiRefNet. Hai đoạn văn
   thường trực cuối tab (mask thô/tinh · vì sao chờ) nay là chấm «?» ở header từng nhóm. Id nhóm
   GIỮ NGUYÊN (`bg.backdrop` / `bg.refine`) — `openGroups`, bypass và preset cũ đều khớp theo id. */
const CLEAN_GROUPS: readonly GroupDef[] = [
  {
    id: 'bg.backdrop',
    title: 'Backdrop cleanup',
    defaultOpen: true,
    info:
      'Three cheap passes on the coarse background mask — flatten creases, even out the lighting, remove banding. While the background is being replaced or blurred they follow the precise subject matte instead, so the same value gives a cleaner edge.',
    rows: [
      {
        kind: 'slider',
        label: 'Clean Backdrop',
        path: 'background.clean_backdrop',
        polarity: 'unipolar',
        default: 0,
        title: 'Flattens the creases of a cloth backdrop',
      },
      { kind: 'slider', label: 'Unify Lighting', path: 'background.unify_lighting', polarity: 'unipolar', default: 0 },
      { kind: 'slider', label: 'Color Banding Removal', path: 'background.debanding', polarity: 'unipolar', default: 0 },
      {
        kind: 'slider',
        label: 'Backdrop Shadow Removal',
        path: 'background.shadow_backdrop',
        polarity: 'unipolar',
        default: 0,
        info:
          'Removes the shadow the subject casts on the backdrop. The engine measures how bright the backdrop would be with nobody standing in front of it, then multiplies the darkened area back up to that level — the exact inverse of what a shadow is, so the grain survives and the colour never shifts. A dark object or a printed pattern on the backdrop is left alone: to count as a shadow an area has to match the backdrop colour, have a soft penumbra edge, and touch the subject. A band right at the feet stays untouched on purpose — that is the safety margin that keeps the subject out of it. This is the shadow on the BACKDROP; the shadow on the face is under Portrait.',
      },
    ],
  },
  {
    id: 'bg.refine',
    title: 'Background blur',
    defaultOpen: true,
    info:
      'Cuts the subject out at hair level first, then blurs only what is behind — the way a wide aperture does. The cutout runs once per photo and is cached: that is the wait shown above, paid once.',
    rows: [
      {
        kind: 'slider',
        label: 'Background Blur',
        path: 'background.blur',
        polarity: 'unipolar',
        default: 0,
        ruler: true,
        info:
          'Opens the aperture behind the subject. The subject stays sharp — the engine cuts it out at hair level first, then blurs only what is behind. Runs AFTER a replacement, so it blurs the NEW backdrop too. The lower half of this slider is deliberately gentle: half the travel covers a third of the maximum radius, so the settings you actually use in a studio get most of the steps.',
      },
      {
        kind: 'slider',
        label: 'Depth Falloff',
        path: 'background.blur_depth',
        polarity: 'unipolar',
        default: 100,
        ruler: true,
        info:
          'How much the blur follows real distance. At 0 everything behind the subject blurs by the same amount — the look of a blur layer pasted on. At 100 the engine reads a depth map of the scene and gives a wall right behind the shoulder less blur than a tree ten metres back, the way a lens does. Costs one depth pass per photo (about a quarter of a second), then it is cached. Falls back to even blur if the depth model is missing.',
        disabledWhen: (get) => numberAt(get, 'background.blur', 0) <= 0,
      },
      {
        kind: 'slider',
        label: 'Background Grain',
        path: 'background.blur_grain',
        polarity: 'unipolar',
        default: 15,
        ruler: true,
        info:
          'Puts grain back into the part that was blurred. Blur wipes the backdrop perfectly clean while skin and clothing keep their grain, and that mismatch is the loudest composite giveaway there is — louder than an edge, because an edge can be blamed on the lighting. The default of 15 was measured, not picked: on five studio frames it lands the grain right on what those photos already had. Shot at high ISO? Push it up. 100 is about 6/255, just past the noisiest a studio frame gets.',
        disabledWhen: (get) => numberAt(get, 'background.blur', 0) <= 0,
      },
      {
        kind: 'slider',
        label: 'Bokeh Shape',
        path: 'background.blur_bokeh',
        polarity: 'unipolar',
        default: 0,
        ruler: true,
        info:
          'Left is a soft gaussian falloff, right is a round aperture disc. Only tells them apart on bright points — fairy lights, sun through leaves. A studio backdrop has none, so 0 is the cheap and honest default.',
        disabledWhen: (get) => numberAt(get, 'background.blur', 0) <= 0,
      },
      {
        kind: 'slider',
        label: 'Highlight Bloom',
        path: 'background.blur_highlights',
        polarity: 'unipolar',
        default: 0,
        ruler: true,
        info:
          'How much a small bright spot keeps its brightness as it spreads. Plain averaging dilutes it to grey; a real lens adds up light instead.',
        disabledWhen: (get) => numberAt(get, 'background.blur', 0) <= 0,
      },
    ],
  },
];

/** Số nét đã rà — ba số một nét (`background.spots` là mảng phẳng x·y·r). */
function spotCount(get: GetParam): number {
  const raw = get('background.spots') as unknown;
  return Array.isArray(raw) ? Math.floor(raw.length / 3) : 0;
}

/**
 * Thân nhóm «Cọ chi tiết». Nút bật/tắt sống ở STORE (`bgSpotPick`) vì lớp bắt nét vẽ nằm tận
 * `Viewer` — hai đầu của một công cụ, cách nhau nửa cái app. Header + chấm «?» + số nét là việc
 * của `Group` (04/09) — nhóm này khai trong `BackgroundPanel` như mọi nhóm khác của tab.
 */
function SpotBody({ ctx }: { ctx: PanelContext }) {
  const t = useT();
  const pick = useStore((x) => x.bgSpotPick);
  const setPick = useStore((x) => x.setBgSpotPick);
  const radius = useStore((x) => x.bgSpotRadius);
  const setRadius = useStore((x) => x.setBgSpotRadius);
  const count = spotCount(ctx.get);

  /* KHÔNG có nút "Undo điểm" nữa: mỗi nét rà commit một lần nên Cmd+Z của app lùi đúng một
     nét — đường lùi tự nhiên hơn một nút gỡ-từng-chấm. Chỉ giữ Clear (xoá hết, có chủ đích). */
  return (
    <div className="flex flex-col gap-2">
      {/* CÙNG KHUÔN CỌ với Healing / Design / Bóp mặt tay (04/09, `ui/BrushToolbar`): nút bật/tắt
          trọn dòng, chữ đổi khi đang tô. Cọ này chỉ có MỘT cây nên không có hàng công cụ; «Clear»
          đứng ở `aside` — nó là lệnh trên nét đã vẽ, không phải một công cụ. */}
      <BrushToolbar
        disabled={ctx.disabled}
        action={{
          on: pick,
          label: t('Brush leftovers'),
          onLabel: t('Brushing… drag on the photo'),
          onToggle: () => setPick(!pick),
        }}
        aside={
          <Button
            variant="ghost"
            size="md"
            disabled={ctx.disabled || count === 0}
            title={t('Remove every brush stroke')}
            onClick={() => ctx.set('background.spots', [] as unknown as string, 'commit')}
          >
            {t('Clear')}
          </Button>
        }
      />
      {/* Cùng `Slider` với mọi thanh của app (04/09) — trước là một `<input type="range">` trần.
          Đơn vị: phần trăm cạnh dài, cùng cách hiện với hai cây cọ kia của app. */}
      <Slider
        label={t('Brush size')}
        value={Math.round(radius * 1000) / 10}
        min={0.5}
        max={6}
        step={0.1}
        disabled={ctx.disabled}
        onChange={(v) => setRadius(v / 100)}
        format={(v: number) => `${v.toFixed(1)}%`} // % cạnh dài — số trần không có đơn vị (R-15)
      />
    </div>
  );
}


export function BackgroundPanel({ className, ...ctx }: PanelProps) {
  const t = useT();
  const current = mode(ctx.get);
  const replacing = current !== 'keep';
  const hasImage = String(ctx.get('background.image_path') ?? '') !== '';

  const photoId = useStore((x) => x.photoId);
  const photoPath = useStore((x) => (x.photoId ? (x.photos[x.photoId]?.path ?? null) : null));
  const photoParams = useStore((x) => (x.photoId ? (x.photos[x.photoId]?.params ?? null) : null));
  const matteState = useStore((x) => x.matteState);
  /* Kết quả CỦA CHÍNH ẢNH NÀY. Bản cũ đọc một ô dùng chung, nên tách hỏng ảnh A rồi mở ảnh B là
     tab in nguyên lý do hỏng của A lên B — trong khi B chưa hề được tách lần nào. */
  const matteResult = useStore((x) => (photoPath ? (x.matteResults[photoPath] ?? null) : null));
  const ensureMatte = useStore((x) => x.ensureMatte);

  /* Dựng mặt nạ NGAY KHI người dùng chọn chế độ đổi nền, chứ không đợi tới lượt render.
     Trước bản sửa này chi phí ~9 giây nằm bên trong `/preview`, nên giao diện chỉ thấy một lần
     render chậm bất thường: không thanh tiến độ, không dấu hiệu gì. Gọi trước ở đây cho phép
     hiện `<ProgressAsymptote>`, và sau đó `/preview` chạy ở tốc độ bình thường vì cache đã đầy.

     Cổng này là thứ quan trọng nhất trong file: nó ngăn MỌI tấm ảnh mở ra đều phải trả chín
     giây, kể cả khi người dùng chỉ định kéo thanh Clean Backdrop. Nó mở đúng HAI đường — đổi
     nền, và xoá phông — vì đó đúng là hai việc mà BIÊN TÓC LÀ TẤT CẢ. Ba thanh làm sạch còn lại
     khớp một mặt đa thức trên vùng phông và không cần biết từng sợi tóc ở đâu. */
  /* MỘT câu trả lời cho cả app: `lib/types.needsMatte()`, bản sao đúng từng dòng của
     `background.needs_matte()` bên engine. Bản cũ tự viết lại điều kiện ngay tại đây, tức bản
     sao THỨ BA — và bộ điều phối `/preview` giờ hỏi đúng câu hỏi này ở mỗi lượt render, nên hai
     bản chép tay trôi khỏi nhau là app và engine bất đồng về việc có phải trả chín giây hay không. */
  const wantsMatte = photoParams ? needsMatte(photoParams) : false;
  React.useEffect(() => {
    if (wantsMatte) void ensureMatte();
  }, [wantsMatte, photoId, ensureMatte]);
  /* HM-AI-13: tab còn mở ⇒ xin engine đừng nhả BiRefNet (`subject`) — xem `lib/giuModel.ts`. */
  useGiuModel('subject');

  /* MỘT `GroupList` CÓ ĐIỀU KIỆN (04/09). Mọi thứ từng đứng rời giữa các nhóm (ô màu,
     gradient, lời cutout, tiến độ/lỗi tách chủ thể) nay là HÀNG TỰ VẼ trong nhóm «Remove &
     Replace» — chúng là hệ quả của chính lựa chọn ở hàng đầu nhóm ấy. Thứ tự nhóm khi GIỮ NỀN
     (quyết định Đại ca 04/09): Dọn phông — nhóm rẻ — đứng ngay sau nhóm chọn nền, trước mọi thứ
     tốn 9 giây; khi ĐỔI NỀN thì Biên đứng trước Dọn phông vì lúc đó biên tóc là tất cả. */
  const replaceRows: RowDef[] = [...REPLACE_GROUP.rows];
  if (current === 'color') {
    replaceRows.push({
      kind: 'custom',
      id: 'mau',
      render: (c) => <ColorField get={c.get} set={c.set} disabled={c.disabled} />,
    });
  }
  if (current === 'gradient') {
    replaceRows.push({ kind: 'custom', id: 'gradient', render: (c) => <GradientField ctx={c} /> });
  }
  /* `transparent` chỉ có nghĩa lúc XUẤT, và chỉ với PNG. Nói thẳng ra ở đây, vì trên màn hình nó
     KHÔNG hiện được: một khung preview là JPEG ba kênh, không mang alpha. Người dùng chọn "Bỏ
     nền" rồi thấy nền cũ y nguyên sẽ kết luận nút hỏng — trong khi mặt nạ đã được dựng và đang
     chờ tới lúc xuất. Đây là hệ quả của lựa chọn vừa bấm, nên nó là Callout thường trực, không
     phải chấm «?». */
  if (current === 'transparent') {
    replaceRows.push({
      kind: 'custom',
      id: 'cutout',
      render: () => (
        <Callout tone="info" size="sm">
          {t(
            'The subject is cut out with a real alpha channel on export. Choose PNG as the export format — JPEG cannot carry transparency. The preview below still shows the original backdrop, because a preview frame has no alpha channel to show it in.',
          )}
        </Callout>
      ),
    });
  }
  if (matteState) {
    const since = matteState.since;
    replaceRows.push({
      kind: 'custom',
      id: 'matte',
      render: () => (
        <ProgressAsymptote
          since={since}
          tauSeconds={MATTE_SECONDS}
          label={t('Separating subject…')}
          note={t(
            'Runs once per photo, then it is instant. A few seconds to half a minute, depending on photo size.',
          )}
        />
      ),
    });
  }
  /* Lý do hỏng phải hiện ra. Thiếu model hoặc không tìm thấy chủ thể là hai chuyện khác nhau, và
     cả hai đều dẫn tới "kéo thanh mà ảnh đứng im" — thứ không thể đoán được từ giao diện nếu
     không nói. */
  if (!matteState && matteResult && !matteResult.ready) {
    const reason = matteResult.reason;
    replaceRows.push({
      kind: 'custom',
      id: 'matte-loi',
      render: () => (
        <Callout tone="warn" size="sm">
          {reason ?? t('Could not separate the subject in this photo.')}
        </Callout>
      ),
    });
  }

  const dabs = spotCount(ctx.get);
  /* Bài giảng về cọ dò (mũi TEXT, 29/08) — «quét lấn vào chủ thể vẫn an toàn» là thứ người dùng
     hỏi MỘT LẦN rồi yên tâm mãi — nên là chấm «?» ở header, và số nét đứng cạnh nó. */
  const spotsGroup: GroupDef = {
    id: 'bg.spots',
    title: 'Detail Brush',
    defaultOpen: true,
    info:
      'Second pass after the cutout: brush over edges and gaps where a sliver of old background survived. The engine re-checks the brushed area against the real backdrop and erases only what matches it — the subject is safe even if you brush across it. Undo removes a whole stroke.',
    actions: dabs > 0 ? (
      <span className="text-caption tabular-nums text-ink-mute">{t('{count} dabs', { count: dabs })}</span>
    ) : undefined,
    rows: [{ kind: 'custom', id: 'spots', render: (c) => <SpotBody ctx={c} /> }],
  };

  const groups: GroupDef[] = [{ ...REPLACE_GROUP, rows: replaceRows }];
  if (current === 'image') groups.push(hasImage ? IMAGE_GROUP : IMAGE_GROUP_CHUA_CO_FILE);
  if (replacing) groups.push(EDGE_GROUP);
  groups.push(...CLEAN_GROUPS, spotsGroup);

  return (
    <div className={className}>
      <GroupList groups={groups} ctx={ctx} />
    </div>
  );
}
