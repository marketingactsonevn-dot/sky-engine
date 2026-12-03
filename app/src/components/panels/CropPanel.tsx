/**
 * CROP & ROTATE — hình học. Section này từng là section DUY NHẤT không có lấy một trường nào
 * trong `params.py`; giờ `CropParams` đã tồn tại đủ tám trường, nên mọi control ở đây ghi thật.
 *
 * Bản trước đặt `disabled` mặc định cho cả panel và treo khung cảnh báo «chưa nối engine»: lúc đó ba hàng
 * này ghi vào những khoá mà `from_dict` sẽ lặng lẽ bỏ qua, và người dùng chỉnh xong, lưu preset,
 * mở lại thì mất trắng. Điều kiện đó không còn, nên callout đi theo — một cảnh báo sai còn tệ
 * hơn không cảnh báo, vì lần sau nó nói thật thì đã không ai đọc nữa.
 *
 * ==========================================================================================
 * VÌ SAO NỬA PANEL NÀY LÀ JSX CHỨ KHÔNG PHẢI `GroupDef`
 * ==========================================================================================
 * Từ vựng hàng ở `Group.tsx` có slider, switch, choice, pair, file — toàn những thứ ĐẶT một giá
 * trị. Xoay 90° và lật thì không: chúng là HÀNH ĐỘNG TƯƠNG ĐỐI trên giá trị đang có
 * (`quarter_turns = (quarter_turns + 1) % 4`, `flip_h = !flip_h`). Nhét chúng vào `choice` thì
 * phải ghi chuỗi `"90"` vào một trường `int`, và lỗi kiểu đó chỉ nổ ra ở Python — sau khi người
 * dùng đã bấm xuất và đã đợi 8 giây một tấm.
 *
 * Dải tỉ lệ cũng vậy, và giờ có thêm một lý do thứ hai: mỗi chip mang một HÌNH CHỮ NHẬT vẽ đúng
 * tỉ lệ của nó, cạnh con số. `ChipTabs` cho `icon` HOẶC `label`, không cho cả hai (xem
 * `Group.tsx`: `{option.icon ?? option.label}`), nên dải chip ở đây dựng thẳng trên primitive
 * `Chip` — cùng `role="tab"` + tabIndex lăn như `ChipTabs`, chỉ khác đúng chỗ đó.
 *
 * ==========================================================================================
 * BỐN NÚT HƯỚNG LÀ ICON, KHÔNG PHẢI BỐN NÚT CHỮ FULL-WIDTH
 * ==========================================================================================
 * Bản trước: lưới 2×2 nút `Button size="sm"` có chữ "Rotate L / Rotate R / Flip H / Flip V",
 * chiếm 2 hàng × 28px + gap trên một panel 360px. Bốn chữ đó không nói thêm gì mà bốn cái mũi
 * tên không nói: chúng là những glyph quy ước nhất trong cả ngành. Giờ là MỘT hàng bốn
 * `IconButton` 28px nằm ngay cạnh nhãn section — chữ vẫn còn nguyên trong `aria-label` và
 * `title`, tức là không mất gì cho trình đọc màn hình lẫn cho người rê chuột.
 *
 * Hai nút xoay là HÀNH ĐỘNG, hai nút lật là TRẠNG THÁI. Khác biệt đó phải nhìn thấy được, nên
 * hai nút lật đổi hẳn `variant` sang `primary` khi bật (nền đặc màu brand) và mang
 * `aria-pressed` — không phải chỉ đổi màu chữ, vì một sắc độ nhạt hơn 20% không đọc ra là "đang
 * bật" với người dùng không nhớ mình vừa bấm gì. Một `Divider` dọc tách hai cặp.
 *
 * ==========================================================================================
 * MỘT CÚ BẤM CHIP TỈ LỆ = MỘT BƯỚC UNDO
 * ==========================================================================================
 * Đo được trước khi sửa: HAI bước undo cho một cú bấm. Chip commit `crop.aspect` (bước 1), rồi
 * effect sửa tỉ lệ trong `<CropOverlay>` chạy ở lượt render KẾ TIẾP — quá muộn để `openStep()`
 * của store gộp — và commit `crop.rect` (bước 2). Undo một lần chỉ trả lại được nửa cú bấm.
 *
 * Cách sửa: panel tự dựng luôn hộp cắt mới (`maxRectForAspect`, cuối file) và ghi CẢ HAI trường
 * trong CÙNG một lượt xử lý sự kiện. `pushHistory` gộp mọi lời gọi trong cùng một microtask, nên
 * hai lời gọi `commit` liền nhau chỉ đẩy MỘT bước undo.
 *
 * ĐO LẠI SAU KHI SỬA, trên `demo_train_1.JPG`, đếm bằng `history.length` và bằng số `fetch` tới
 * `/preview`:
 *      bấm 4:5 · 1:1 · 16:9 · 9:16   →  mỗi cú: +1 bước undo, 2 lượt POST /preview
 *      bấm lại đúng chip đang chọn   →  +0 bước undo, 0 lượt POST /preview
 * HAI lượt `/preview` là giá của hai lời gọi `commit`, không phải một khiếm khuyết mới: đo đối
 * chứng bằng nút Lật ngang (đúng MỘT `commit`, không đụng `rect`) ra +1 bước undo và ĐÚNG 1 lượt
 * `/preview`. Bản trước ghi ở đây là "một lượt vẽ" vì nó cho `crop.aspect` đi pha `drag`; đường
 * đó đã bị gỡ (xem `chooseAspect`) và con số phải đi theo.
 *
 * `crop.aspect` KHÔNG ĐƯỢC ĐI PHA `drag`, dù nó đúng là tham số không đổi một pixel nào
 * (`geometry.py` cố ý không đọc nó — nó là ràng buộc của UI lúc kéo tay nắm). `drag` không có
 * nghĩa "đừng ghi undo"; nó có nghĩa "đang kéo, sẽ có `commit` theo sau cho CÙNG trường đó". Ở
 * đây trường thứ hai là `crop.rect`, một trường KHÁC, nên `crop.aspect` sẽ không bao giờ được
 * commit và giá trị treo ở trạng thái nháp.
 *
 * ==========================================================================================
 * HỘP CẮT KHÔNG SỐNG Ở PANEL NÀY
 * ==========================================================================================
 * `crop.rect` do `<CropOverlay>` trên khung xem đặt — kéo tám tay nắm trực tiếp trên ảnh. Panel
 * chạm tới `rect` ở đúng HAI chỗ, cả hai đều là chỗ mà để nguyên hộp cắt là nói dối: nút Reset,
 * và cú bấm chip tỉ lệ ở trên.
 */
import React from 'react';
import { Check, Crop, FlipHorizontal, FlipVertical, Loader2, RectangleHorizontal, RectangleVertical, RotateCcw, RotateCcwSquare, RotateCwSquare, Wand2 } from 'lucide-react';
import { Button, Chip, Divider, IconButton, SegmentedControl, Slider, Switch } from '../ui';
import { useStore } from '../../store/useStore';
import { cn } from '../ui/cn';
/* ── CẮT TỰ ĐỘNG (04/09) — engine đề xuất hộp cắt theo bố cục; luật nằm ở
   `engine/retouch/autocrop.py`, panel chỉ ghi kết quả vào ĐÚNG đường ghi đang có. */
import { ApiError, autoCrop } from '../../lib/api';
/* ── COLLAGE (03/08) — khu chọn bố cục nằm TRONG tab Cắt (lệnh Đại ca 31/07). Section chỉ
   hiện khi tài liệu đang mở là collage; hình học và phép đổi bố cục lấy nguyên từ
   `lib/collage.ts` + `lib/layoutCatalog.ts`, panel không tự tính một ô nào. */
import { ColorPickerPopover } from '../ColorPickerPopover';
import { isCollage } from '../../lib/types';
import { applyLayout, shapeThumbPath, tilesDropped } from '../../lib/collage';
import type { CellShape, CollageDoc, LayoutPreset } from '../../lib/collage';
import { COLLAGE_LAYOUTS } from '../../lib/layoutCatalog';
import { GroupList, numberAt } from './Group';
import type { GroupDef, PanelContext, PanelProps, ParamValue } from './Group';
import { AngleDial } from '../AngleDial';
import type { DialMode } from '../AngleDial';
import { parseAspect, ratioInRectSpace } from '../CropOverlay';
import type { CropRectArray } from '../CropOverlay';
import { pickEngineText, useLang, useT } from '../../lib/i18n';
import type { TFunction } from '../../lib/i18n';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẢNG HÀNG — phần đặt-một-giá-trị, đi qua `GroupList` như bốn panel kia
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const GROUPS: readonly GroupDef[] = [
  {
    id: 'crop.align',
    title: 'Person Auto Alignment',
    defaultOpen: true,
    rows: [
      {
        kind: 'switch',
        label: 'Subject Locate',
        path: 'crop.subject_locate',
        default: false,
        title:
          'Centres the crop box on the person. Needs a crop smaller than the frame — it MOVES the box, and a full-frame box has nowhere to move to.',
        /* TẮT KHI KHUNG CẮT BẰNG CẢ ẢNH, và đây không phải cẩn thận thừa — đó là toán học.
           `_recentre` bên `geometry.py` giữ nguyên bề rộng hộp rồi kẹp biên:
               x = min(max(cx − w/2, 0), 1 − w)
           với `w = 1` thì khoảng kẹp là `[0, 0]`, nên `x` luôn về 0 và hộp ra bằng đúng hộp vào.
           Đo trên ảnh thật: rect (0,0,1,1) đứng im tuyệt đối, còn rect (0,0,0.5,0.5) dịch tới
           (0.260, 0.156). Trước bản sửa này công tắc vẫn bật được và ảnh không đổi một pixel —
           người dùng chỉ có thể kết luận là tính năng hỏng. */
        disabledWhen: (get) => {
          const r = get('crop.rect') as unknown;
          if (!Array.isArray(r) || r.length < 4) return true;
          return Number(r[2]) >= 0.999 && Number(r[3]) >= 0.999;
        },
      },
      {
        kind: 'switch',
        label: 'Horizontal Eye Alignment',
        path: 'crop.eye_alignment',
        default: false,
        title: 'Level the two eyes using the roll angle already measured on this face',
      },
    ],
  },
];

/** Tám tỉ lệ, đúng chuỗi mà `CropParams.aspect` giữ. `''` = tự do — mặc định của dataclass. */
/**
 * Ba chế độ của thước, và mỗi chế độ trỏ vào MỘT trường khác nhau.
 *
 * Gộp chúng vào một thước thay vì ba thanh trượt là quyết định lấy từ ứng dụng Ảnh của Apple, và
 * nó đúng vì một lý do cụ thể: ba việc này LOẠI TRỪ nhau trong đầu người dùng. Không ai nắn
 * thẳng đường chân trời VÀ sửa phối cảnh dọc cùng một lúc — họ làm cái này, nhìn, rồi làm cái
 * kia. Ba thanh xếp dọc mời họ kéo cả ba; một thước với ba nút mời họ làm từng cái một.
 *
 * `straighten` ±45° chứ không ±100: `CropParams.angle` là ĐỘ THẬT, không phải một lượng quy ước.
 * Quá 45° đã là chuyện của nút xoay 90°, và nội suy một góc lớn chỉ làm mất nét thêm.
 * Hai núm phối cảnh thì bipolar ±100 như mọi núm khác — chúng không có đơn vị vật lý.
 */
const DIAL_MODES: Record<DialMode, {
  path: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  format: (v: number) => string;
}> = {
  straighten: {
    path: 'crop.angle',
    min: -45,
    max: 45,
    step: 0.1,
    unit: '°',
    format: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}°`,
  },
  vertical: {
    path: 'crop.perspective_v',
    min: -100,
    max: 100,
    step: 1,
    unit: '',
    format: (v) => `${v > 0 ? '+' : ''}${Math.round(v)}`,
  },
  horizontal: {
    path: 'crop.perspective_h',
    min: -100,
    max: 100,
    step: 1,
    unit: '',
    format: (v) => `${v > 0 ? '+' : ''}${Math.round(v)}`,
  },
};

const ASPECTS: ReadonlyArray<{ value: string; label: string; title: string }> = [
  { value: '', label: 'Free', title: 'No ratio lock — drag the crop box to any shape' },
  { value: '1:1', label: '1:1', title: 'Square' },
  { value: '4:5', label: '4:5', title: 'Portrait — the tall Instagram frame' },
  { value: '5:4', label: '5:4', title: 'Landscape' },
  { value: '3:2', label: '3:2', title: 'The native frame of a full-frame sensor' },
  { value: '2:3', label: '2:3', title: 'Portrait, native' },
  { value: '16:9', label: '16:9', title: 'Widescreen' },
  { value: '9:16', label: '9:16', title: 'Vertical video' },
];

/** Mọi trường của `crop` mà panel này ghi, kèm mặc định của `CropParams`. Reset đi đúng bảng
 *  này, nên không có bảng mặc định thứ hai ở đâu khác để lệch với nó. */
const CROP_DEFAULTS: ReadonlyArray<[string, ParamValue]> = [
  ['crop.angle', 0],
  // Hai núm phối cảnh PHẢI có ở đây. Chúng đổi khổ ảnh ra, nên bỏ sót chúng thì nút "Reset
  // crop" trả mọi thứ về mặc định mà khung vẫn nhỏ hơn ảnh gốc — và không có núm nào trên màn
  // hình giải thích được vì sao.
  ['crop.perspective_v', 0],
  ['crop.perspective_h', 0],
  ['crop.quarter_turns', 0],
  ['crop.flip_h', false],
  ['crop.flip_v', false],
  ['crop.aspect', ''],
  ['crop.eye_alignment', false],
  ['crop.subject_locate', false],
];

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỌC
   ══════════════════════════════════════════════════════════════════════════════════════════ */

function boolAt(ctx: PanelContext, path: string): boolean {
  return ctx.get(path) === true;
}

function turnsAt(ctx: PanelContext): number {
  const raw = ctx.get('crop.quarter_turns');
  return typeof raw === 'number' && Number.isFinite(raw) ? ((Math.round(raw) % 4) + 4) % 4 : 0;
}

/**
 * `crop.rect` là `list[float]`, còn `PanelContext.set` chỉ nhận `number | boolean | string` —
 * ba kiểu LÁ của `params.py`. `rect` là trường duy nhất trong cả cây tham số không phải lá, nên
 * nó không lọt qua chữ ký đó.
 *
 * Ép kiểu ở đúng MỘT chỗ này thay vì nới `ParamValue` ra thành `unknown`: nới ra là mất luôn
 * kiểm tra kiểu ở 108 trường còn lại, để đổi lấy một dòng. `writeParam()` không quan tâm kiểu
 * giá trị nên đường chạy vẫn đúng.
 */
function asParamValue(rect: CropRectArray): ParamValue {
  return rect as unknown as ParamValue;
}

const FULL_RECT: CropRectArray = [0, 0, 1, 1];

function rectAt(ctx: PanelContext): number[] | undefined {
  const raw = ctx.get('crop.rect') as unknown as number[] | undefined;
  return Array.isArray(raw) ? raw : undefined;
}

function rectIsFull(ctx: PanelContext): boolean {
  const raw = rectAt(ctx);
  if (!raw || raw.length < 4) return true;
  return raw[0] === 0 && raw[1] === 0 && raw[2] === 1 && raw[3] === 1;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HỘP CẮT CHO MỘT TỈ LỆ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Cùng phép làm tròn 1e-5 mà `snap()` của `CropOverlay` áp cho mọi `rect` — 1e-5 của cạnh
 *  5464px là 0.05px, dưới ngưỡng nhìn thấy, mà chặn được rác dấu phẩy động kiểu
 *  `w = 1.0000000000000002` (thứ làm `x + w > 1` ở phía engine). Viết lại tại chỗ chứ không
 *  export `snap` ra: mở rộng API của một file dùng chung để lấy một dòng làm tròn là cái giá
 *  sai. */
function snap5(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

/** Kẹp vào `[0, hi]`, và `hi < 0` (cạnh dài hơn cả khung — chỉ xảy ra với dữ liệu rác) thì về 0
 *  thay vì trả một khoảng lộn ngược. */
function clampTo(value: number, hi: number): number {
  return Math.min(Math.max(value, 0), Math.max(0, hi));
}

/**
 * HỘP LỚN NHẤT có tỉ lệ `aspect` mà còn nằm gọn trong CẢ KHUNG ẢNH — không phải trong hộp đang có.
 *
 * VÌ SAO KHÔNG DỰNG TỪ `fitToRatio()` NHƯ LƯỚI AN TOÀN CỦA LỚP PHỦ. `fitToRatio()` "chỉ CO chứ
 * không nở" và lấy HỘP ĐANG CÓ làm hộp bao. Đúng cho lưới an toàn của lớp phủ — ở đó một
 * `rect` lệch tỉ lệ chỉ cần sửa TẠI CHỖ, và nở ra là giật mất khung người dùng vừa kéo tay. Nhưng
 * sai cho một cú bấm chip: mỗi cú bấm co thêm một lần TỪ KẾT QUẢ CỦA CÚ TRƯỚC, nên dải chip thành
 * cái phễu một chiều và thứ tự bấm quyết định kích thước — nguyên văn lỗi được báo: "mỗi lần chọn
 * chuyển 1 aspect ratio, là khung crop lại càng thu nhỏ hơn".
 *
 * Đo trên `demo_train_1.JPG` (5464×8192) đã xoay một nấc, tức khung 8192×5464, bấm lần lượt
 * 4:5 → 1:1 → 16:9 từ full khổ:
 *      trước:  8192×5464 → 4371×5464 → 4371×4371 → 4371×2459   (100% → 24.0% diện tích khung)
 *      sau:    8192×5464 → 4371×5464 → 5464×5464 → 8192×4608   (100% → 84.4%)
 * Cột "sau" không cú bấm nào nhỏ hơn hộp lớn nhất của chính tỉ lệ đó, và kết quả KHÔNG CÒN PHỤ
 * THUỘC THỨ TỰ BẤM: bấm 16:9 luôn ra đúng một hộp, dù trước đó đã bấm gì.
 *
 * GIỮ TÂM HỘP CŨ, KHÔNG PHẢI LUÔN CANH GIỮA ẢNH. Hộp lớn nhất luôn chạm hai mép đối diện trên ít
 * nhất MỘT trục, nên trục đó không còn gì để chọn — tâm bị ép về 0.5. Trục CÒN LẠI có khe hở, và
 * ở đó tâm cũ là thông tin duy nhất còn nói được người dùng đang ngắm vào đâu: một hộp đã kéo
 * xuống nửa dưới người, bấm 1:1, thì tụt xuống đáy khe chứ không nhảy về giữa ảnh. Hộp đang là
 * full khổ — trường hợp thường gặp nhất, và đúng cái Đại ca mô tả — có tâm 0.5 sẵn, nên kết quả
 * trùng khít với "canh giữa".
 *
 * ĐÁNH ĐỔI ĐÃ BIẾT: một hộp người dùng tự kéo nhỏ ở tỉ lệ tự do, rồi bấm một chip, sẽ NỞ ra hết
 * cỡ thay vì co vào trong hộp đó. Đó là giá phải trả, và là giá đúng: co vào trong chính là cái
 * phễu ở trên, còn nở ra thì người dùng nhìn thấy ngay và kéo lại được bằng tám tay nắm.
 *
 * Trả `null` = KHÔNG CÓ GÌ PHẢI GHI: tỉ lệ tự do (`''`), chuỗi tỉ lệ rác, hoặc hộp đang có đã
 * đúng bằng hộp này rồi. Người gọi dựa vào đúng chữ `null` đó để không ghi một tham số bằng chính
 * giá trị cũ — mỗi lần ghi thừa là một bước undo rỗng cộng một lượt `/preview` vẽ lại đúng những
 * pixel đang hiện.
 */
function maxRectForAspect(
  raw: readonly number[] | undefined,
  aspect: string,
  frameAspect: number,
): CropRectArray | null {
  // `ratioN` là tỉ lệ đã quy về hệ toạ độ của `rect` (w là % bề ngang, h là % bề dọc — hai đơn vị
  // khác nhau). Dùng lại đúng hàm của lớp phủ để không có bảng quy đổi thứ hai lệch với nó.
  const ratioN = ratioInRectSpace(parseAspect(aspect), frameAspect);
  if (ratioN === null) return null;

  // Hộp lớn nhất: cạnh dài chạm 1, cạnh kia suy từ tỉ lệ. `ratioN ≥ 1` nghĩa là hộp rộng hơn cao
  // TRONG HỆ TOẠ ĐỘ CỦA `rect`, nên bề ngang là cạnh chạm mép trước.
  const w = ratioN >= 1 ? 1 : ratioN;
  const h = ratioN >= 1 ? 1 / ratioN : 1;

  // Tâm hộp đang có, nếu đọc được. Hộp hỏng (`w` hoặc `h` bằng 0 — preset viết tay, hoặc một cú
  // kéo bị cắt ngang) rơi về tâm ảnh: luật "suy giảm, không sập" áp cho cả dữ liệu vào.
  const prior =
    raw && raw.length >= 4 && raw.slice(0, 4).every((n) => typeof n === 'number' && Number.isFinite(n)) ? raw : null;
  const cx = prior && prior[2] > 0 ? prior[0] + prior[2] / 2 : 0.5;
  const cy = prior && prior[3] > 0 ? prior[1] + prior[3] / 2 : 0.5;

  const next: CropRectArray = [snap5(clampTo(cx - w / 2, 1 - w)), snap5(clampTo(cy - h / 2, 1 - h)), snap5(w), snap5(h)];

  // 1e-4 chứ không phải so bằng: `rect` đi qua `snap()` (1e-5) ở mọi đường ghi, và tâm cũ tính từ
  // những con số đã làm tròn đó nên có thể lệch một hai đơn vị cuối. 1e-4 của cạnh 8192px là
  // 0.8px — dưới một pixel, tức là "cùng một hộp" theo đúng nghĩa mà người dùng thấy.
  if (prior && next.every((v, i) => Math.abs(v - prior[i]) < 1e-4)) return null;
  return next;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CẮT TỰ ĐỘNG — lỗi nói tại chỗ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Đổi một lỗi bất kỳ thành câu nói ĐÚNG chuyện đang xảy ra — cùng khuôn với `extractErrorText`
 * của `MakeupPanel`, và cùng lý do: 404 ở đây KHÔNG phải "hỏng" mà là "engine đang chạy có từ
 * trước khi `POST /autocrop` được thêm". Người đọc nguyên văn «không có route POST /autocrop»
 * không có cách nào biết mình chỉ cần khởi động lại dịch vụ.
 */
function autoCropErrorText(cause: unknown, t: TFunction): string {
  if (cause instanceof ApiError && cause.status === 404) {
    return t('This engine build has no auto crop yet — restart the engine service and this button works.');
  }
  if (cause instanceof ApiError && cause.status === 0) {
    return t('Cannot reach the retouch engine. Is the service running?');
  }
  return cause instanceof Error ? cause.message : String(cause);
}

/** Hộp engine trả về có dùng được không. Bốn số hữu hạn, trong 0..1, và bề rộng/cao > 0. */
function rectHopLe(raw: unknown): raw is number[] {
  if (!Array.isArray(raw) || raw.length < 4) return false;
  const v = raw.slice(0, 4);
  if (!v.every((n) => typeof n === 'number' && Number.isFinite(n))) return false;
  return v[2] > 0 && v[3] > 0 && v[0] >= 0 && v[1] >= 0 && v[0] + v[2] <= 1.001 && v[1] + v[3] <= 1.001;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHỔ CANVAS COLLAGE CHO MỘT TỈ LỆ (03/08 — feedback: «chip tỉ lệ và hướng không ăn với collage»)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Với COLLAGE, tỉ lệ và hướng không phải chuyện của `crop.rect`: collage không đi qua
   `/preview`, không có khung cắt — thứ duy nhất mang tỉ lệ là chính KHỔ CANVAS (`CollageDoc.w/h`).
   Nên cùng một dải chip phải ghi vào hai nơi khác nhau tuỳ tài liệu đang mở: ảnh thường →
   `crop.aspect` + `crop.rect` (đường cũ, giữ nguyên); collage → `updateCollage` đổi `w/h`. */

/** Biên khổ canvas — cùng cặp số mà hộp thoại New Document kẹp cho khổ tự nhập: dưới 16px thì
 *  gutter theo %cạnh ngắn đã lớn hơn cả ô, trên 16384 là trần texture của đa số GPU/trình duyệt
 *  (canvas 2D vượt trần đó vẽ ra trắng tinh mà không báo lỗi). */
const COLLAGE_MIN_SIDE = 16;
const COLLAGE_MAX_SIDE = 16384;

function clampSide(v: number): number {
  return Math.min(COLLAGE_MAX_SIDE, Math.max(COLLAGE_MIN_SIDE, Math.round(v)));
}

/**
 * Khổ canvas mới khi bấm một chip tỉ lệ trên COLLAGE: giữ CẠNH DÀI đang có, suy cạnh kia từ
 * tỉ lệ. Giữ cạnh dài chứ không giữ diện tích hay giữ bề ngang, vì đó là phép duy nhất mà
 * (a) bấm chip nào canvas cũng không PHÌNH quá khổ đang có — người dùng đã chọn cỡ đó lúc tạo,
 * (b) không phụ thuộc thứ tự bấm: 16:9 rồi 4:5 ra đúng khổ như bấm 4:5 ngay từ đầu — cùng bài
 * học «cái phễu một chiều» đã trả giá ở `maxRectForAspect` phía trên.
 *
 * Hướng nằm SẴN trong chip (4:5 là dọc, 5:4 là ngang — `ratio = w/h`), nên chip ngang đặt bề
 * ngang làm cạnh dài, chip dọc đặt bề dọc; 1:1 ra vuông cạnh-dài × cạnh-dài. Làm tròn nguyên
 * px — khổ file xuất không có nửa pixel — và kẹp 16..16384.
 *
 * Trả `null` = chuỗi tỉ lệ không đọc được (Free `''`, hay rác). Free bị ẨN với collage ngay ở
 * chỗ render: một canvas LUÔN có khổ cụ thể, «không khoá gì cả» không là một trạng thái của nó.
 */
function collageDimsForAspect(doc: { w: number; h: number }, aspect: string): { w: number; h: number } | null {
  const ratio = parseAspect(aspect);
  if (ratio === null) return null;
  const long = clampSide(Math.max(doc.w, doc.h));
  return ratio >= 1
    ? { w: long, h: clampSide(long / ratio) }
    : { w: clampSide(long * ratio), h: long };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PANEL
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface CropPanelProps extends PanelProps {
  /**
   * `photo.meta.width / photo.meta.height` — tỉ lệ khung của ẢNH GỐC, TRƯỚC mọi phép xoay.
   *
   * Cần nó để dựng hộp cắt đúng tỉ lệ ngay lúc bấm chip: `rect` đo bằng phần trăm hai cạnh khác
   * nhau, nên một hộp 1:1 trên ảnh 3:2 là `w/h = 1/1.5` (xem `ratioInRectSpace`). Panel không có
   * hình học màn hình trong tay — đó là của `<CropOverlay>` — nên con số này phải đi vào từ vỏ
   * app; `photo.meta` là nguồn ĐÚNG vì nó là khổ ảnh gốc, không phải khổ proxy đã làm tròn.
   *
   * THIẾU NÓ THÌ PANEL VẪN CHẠY, chỉ là cú bấm chip chỉ ghi `crop.aspect` và để phần sửa hộp
   * cho lớp phủ (hai bước undo, hai lượt vẽ — đúng hành vi cũ). Đoán bừa một tỉ lệ khung thì tệ
   * hơn hẳn: sai số đó chỉ lộ ra ở FILE ĐÃ XUẤT.
   */
  imageAspect?: number | null;
}

export function CropPanel({ className, imageAspect = null, ...ctx }: CropPanelProps) {
  const t = useT();
  /* Lý do cắt tự động do ENGINE viết (hai bản, `reason_vi`/`reason_en`) — không đi qua từ điển
     của app, nên panel phải biết đang ở ngôn ngữ nào để chọn bản đúng. Cùng cách `EngineBlock`
     đọc mô tả engine từ sổ đăng ký. */
  const lang = useLang();
  const disabled = ctx.disabled ?? false;

  /* Hai trạng thái của tab — biên tập (khung chọn, ảnh chưa cắt) và đã APPLY (kết quả thật).
     Boolean sống ở STORE vì ba nơi khác cùng nghe nó: `App` (lượt render đổi pixel),
     `usePreviewScheduler` (cờ `skipCrop`), và `Viewer` (ẩn/hiện khung chọn). */
  const cropEditing = useStore((x) => x.cropEditing);
  const setCropEditing = useStore((x) => x.setCropEditing);

  /* ── COLLAGE — tài liệu đang mở có phải collage không, và doc của nó ─────────────────────
     Hai selector HẸP thay vì lấy cả `Photo`: `id` chỉ đổi khi đổi tài liệu, `collage` chỉ đổi
     khi chính collage bị ghi — panel không render lại theo mỗi lần params ảnh đơn nhúc nhích.
     Panel này vốn đã đọc store (`cropEditing` ngay trên) nên đây không phải một ngoại lệ mới. */
  const collagePhotoId = useStore((x) => {
    const p = x.photoId ? x.photos[x.photoId] : null;
    return p && isCollage(p) ? p.id : null;
  });
  const collageDoc = useStore((x) => {
    const p = x.photoId ? x.photos[x.photoId] : null;
    return p && isCollage(p) ? (p.collage ?? null) : null;
  });
  const updateCollage = useStore((x) => x.updateCollage);
  const collageMode = collageDoc !== null && collagePhotoId !== null;

  /* Đường dẫn ảnh ĐANG MỞ — thứ duy nhất `POST /autocrop` cần. Selector hẹp, và trả `''` cho
     canvas/collage: chúng không có file trên đĩa, và mọi endpoint ảnh của engine đều `imread`
     từ `path` (xem `Photo.kind` trong `lib/types.ts`). */
  const photoPath = useStore((x) => {
    const p = x.photoId ? x.photos[x.photoId] : null;
    return p && p.kind !== 'canvas' && !isCollage(p) ? p.path : '';
  });

  /* Chế độ thước là trạng thái CỤC BỘ, không lưu vào preset: nó nói người dùng đang nhìn núm
     nào, không nói ảnh trông thế nào. Lưu nó vào preset thì mở lại một tấm ảnh sẽ nhảy về một
     chế độ mà người xem không chọn. */
  const [dialMode, setDialMode] = React.useState<DialMode>('straighten');
  const dial = DIAL_MODES[dialMode];

  const turns = turnsAt(ctx);
  const flipH = boolAt(ctx, 'crop.flip_h');
  const flipV = boolAt(ctx, 'crop.flip_v');
  const aspect = typeof ctx.get('crop.aspect') === 'string' ? (ctx.get('crop.aspect') as string) : '';

  /* Tỉ lệ của khung mà `rect` sống trong đó — tức là khung SAU `quarter_turns`. Xoay một nấc
     đảo hai cạnh cho nhau, nên khoá 16:9 trên ảnh dọc phải dựng hộp khác hẳn khoá 16:9 trên
     chính ảnh đó đã xoay ngang. `CropParams` nói rõ: "rect ... của ảnh SAU khi đã xoay và lật".
     Lật thì không đổi tỉ lệ khung, `angle` cũng không (`geometry._rotate_free` co cả hai cạnh
     bằng cùng một hệ số `_inscribed_scale`). */
  const frameAspect =
    typeof imageAspect === 'number' && Number.isFinite(imageAspect) && imageAspect > 0
      ? turns % 2 === 1
        ? 1 / imageAspect
        : imageAspect
      : null;

  /* Xoay theo NẤC, cộng dồn vào giá trị đang có rồi lấy dư 4. Không dùng số âm: `from_dict` cho
     `quarter_turns` là `int` 0..3, và một `-1` lọt xuống engine là một phép xoay không xác
     định. `(t + 3) % 4` là "lùi một nấc" viết bằng số dương.

     CỐ Ý không sửa `crop.rect` theo: sau một nấc xoay, khung đảo tỉ lệ và hộp đang khoá 16:9
     thành 9:16, nên có lý do để dựng lại hộp — nhưng `quarter_turns` ĐỔI PIXEL, và pha `drag`
     (thứ duy nhất giữ được "một cú bấm = một lượt vẽ") thì chỉ an toàn cho tham số không đổi
     pixel, xem ghi chú đầu file. Lưới an toàn trong `<CropOverlay>` lo nốt phần tỉ lệ. */
  const turn = (delta: number) => {
    if (disabled) return;
    ctx.set('crop.quarter_turns', (turns + delta) % 4, 'commit');
  };

  /**
   * Chọn một tỉ lệ: khoá tỉ lệ VÀ dựng lại hộp cắt, trong cùng một lượt xử lý sự kiện. MỘT bước
   * undo — xem khối "MỘT CÚ BẤM CHIP" đầu file.
   *
   * `frameAspect === null` (chưa đo được khổ ảnh) thì chỉ ghi `crop.aspect` và để lưới an toàn
   * của `<CropOverlay>` lo phần hộp: hai bước undo, nhưng đúng. Đoán bừa một tỉ lệ khung ở đây
   * thì sai số chỉ lộ ra ở FILE ĐÃ XUẤT.
   */
  const chooseAspect = (next: string) => {
    // Bấm lại đúng chip đang chọn không phải một lần chỉnh. `setParam` không so sánh giá trị
    // trước khi ghi, nên không có cửa này thì một cú bấm vô nghĩa vẫn tốn một bước undo và một
    // lượt render 523–655 ms.
    if (disabled || next === aspect) return;

    const fitted = frameAspect === null ? null : maxRectForAspect(rectAt(ctx), next, frameAspect);
    if (fitted === null) {
      ctx.set('crop.aspect', next, 'commit');
      return;
    }
    // Cả hai đều `commit`, KHÔNG phải `drag` — lý do đầy đủ ở khối "MỘT CÚ BẤM CHIP" đầu file:
    // `drag` hứa một `commit` theo sau cho CÙNG trường đó, mà ở đây trường thứ hai là một trường
    // khác. Việc gộp undo là của `store.openStep`, không phải của phase.
    ctx.set('crop.aspect', next, 'commit');
    ctx.set('crop.rect', asParamValue(fitted), 'commit');
  };

  /* ── CẮT TỰ ĐỘNG ────────────────────────────────────────────────────────────────────────
     BA điều khối này KHÔNG làm, và mỗi cái là một quyết định:

     1. KHÔNG mở một đường ghi thứ hai vào `crop.rect`. Kết quả engine đi qua ĐÚNG `ctx.set` mà
        chip tỉ lệ và nút Reset dùng — một `commit`, một bước undo, một lượt `/preview`. Một nút
        AI tự ghi thẳng vào store là cách chắc chắn nhất để undo không trả lại được cú bấm.

     2. KHÔNG tự chọn tỉ lệ. Tỉ lệ là của Đại ca; engine chỉ nhận nó làm ràng buộc. Nút này đổi
        `crop.aspect` thì một cú bấm sẽ vứt luôn lựa chọn người dùng vừa làm ở dải chip ngay trên.

     3. KHÔNG nuốt lỗi. Engine cũ (404), engine chết (0), ảnh hỏng — mỗi ca một câu, hiện ngay
        dưới nút chứ không phải trong console.

     `note` là LÝ DO engine trả về, và nó phải chết theo hộp mà nó giải thích: đổi ảnh hoặc đổi
     tỉ lệ là hộp cũ không còn, để câu cũ nằm lại là chú thích sai cho một khung khác. */
  const [autoBusy, setAutoBusy] = React.useState(false);
  const [autoNote, setAutoNote] = React.useState('');
  const [autoErr, setAutoErr] = React.useState('');

  React.useEffect(() => {
    setAutoNote('');
    setAutoErr('');
  }, [photoPath, aspect]);

  const runAutoCrop = async () => {
    if (disabled || autoBusy || !photoPath) return;
    setAutoBusy(true);
    setAutoNote('');
    setAutoErr('');
    try {
      /* Cụm hình học đi KÈM. `crop.rect` sống trong khung SAU xoay/lật/phối cảnh, nên engine
         phải dựng lại đúng khung ấy trước khi đo — thiếu `quarter_turns` là nhận về một hộp nằm
         ngang cho một khung đã dựng đứng. `crop.rect` hiện tại CỐ Ý không gửi: đang xin một hộp
         mới, engine phải nhìn cả khung chứ không nhìn qua hộp cũ. */
      const out = await autoCrop(photoPath, aspect, {
        angle: numberAt(ctx.get, 'crop.angle', 0),
        quarter_turns: turns,
        flip_h: flipH,
        flip_v: flipV,
        perspective_v: numberAt(ctx.get, 'crop.perspective_v', 0),
        perspective_h: numberAt(ctx.get, 'crop.perspective_h', 0),
        eye_alignment: boolAt(ctx, 'crop.eye_alignment'),
      });
      if (!rectHopLe(out.rect)) throw new Error(t('The engine returned a crop box that cannot be read.'));
      ctx.set('crop.rect', asParamValue([out.rect[0], out.rect[1], out.rect[2], out.rect[3]]), 'commit');
      /* Về chế độ khung chọn để Đại ca THẤY hộp engine vừa đặt và kéo lại được ngay. Một cú bấm
         ra kết quả mà không nhìn thấy hộp thì không có gì để đồng ý hay không đồng ý. */
      if (!cropEditing) setCropEditing(true);
      setAutoNote(
        `${Math.round(out.confidence * 100)}% · ${pickEngineText(lang, out.reason_vi, out.reason_en)}`,
      );
    } catch (cause) {
      setAutoErr(autoCropErrorText(cause, t));
    } finally {
      setAutoBusy(false);
    }
  };

  /**
   * Chip tỉ lệ trên COLLAGE — ghi vào KHỔ CANVAS, không đụng `crop.*` (xem khối
   * `collageDimsForAspect`). Cửa no-op đứng TRƯỚC `updateCollage`, và đây không phải tối ưu
   * làm dáng: store bật `dirty: true` theo TỪNG lần gọi, kể cả khi `up()` trả nguyên doc — một
   * cú bấm lại chip đang khớp mà lọt qua là tài liệu nhảy vào lô «Đã sửa» vô cớ.
   */
  const applyCollageAspect = (next: string) => {
    if (disabled || !collageDoc || !collagePhotoId) return;
    const dims = collageDimsForAspect(collageDoc, next);
    if (dims === null || (dims.w === collageDoc.w && dims.h === collageDoc.h)) return;
    // Tính lại từ `d` chứ không đóng gói `dims`: giữa snapshot của panel và lượt set của store
    // có thể chen một lần ghi khác (undo, một panel thứ hai) — luật «up() nhận doc HIỆN TẠI».
    updateCollage(collagePhotoId, (d) => {
      const fresh = collageDimsForAspect(d, next);
      return fresh ? { ...d, w: fresh.w, h: fresh.h } : d;
    });
  };

  /** Hướng canvas collage: hoán w↔h. Đã đúng hướng — hay vuông, hoán là phép đồng nhất — thì
   *  đứng im trước cửa store, cùng lý do dirty như `applyCollageAspect`. */
  const orientCollage = (portrait: boolean) => {
    if (disabled || !collageDoc || !collagePhotoId) return;
    const needSwap = portrait ? collageDoc.w > collageDoc.h : collageDoc.h > collageDoc.w;
    if (!needSwap) return;
    updateCollage(collagePhotoId, (d) => ({ ...d, w: d.h, h: d.w }));
  };

  /**
   * Reset CHỈ ghi những trường đang lệch mặc định.
   *
   * Tám lời gọi `set` trong cùng một lượt xử lý sự kiện là MỘT bước undo — `pushHistory` gộp
   * chúng qua `openStep()` — nhưng KHÔNG phải một lượt vẽ: mỗi lời gọi ở pha `commit` bắn một
   * `requestPreview`, và bộ điều phối có ô chờ sâu đúng 1, nên cái giá thật là 2 lượt
   * `POST /preview` (một cái đang bay, một cái nằm ô chờ, những cái giữa bị ghi đè).
   *
   * Ghi có chọn lọc vì thế vẫn đáng: bấm Reset khi mọi thứ đã ở mặc định KHÔNG ghi gì cả —
   * không dirty ảnh, không đẩy undo, không một lượt render nào.
   */
  const resetAll = () => {
    if (disabled) return;
    for (const [path, value] of CROP_DEFAULTS) {
      if (ctx.get(path) !== value) ctx.set(path, value, 'commit');
    }
    if (!rectIsFull(ctx)) ctx.set('crop.rect', asParamValue(FULL_RECT), 'commit');
    ctx.onResetGroup?.('crop');
  };

  const dirty =
    CROP_DEFAULTS.some(([path, value]) => ctx.get(path) !== undefined && ctx.get(path) !== value) ||
    !rectIsFull(ctx);

  /* Dải chip tỉ lệ tính TRƯỚC render, vì tabIndex lăn cần biết «có chip nào đang khớp không»:
     ảnh thường luôn có (aspect `''` khớp Free), nhưng canvas collage có thể mang một tỉ lệ
     không nằm trong tám chip — khi đó chip đầu phải nhận tabIndex 0, nếu không cả dải rơi
     khỏi vòng Tab của bàn phím. `selected` với collage là «khổ mà chip này sẽ tạo ra ĐÚNG BẰNG
     khổ đang có» — cùng hàm với cú bấm, nên không có bảng so-tỉ-lệ thứ hai để lệch. */
  const aspectRows = ASPECTS
    /* Free ẨN với collage: canvas luôn có một khổ cụ thể, «không khoá tỉ lệ» không phải một
       trạng thái mà nó có thể ở. */
    .filter((option) => !collageMode || option.value !== '')
    .map((option) => {
      const dims = collageMode && collageDoc ? collageDimsForAspect(collageDoc, option.value) : null;
      const selected =
        collageMode && collageDoc
          ? dims !== null && dims.w === collageDoc.w && dims.h === collageDoc.h
          : option.value === aspect;
      return { option, dims, selected };
    });
  const anyAspectSelected = aspectRows.some((r) => r.selected);
  /* MỘT cửa cho cả click lẫn Enter/Space — hai đường vào không được rẽ hai ngả. */
  const pickAspect = collageMode ? applyCollageAspect : chooseAspect;

  return (
    <div className={className}>
      {/* ── COLLAGE — CHỈ khi tài liệu đang mở là collage. Đặt TRÊN CÙNG: với một collage,
              chọn bố cục/khe/viền là VIỆC CHÍNH của tab này. Các section crop-ảnh bên dưới
              rẽ hai ngả theo `collageMode`: tỉ lệ + hướng ÁP VÀO KHỔ CANVAS, phần còn lại ẨN
              (xem chú thích tại chỗ). ─────────────────────────────────────────────────────── */}
      {collageDoc && collagePhotoId ? (
        <>
          <CollageSection
            doc={collageDoc}
            write={(up) => updateCollage(collagePhotoId, up)}
          />
          <Divider className="my-4" />
        </>
      ) : null}

      {/* ── HƯỚNG. Ảnh thường: bốn hành động lên ẢNH (xoay 90°/lật) — xem ghi chú đầu file.
              Collage: xoay/lật ẢNH vô nghĩa (không có ảnh nền nào để xoay), hướng là chuyện
              của KHỔ CANVAS — hai nút Đứng/Ngang hoán `w↔h`. Chúng là TRẠNG THÁI như cặp nút
              lật: nút của hướng đang có sáng `primary` + `aria-pressed`, canvas vuông thì
              không nút nào sáng — nói dối «đang đứng» trên một hình vuông là dạy người dùng
              bỏ qua đèn báo. ─────────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-2">
        <SectionLabel>{t('Orientation')}</SectionLabel>
        {collageMode && collageDoc ? (
          <div className="flex items-center gap-1">
            <IconButton
              variant={collageDoc.h > collageDoc.w ? 'primary' : 'secondary'}
              size="sm"
              disabled={disabled}
              aria-pressed={collageDoc.h > collageDoc.w}
              aria-label={t('Portrait')}
              title={t('Turn the canvas upright — swap width and height')}
              onClick={() => orientCollage(true)}
            >
              <RectangleVertical />
            </IconButton>
            <IconButton
              variant={collageDoc.w > collageDoc.h ? 'primary' : 'secondary'}
              size="sm"
              disabled={disabled}
              aria-pressed={collageDoc.w > collageDoc.h}
              aria-label={t('Landscape')}
              title={t('Lay the canvas on its side — swap width and height')}
              onClick={() => orientCollage(false)}
            >
              <RectangleHorizontal />
            </IconButton>
          </div>
        ) : (
        <div className="flex items-center gap-1">
          <IconButton
            variant="secondary"
            size="sm"
            disabled={disabled}
            aria-label={t('Rotate left')}
            title={
              t('Quarter turn anticlockwise — no resampling, so no loss of detail') +
              (turns ? ` (${t('now {deg}°', { deg: turns * 90 })})` : '')
            }
            onClick={() => turn(3)}
          >
            <RotateCcwSquare />
          </IconButton>
          <IconButton
            variant="secondary"
            size="sm"
            disabled={disabled}
            aria-label={t('Rotate right')}
            title={
              t('Quarter turn clockwise — no resampling, so no loss of detail') +
              (turns ? ` (${t('now {deg}°', { deg: turns * 90 })})` : '')
            }
            onClick={() => turn(1)}
          >
            <RotateCwSquare />
          </IconButton>

          {/* Hai cặp nói hai chuyện khác nhau — hành động và trạng thái. Một hairline dọc 16px
              là cách `Divider` được thiết kế để nói điều đó trong một thanh công cụ. */}
          <Divider orientation="vertical" className="mx-1" />

          {/* Lật là trạng thái BẬT/TẮT: nút đổi hẳn `variant` chứ không chỉ đổi màu chữ. Một nút
              xanh đặc đọc ra là "đang bật" ngay cả khi người dùng không nhớ mình đã bấm gì, và
              `aria-pressed` nói đúng câu đó cho trình đọc màn hình. */}
          <IconButton
            variant={flipH ? 'primary' : 'secondary'}
            size="sm"
            disabled={disabled}
            aria-pressed={flipH}
            aria-label={t('Flip horizontally')}
            title={t('Mirror left to right')}
            onClick={() => !disabled && ctx.set('crop.flip_h', !flipH, 'commit')}
          >
            <FlipHorizontal />
          </IconButton>
          <IconButton
            variant={flipV ? 'primary' : 'secondary'}
            size="sm"
            disabled={disabled}
            aria-pressed={flipV}
            aria-label={t('Flip vertically')}
            title={t('Mirror top to bottom')}
            onClick={() => !disabled && ctx.set('crop.flip_v', !flipV, 'commit')}
          >
            <FlipVertical />
          </IconButton>
        </div>
        )}
      </div>

      <Divider className="my-4" />

      {/* ── TỈ LỆ KHUNG. Ảnh thường: chuỗi đi thẳng vào `crop.aspect`; `<CropOverlay>` đọc lại
              chính chuỗi đó để khoá tỉ lệ lúc kéo tay nắm. Một nguồn sự thật, không có bảng
              thứ hai. Collage: CÙNG dải chip nhưng ghi vào KHỔ CANVAS (`aspectRows` ở trên) —
              title nói thẳng khổ đích thay cho lời tả khung cắt, để cú rê chuột trả lời đúng
              câu «bấm vào thì canvas thành bao nhiêu». ──────────────────────────────────── */}
      <SectionLabel>{t('Aspect Ratio')}</SectionLabel>
      <div role="tablist" aria-label={t('Aspect ratio')} className="mt-2 flex flex-wrap gap-1.5">
        {aspectRows.map(({ option, dims, selected }, index) => {
          return (
            <Chip
              key={option.value || 'free'}
              role="tab"
              aria-selected={selected}
              /* Cả dải chỉ chiếm MỘT chặng Tab, không phải tám — cùng quy ước tabIndex lăn mà
                 `ChipTabs` dùng cho các dải chip khác trong app. Không chip nào khớp (canvas
                 collage mang tỉ lệ lạ) thì chip đầu giữ chỗ, kẻo dải rơi khỏi vòng Tab. */
              tabIndex={selected || (!anyAspectSelected && index === 0) ? 0 : -1}
              title={
                collageMode && dims
                  ? t('Resizes the canvas to {w}×{h}px', { w: dims.w, h: dims.h })
                  : t(option.title)
              }
              tone={selected ? 'blue' : 'neutral'}
              icon={<AspectGlyph ratio={parseAspect(option.value)} />}
              onClick={() => pickAspect(option.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  pickAspect(option.value);
                }
              }}
              className={cn(
                'cursor-pointer select-none tracking-caps uppercase',
                disabled && 'pointer-events-none opacity-50',
              )}
            >
              {t(option.label)}
            </Chip>
          );
        })}
      </div>

      {/* ── PHẦN CÒN LẠI CHỈ CHO ẢNH THƯỜNG — với collage thì ẨN HẲN, không disabled: mọi thứ
              dưới đây (Apply crop, nắn thẳng theo góc, phối cảnh, Person Auto Alignment, Reset
              crop) đều thao tác lên `params.crop` của MỘT TẤM ẢNH và lên khung chọn của
              `<CropOverlay>` — collage không có cả hai (nó vẽ bằng `CollageCanvas`, không đi
              `/preview`). Một control disabled hứa «rồi sẽ bật được»; ở đây không có điều kiện
              nào bật nổi chúng, nên để lửng lơ là một lời hứa suông chiếm chỗ trên panel. ── */}
      {collageMode ? null : (
      <>
      {/* ── CẮT TỰ ĐỘNG. Đứng NGAY DƯỚI dải tỉ lệ vì nó ăn chính cái tỉ lệ vừa chọn — đọc từ
              trên xuống là "chọn tỉ lệ → để engine đặt hộp → Apply". `secondary` chứ không
              `primary`: hành động chính của tab này vẫn là Apply crop, và luật màu của app
              (xem `BrushToolbar`) dành màu nhấn cho TRẠNG THÁI ĐANG BẬT / một hành động chính
              mỗi màn — gate UX-03 đếm đúng chuyện đó.

              Không có `BrushToolbar` ở đây, và điều đó là đúng: khuôn ấy là cho một HÀNG CÔNG
              CỤ cầm-nhả (Healing, Reshape, Design, Nền). Tab Cắt không có cọ nào; đây là một
              hành động chạy một lần rồi xong, tức đúng một `Button` như «Apply crop» ngay dưới. */}
      <Button
        variant="secondary"
        size="sm"
        className="mt-3 w-full"
        disabled={disabled || autoBusy || !photoPath}
        icon={autoBusy ? <Loader2 className="animate-spin" /> : <Wand2 />}
        aria-busy={autoBusy}
        title={t('Engine places the box: eyes on the upper third, crown and chin kept, bottom edge off a joint')}
        onClick={runAutoCrop}
      >
        {autoBusy ? t('Reading the frame…') : t('Auto crop')}
      </Button>
      {/* Lý do + độ tin cậy: một dòng, và CHỈ sau khi bấm. Đây là thứ phân biệt một nút AI dùng
              được với một nút phải tin — engine đã viết sẵn câu ấy, panel không tóm tắt lại. */}
      {autoErr ? (
        <p role="alert" className="mt-1.5 text-caption text-danger">{autoErr}</p>
      ) : autoNote ? (
        <p className="mt-1.5 text-caption text-ink-soft">{autoNote}</p>
      ) : null}

      {/* APPLY — chốt phép cắt và xem NGAY kết quả trong tab. Không có nút này thì người dùng
          phải rời tab mới biết mình vừa cắt ra cái gì ("đang chưa có nút apply xác nhận crop").
          Bấm xong nút đổi thành EDIT CROP: quay lại khung chọn bất cứ lúc nào, không mất gì —
          `crop.rect` vẫn nguyên trong params, đây chỉ là công tắc ĐANG-NHÌN-GÌ. */}
      <Button
        variant={cropEditing ? 'primary' : 'secondary'}
        size="sm"
        className="mt-3 w-full"
        disabled={disabled}
        icon={cropEditing ? <Check /> : <Crop />}
        title={
          cropEditing
            ? t('Confirm the crop and preview the result right here')
            : t('Bring the crop box back to adjust it')
        }
        onClick={() => setCropEditing(!cropEditing)}
      >
        {cropEditing ? t('Apply crop') : t('Edit crop')}
      </Button>

      <Divider className="my-4" />

      {/* THƯỚC GÓC — kim đứng yên, thang chạy dưới nó. Đây là cảm giác của ứng dụng Ảnh trên
          iPhone, và nó khác hẳn một thanh trượt: thanh trượt cho biết bạn đang ở đâu trong một
          khoảng, còn thước cho biết bạn vừa đi được BAO NHIÊU. Nắn thẳng là thao tác vi chỉnh
          theo cảm giác, không phải chọn một điểm trong một dải. */}
      <AngleDial
        mode={dialMode}
        onModeChange={setDialMode}
        value={numberAt(ctx.get, dial.path, 0)}
        min={dial.min}
        max={dial.max}
        step={dial.step}
        unit={dial.unit}
        disabled={disabled}
        onChange={(v, phase) => ctx.set(dial.path, v, phase)}
      />

      <Divider className="my-4" />

      <GroupList groups={GROUPS} ctx={ctx} />

      <Divider className="my-4" />

      {/* Reset của CẢ section, khác với nút reset từng nhóm trên tiêu đề: chỉ nút này với tới
          `crop.rect`, thứ không thuộc nhóm nào trong bảng hàng vì nó do lớp phủ đặt. */}
      <Button
        variant="secondary"
        size="sm"
        className="w-full"
        disabled={disabled || !dirty}
        icon={<RotateCcw />}
        onClick={resetAll}
        title={t('Full frame, no rotation, no flip, free ratio')}
      >
        {t('Reset crop & rotate')}
      </Button>
      </>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HÌNH TỈ LỆ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Khổ glyph, khớp `[&>svg]:size-3.5` mà `Chip` áp cho icon của nó. Đổi số này mà không đổi
 *  `Chip` là glyph bị co lại và nét vẽ dày lên theo. */
const GLYPH_BOX = 14;
/** Hộp bao mà mọi hình chữ nhật phải nằm gọn trong. 12 chứ không phải 14: chừa 1px mỗi bên cho
 *  nét vẽ, nếu không nét của hình vuông 1:1 bị viewBox xén mất một nửa. */
const GLYPH_INNER = 12;

/**
 * MỘT hình chữ nhật vẽ đúng tỉ lệ của nó, nội tiếp trong CÙNG một hộp bao 12×12.
 *
 * Cả tám glyph dùng chung đúng phép dựng này — cùng viewBox, cùng nét, cùng hộp bao — nên dải
 * chip đọc ra là MỘT BỘ chứ không phải tám hình vẽ rời. Và vì cạnh dài luôn chạm hộp bao còn
 * cạnh ngắn suy ra từ tỉ lệ, ảnh dọc và ảnh ngang khác nhau ngay từ hình dáng: 16:9 ra 12×6.8,
 * 9:16 ra 6.8×12. Đó là toàn bộ lý do vẽ chúng thay vì chỉ in con số.
 *
 * `ratio === null` (Free) vẫn là hình vuông 12×12 nhưng nét ĐỨT: cùng phép dựng, khác đúng một
 * thuộc tính, và cái khác đó mang nghĩa "không khoá gì cả".
 *
 * `currentColor` chứ không phải token màu: chip đổi `tone` khi được chọn (`neutral` → `blue`,
 * tức `ink-soft` → `brand-ink`), và nét vẽ phải đi theo chữ. Một mã màu cứng ở đây sẽ đứng yên
 * ở cả hai theme lẫn cả hai trạng thái.
 */
function AspectGlyph({ ratio }: { ratio: number | null }) {
  const w = ratio !== null && ratio < 1 ? GLYPH_INNER * ratio : GLYPH_INNER;
  const h = ratio !== null && ratio > 1 ? GLYPH_INNER / ratio : GLYPH_INNER;

  return (
    <svg viewBox={`0 0 ${GLYPH_BOX} ${GLYPH_BOX}`} fill="none" aria-hidden="true" className="shrink-0">
      <rect
        x={(GLYPH_BOX - w) / 2}
        y={(GLYPH_BOX - h) / 2}
        width={w}
        height={h}
        /* Bo góc suy TỪ hình, không phải một hằng số: `rx = 1` trên một dải 6.8px cao là góc
           tròn ăn hết một phần bảy chiều cao và 16:9 sẽ trông như một viên thuốc. */
        rx={Math.min(1, Math.min(w, h) / 4)}
        stroke="currentColor"
        strokeWidth={1.25}
        strokeDasharray={ratio === null ? '2.5 2' : undefined}
      />
    </svg>
  );
}

/** Nhãn của một section không gập được. Cùng token chữ và cùng chiều cao với tiêu đề nhóm của
 *  `<GroupList>` bên dưới, nên hai kiểu section xếp thẳng hàng thay vì so le nhau 4px. */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-control-md items-center text-label text-ink-soft uppercase">
      {children}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SECTION COLLAGE — bố cục · khe hở · bo góc · viền · nền · tự canh mặt (đợt 1, 03/08)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Mọi control ghi qua MỘT cửa `write(up)` → `useStore.updateCollage` — chỗ độc quyền đánh
   dirty. Slider ghi ở CẢ `onChange` lẫn `onCommit`: khác các slider params (mỗi commit là một
   lượt `/preview` 523–655 ms nên phải tách pha), ghi collage chỉ là một `set()` zustand vẽ lại
   vài div — rẻ tới mức tách pha chỉ mua thêm độ trễ nhìn thấy được giữa tay kéo và canvas. */

/** Nhóm preset → nhãn tiếng Anh (khoá i18n). Thứ tự mảng là thứ tự hiện trong panel. */
const LAYOUT_GROUPS: ReadonlyArray<{ id: LayoutPreset['group']; label: string }> = [
  { id: 'basic', label: 'Basic' },
  { id: 'grid', label: 'Grids' },
  { id: 'feature', label: 'Feature' },
  { id: 'shaped', label: 'Shapes' },
];

/** Mặc định khi BẬT viền: trắng polaroid — trường hợp dùng viền phổ biến nhất (gutter to +
 *  viền trắng, xem docstring `CellBorder`), và width 1 (%cạnh ngắn canvas) đủ thấy mà không nuốt ô. */
const DEFAULT_BORDER = { width: 1, color: '#ffffff' } as const;

interface CollageSectionProps {
  doc: CollageDoc;
  write: (up: (d: CollageDoc) => CollageDoc) => void;
}

function CollageSection({ doc, write }: CollageSectionProps) {
  const t = useT();

  /* Nền: đổi LOẠI thì giữ lại màu đang có làm mầm cho loại mới — người dùng vừa chọn một màu
     rồi thử gradient thì màu đó phải còn, không phải quay về một mặc định lạ. */
  const pickBackground = (type: string) => {
    if (type === doc.background.type) return;
    write((d) => {
      const prev = d.background;
      const seed = prev.type === 'color' ? prev.color : prev.type === 'gradient' ? prev.from : '#ffffff';
      const background: CollageDoc['background'] =
        type === 'transparent'
          ? { type: 'transparent' }
          : type === 'gradient'
            ? { type: 'gradient', from: seed, to: '#ffffff', angle: 90 }
            : { type: 'color', color: seed };
      return { ...d, background };
    });
  };

  return (
    <div>
      <SectionLabel>{t('Collage')}</SectionLabel>

      {/* ── BỐ CỤC MẪU — bấm là ra (câu 6). Glyph vẽ đúng các ô của preset, nên bảng chọn đọc
             bằng mắt, không cần tên. Preset đang dùng sáng brand theo `doc.layoutId`. ────── */}
      <div className="mt-2 flex flex-col gap-2">
        {LAYOUT_GROUPS.map((group) => {
          const presets = COLLAGE_LAYOUTS.filter((p) => p.group === group.id);
          if (presets.length === 0) return null;
          return (
            <div key={group.id}>
              <div className="mb-1 text-label-xs text-ink-soft uppercase">
                {t(group.label)}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {presets.map((preset) => {
                  const selected = doc.layoutId === preset.id;
                  const dropped = tilesDropped(doc, preset);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={selected}
                      /* Cảnh báo mất ảnh nằm TRONG title — nói TRƯỚC khi bấm (rê chuột là
                         thấy), nhưng vẫn CHO bấm: applyLayout giữ ảnh theo thứ tự và người
                         dùng thấy ngay điều gì xảy ra, undo là đường lui. */
                      title={
                        t(preset.label) +
                        (dropped > 0 ? ` — ${t('{n} photos will fall out', { n: dropped })}` : '')
                      }
                      onClick={() =>
                        write((d) => {
                          const next = applyLayout(d, preset);
                          if (!next.autoCenterFaces) return next;
                          return {
                            ...next,
                            tiles: next.tiles.map((tile) =>
                              tile.photoId && tile.fit === 'cover' ? { ...tile, autoCentered: false } : tile,
                            ),
                          };
                        })
                      }
                      className={cn(
                        'flex size-9 items-center justify-center rounded-control transition-colors',
                        selected
                          ? 'bg-brand-tint text-brand-ink'
                          : 'bg-sunken text-ink-soft hover:text-ink',
                      )}
                    >
                      <LayoutGlyph preset={preset} />
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* ── KHE HỞ + BO GÓC (câu 9). Đơn vị đúng như hợp đồng CollageDoc: gutter %cạnh ngắn
             canvas, radius %cạnh ngắn ô — format in kèm % để con số không bị đọc thành px.
             MẶC ĐỊNH của gutter sống ở `DEFAULT_GUTTER` trong `collage.ts` (0.5 từ 03/08) và
             panel KHÔNG có bản sao con số đó: slider chỉ đọc `doc.gutter`, thang 0–8 giữ
             nguyên — đổi mặc định là việc của nơi TẠO doc, không phải nơi hiển thị nó. ────── */}
      <div className="mt-3 flex flex-col gap-2">
        <Slider
          label={t('Gutter')}
          value={doc.gutter}
          min={0}
          max={8}
          step={0.5}
          format={(v) => `${v.toFixed(1)}%`}
          onChange={(v) => write((d) => ({ ...d, gutter: v }))}
          onCommit={(v) => write((d) => ({ ...d, gutter: v }))}
        />
        <Slider
          label={t('Corner radius')}
          value={doc.radius}
          min={0}
          max={50}
          step={1}
          format={(v) => `${Math.round(v)}%`}
          onChange={(v) => write((d) => ({ ...d, radius: v }))}
          onCommit={(v) => write((d) => ({ ...d, radius: v }))}
        />
      </div>

      {/* ── VIỀN Ô — bật/tắt là `border` null hay không, đúng hình dạng dữ liệu: một viền
             width 0 vẫn là "đang bật" trong UI và đó là hai trạng thái khác nhau thật. ───── */}
      <div className="mt-3">
        <Switch
          on={doc.border !== null}
          role="switch"
          aria-checked={doc.border !== null}
          tabIndex={0}
          name={t('Border')}
          className="w-full cursor-pointer justify-between"
          onClick={() => write((d) => ({ ...d, border: d.border ? null : { ...DEFAULT_BORDER } }))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              write((d) => ({ ...d, border: d.border ? null : { ...DEFAULT_BORDER } }));
            }
          }}
        />
        {doc.border ? (
          <div className="mt-1.5 flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
            <Slider
              label={t('Border width')}
              value={doc.border.width}
              min={0}
              max={3}
              step={0.25}
              format={(v) => `${v.toFixed(2)}%`}
              onChange={(v) => write((d) => (d.border ? { ...d, border: { ...d.border, width: v } } : d))}
              onCommit={(v) => write((d) => (d.border ? { ...d, border: { ...d.border, width: v } } : d))}
            />
            <ColorPickerPopover
              value={doc.border.color}
              label={t('Border color')}
              onChange={(hex) => write((d) => (d.border ? { ...d, border: { ...d.border, color: hex } } : d))}
            />
          </div>
        ) : null}
      </div>

      {/* ── NỀN CANVAS (câu 10): màu · chuyển sắc · trong suốt ─────────────────────────────── */}
      <div className="mt-3">
        <div className="mb-1.5 text-label-xs text-ink-soft uppercase">
          {t('Background')}
        </div>
        <SegmentedControl
          fullWidth
          size="sm"
          value={doc.background.type}
          onChange={pickBackground}
          options={[
            { value: 'color', label: t('Color') },
            { value: 'gradient', label: t('Gradient') },
            { value: 'transparent', label: t('Transparent') },
          ]}
        />
        {doc.background.type === 'color' ? (
          <div className="mt-1.5">
            <ColorPickerPopover
              value={doc.background.color}
              label={t('Color')}
              onChange={(hex) =>
                write((d) =>
                  d.background.type === 'color' ? { ...d, background: { type: 'color', color: hex } } : d,
                )
              }
            />
          </div>
        ) : null}
        {doc.background.type === 'gradient' ? (
          <div className="mt-1.5 flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
            <ColorPickerPopover
              value={doc.background.from}
              label={t('From')}
              onChange={(hex) =>
                write((d) =>
                  d.background.type === 'gradient'
                    ? { ...d, background: { ...d.background, from: hex } }
                    : d,
                )
              }
            />
            <ColorPickerPopover
              value={doc.background.to}
              label={t('To')}
              onChange={(hex) =>
                write((d) =>
                  d.background.type === 'gradient'
                    ? { ...d, background: { ...d.background, to: hex } }
                    : d,
                )
              }
            />
            {/* Góc theo quy ước CSS `linear-gradient` — `backgroundCss` của collage.ts nhét
                thẳng số này vào chuỗi đó, nên 90 = trên-xuống-dưới, cùng con số mặc định. */}
            <Slider
              label={t('Angle')}
              value={doc.background.angle}
              min={0}
              max={360}
              step={5}
              format={(v) => `${Math.round(v)}°`}
              onChange={(v) =>
                write((d) =>
                  d.background.type === 'gradient' ? { ...d, background: { ...d.background, angle: v } } : d,
                )
              }
              onCommit={(v) =>
                write((d) =>
                  d.background.type === 'gradient' ? { ...d, background: { ...d.background, angle: v } } : d,
                )
              }
            />
          </div>
        ) : null}
      </div>

      {/* ── TỰ CANH MẶT (câu 12) — bật là đo bbox mặt và kéo tâm mặt vào khung ô. Khi bật
             từ tắt sang mở, xoá cờ `autoCentered` ở các ô cover để canh lại ngay theo khung ô. ── */}
      <div className="mt-3">
        <Switch
          on={doc.autoCenterFaces}
          role="switch"
          aria-checked={doc.autoCenterFaces}
          tabIndex={0}
          name={t('Auto-centre faces in cells')}
          title={t('Automatically frame detected faces inside each filled cell')}
          className="w-full cursor-pointer justify-between"
          onClick={() =>
            write((d) => {
              const next = !d.autoCenterFaces;
              return {
                ...d,
                autoCenterFaces: next,
                tiles: next
                  ? d.tiles.map((tile) =>
                      tile.photoId && tile.fit === 'cover' ? { ...tile, autoCentered: false } : tile,
                    )
                  : d.tiles,
              };
            })
          }
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              write((d) => {
                const next = !d.autoCenterFaces;
                return {
                  ...d,
                  autoCenterFaces: next,
                  tiles: next
                    ? d.tiles.map((tile) =>
                        tile.photoId && tile.fit === 'cover' ? { ...tile, autoCentered: false } : tile,
                      )
                    : d.tiles,
                };
              });
            }
          }}
        />
      </div>
    </div>
  );
}

/* ── GLYPH BỐ CỤC — vẽ đúng các ô của preset trong hộp 26px ────────────────────────────────
   Cùng triết lý với `AspectGlyph` ở trên: một phép dựng cho cả bảng, `currentColor` để nét đi
   theo màu chữ của nút ở cả hai theme lẫn hai trạng thái. Ô vẽ ĐẶC (fill) chứ không nét: ở
   24px một lưới 3×3 vẽ nét là chín cái khung 1px dính nhau thành một cục rối. */

const LAYOUT_GLYPH_BOX = 26;
/** Hộp trong 24px + lề 1px mỗi bên — cùng lề mà `AspectGlyph` chừa cho nét của nó. */
const LAYOUT_GLYPH_INNER = 24;
/** Khe giữa các ô của glyph, px. Cố định chứ không theo `doc.gutter`: glyph mô tả BỐ CỤC,
 *  không mô tả tài liệu — nó phải trông y nhau trước và sau khi người dùng chỉnh khe. */
const LAYOUT_GLYPH_GAP = 0.75;

/** Một ô của glyph theo `shape` — bốn tam giác và thoi là polygon, tròn là ellipse. */
function GlyphCell({ shape, x, y, w, h }: { shape: CellShape | undefined; x: number; y: number; w: number; h: number }) {
  const common = { fill: 'currentColor', opacity: 0.85 } as const;
  /* MỘT nguồn hình cho mọi bản thu nhỏ — `shapeThumbPath` (lib/collage), cùng công thức với
     `shapeClipPath` đang cắt trên canvas thật. Bảng switch chép tay từng ở đây là bản THỨ BA
     của cùng phép tính, và đúng nó làm hai mẫu nhát xiên hiện ra như một khối đặc không thấy
     đường chéo (Đại ca báo 03/08 tối). `null` = ô chữ nhật, người gọi tự vẽ `<rect>` bo nhẹ. */
  const d = shapeThumbPath(shape, w, h, { x, y });
  return d ? <path d={d} {...common} /> : <rect x={x} y={y} width={w} height={h} rx={1} {...common} />;
}

function LayoutGlyph({ preset }: { preset: LayoutPreset }) {
  return (
    <svg
      viewBox={`0 0 ${LAYOUT_GLYPH_BOX} ${LAYOUT_GLYPH_BOX}`}
      className="size-[26px] shrink-0"
      aria-hidden="true"
    >
      {preset.cells.map((cell, i) => {
        /* Toạ độ 0..1 của preset ra px glyph, co mỗi ô vào nửa khe mỗi phía — cùng phép trừ
           mà `cellRect` làm với gutter thật, thu nhỏ. */
        const x = 1 + cell.x * LAYOUT_GLYPH_INNER + LAYOUT_GLYPH_GAP / 2;
        const y = 1 + cell.y * LAYOUT_GLYPH_INNER + LAYOUT_GLYPH_GAP / 2;
        const w = Math.max(1, cell.w * LAYOUT_GLYPH_INNER - LAYOUT_GLYPH_GAP);
        const h = Math.max(1, cell.h * LAYOUT_GLYPH_INNER - LAYOUT_GLYPH_GAP);
        return <GlyphCell key={i} shape={cell.shape} x={x} y={y} w={w} h={h} />;
      })}
    </svg>
  );
}
