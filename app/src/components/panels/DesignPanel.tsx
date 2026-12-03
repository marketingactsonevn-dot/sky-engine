/**
 * DESIGN — Brand Logo + Layer Manager + Properties. Panel of the eighth tab.
 *
 * What the Boss-approved scope requires:
 *   · the "Add layer" cluster is kept separate from the Layer Manager cluster, and the layer list
 *     has Photoshop-style clipping masks;
 *   · full Properties per layer type: a font dropdown that PREVIEWS each font, a 6-button style
 *     icon row, every slider a RULER slider, a 2-column named palette with gradient inside the
 *     colour block, Blend+Opacity on one 2-column row, Border/Shadow/Reflection toggles with full
 *     parameters as in Design Studio, all 70 shapes in 8 groups + corner radius, an emoji picker
 *     grouped by Unicode block, and align plus 2 distribute buttons + multi-select.
 *
 * Panel text goes through `t('English sentence')` — the app's source language is English; a
 * missing Vietnamese translation falls back to that source, never to a raw key. Shape/font labels
 * come from the catalog (label / label_en) through `pickEngineText` — the catalog is the only
 * source; they are not copied into the dictionary.
 *
 * KÉO-THẢ danh sách layer KHÔNG dùng HTML5 draggable: ghost image mờ xấu, sự kiện không
 * chạy trên touch, và ta đã có sẵn bài pointer + window-listener + live-ref trả giá từ
 * CropOverlay — cùng một mẫu, cùng lý do (rê nhanh ra ngoài panel không được rớt hàng).
 *
 * ASSET LIBRARY POINTS AT THE ORIGINAL FILE, IT DOES NOT COPY IT — Boss decision C5
 * (`docs/BAY-RETOUCH.md` §M1). The «Thư viện asset» section here follows C5 (see
 * `AssetLibrarySection` + `lib/assetLibrary.ts`). A layer's `src` is still a per-session live
 * URL — `asset://` in the desktop build, an objectURL in the browser build.
 */
import React from 'react';
import {
  AlertTriangle,
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  AlignHorizontalSpaceBetween,
  AlignVerticalSpaceBetween,
  Bold,
  Brush,
  CaseLower,
  CaseSensitive,
  CaseUpper,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Crop as CropIcon,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  FolderSearch,
  Highlighter,
  Image as ImageIcon,
  ImagePlus,
  Italic,
  PackagePlus,
  PaintbrushVertical,
  Pencil,
  PencilLine,
  PenLine,
  PenTool,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Search,
  Shapes,
  Smile,
  Strikethrough,
  Tag,
  Trash2,
  Type,
  Loader2,
  Underline,
  Undo2,
  Upload,
  Video,
} from 'lucide-react';

import {
  ANCHOR_GRID,
  BRUSH_R_MAX,
  BRUSH_R_MIN,
  LOGO_SIZE_PRESETS,
  NO_CROP,
  STROKE_POSITIONS,
  clipBaseOf,
  cropOf,
  glowOf,
  layerBoxPx,
  layerCenter,
  logoPlacement,
  makeEmoji,
  makeImage,
  makeLogo,
  makePaint,
  makeShape,
  makeText,
  pillOf,
  placeAt,
  shapeById,
  styleOf,
  type AnchorId,
  type DesignLayer,
  type EmojiLayer,
  type ImageLayer,
  type LayerEffects,
  type LayerStyle,
  type LogoLayer,
  type PaintLayer,
  type ShapeLayer,
  type StrokePos,
  type TextLayer,
} from '../../lib/design';
import { importPhoto, prepareMatte, preview } from '../../lib/api';
import { baseName } from '../../lib/pathParts';
import {
  ASSET_EXTENSIONS,
  addFileAsset,
  addStylePreset,
  addTextAsset,
  assetLayerSrc,
  ensurePath,
  fromFile,
  isAssetFile,
  noteOrigin,
  markUsed,
  matchAssets,
  originFor,
  parseTags,
  pickDesignImage,
  relinkAsset,
  removeAsset,
  removeStylePreset,
  setAssetKind,
  setAssetTags,
  sortAssets,
  tagCounts,
  textAssetLayer,
  useAssetProbe,
  useAssets,
  useStylePresets,
  checkAsset,
  giuAnhSinh,
  type Asset,
  type FileAsset,
} from '../../lib/assetLibrary';
import {
  availableFonts,
  FONT_DEMO_TEXT,
  FONT_GROUPS,
  type FontDef,
} from '../../lib/fontCatalog';
import {
  catalogShapeById,
  CORNER_SHAPE_IDS,
  getDefaultCornerRadius,
  SHAPE_CATEGORIES,
  shapesByCategory,
  type CatalogShapeDef,
  type CatalogShapeId,
} from '../../lib/shapeCatalog';
import { toggleSnapOn, useSnapOn } from '../../lib/designSnap';
import {
  addCustomKit,
  allKits,
  baseKitId,
  brushPatchOf,
  kitLabel,
  removeKit,
  selectKit,
  tweakKit,
  useBrushKits,
} from '../../lib/brushKit';
import { registerDropZone, type DropPayload } from '../../lib/dropRouter';
import { getLang, pickEngineText, translate, useLang, useT } from '../../lib/i18n';
import { saveProjectFile } from '../../lib/projectFile';
import { docOf, useDesignStore, type BrushSettings } from '../../store/useDesignStore';
import { selectCanRedo, selectCanUndo, useStore } from '../../store/useStore';
import { BrushToolbar, Button, Chip, Divider, IconButton, InfoDot, ProgressAsymptote, SegmentedControl, Switch } from '../ui';
import { cn } from '../ui/cn';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { StartPopover } from '../StartPopover';
import { DesignColorSection, RulerRow, ToggleRow, TwoCol } from './DesignColorList';
import { BlendOptions, DesignLayers } from './DesignLayers';
import { DesignLichSu } from './DesignLichSu';
import { HieuUngTheoHinh, MatNaLop } from './DesignLopPro';
import { BienDoiLop, LuoiVaHit } from './DesignBienDoi';
import { isPsdFile } from '../../lib/pick';
import { nhapPsdVaoDuAn } from '../design/nhapPsdVaoStore';
import { HopBaoCaoPsd, NutNhapPsd } from './DesignNhapPsd';
import { ThanhLamMuot } from './ThanhLamMuot';
import { canhHop, type MocCanh } from '../../lib/designBienDoi';
import { hienThat, khoaCung, khoaDiemAnh, khoaTatCa, khoaViTri, traCuuCay } from '../../lib/designCay';

/**
 * KHOÁ VỊ TRÍ của layer đang hiện trong Properties (LAYER-PRO) — ô Xoay và nút Cắt tự do đọc
 * cờ này để MỜ ĐI thay vì kéo mà không thấy gì (store đã chặn ghi ở `locKhoaViTri`). Context chứ
 * không thêm prop: năm hàng Xoay nằm rải trong bốn khối Props, một cờ chung là một chỗ nối.
 */
const KhoaViTriCtx = React.createContext(false);

/** Đường ghi duy nhất của mọi control Properties. */
type SetLayer = (id: string, patch: Partial<DesignLayer>) => void;

/**
 * Layer CHỮ mới, màu hợp NỀN của tài liệu đang mở.
 *
 * `makeText` mặc định chữ TRẮNG — đúng cho ảnh chân dung (đa phần tối hơn chữ), nhưng trên
 * canvas «Tạo mới» nền trắng/nhạt thì chữ trắng là một layer VÔ HÌNH: người dùng 07/08 thêm
 * mấy lớp chữ vào canvas trắng, xuất ra một tấm «không có gì» và báo «export không ra ảnh».
 * Nền sáng (trắng, hoặc màu có độ chói > 0.7) thì chữ mới mặc định màu than; ảnh thật và
 * canvas nền tối/trong suốt giữ trắng như cũ. Chỉ đổi MẶC ĐỊNH lúc tạo — người dùng đổi màu
 * sau đó thì không ai đụng vào.
 */
function makeTextHopNen(photoId: string, content: string) {
  const layer = makeText(content);
  const photo = useStore.getState().photos[photoId];
  const bg = photo?.kind === 'canvas' ? photo.canvas?.background : null;
  if (bg) {
    let sang = bg.type === 'white';
    if (bg.type === 'color' && typeof bg.color === 'string') {
      const m = /^#?([0-9a-f]{6})$/i.exec(bg.color.trim());
      if (m) {
        const v = parseInt(m[1], 16);
        const choi =
          (0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255;
        sang = choi > 0.7;
      }
    }
    if (sang) layer.color = '#1a1a1a';
  }
  return layer;
}

/** Nhãn khu — đúng lớp chữ CropPanel dùng, để tám tab đọc thành một app. */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-control-md items-center text-label text-ink-soft uppercase">
      {children}
    </div>
  );
}

/** Hàng nhãn + control bên phải — khung xương của mọi hàng thuộc Properties. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1">
      <span className="text-body text-ink-soft shrink-0">{label}</span>
      {children}
    </div>
  );
}

/** Nút icon bật/tắt — hàng style của text, lật hình của shape… kiểu hàng TT của Photoshop. */
function ToggleIconButton({
  on,
  label,
  onClick,
  children,
}: {
  on: boolean;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <IconButton
      aria-label={label}
      title={label}
      aria-pressed={on}
      size="sm"
      variant={on ? 'primary' : 'ghost'}
      onClick={onClick}
    >
      {children}
    </IconButton>
  );
}

/**
 * Câu lỗi đọc được từ một thứ bắt được trong `catch`.
 *
 * Mọi đường của thư viện asset đều đi qua đây vì lỗi ở đó KHÔNG được nuốt: engine tắt, `/import`
 * từ chối `.svg`, file không giải mã được — cả ba đều phải hiện thành chữ trên panel, không phải
 * một cú bấm không thấy gì.
 */
function errText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/** Câu lỗi theo ngôn ngữ giao diện lúc ném — `addDroppedPaths` đưa `message` vào ô lỗi
 *  của panel.
 *  Khoá tiếng Anh, bản VI ở `i18n.retouch.ts` (khối câu lỗi vẽ/xuất Thiết kế); tên `tr` để
 *  `check:i18n` soát được khoá. */
const tr = (text: string, vars?: Record<string, string | number>): string => translate(getLang(), text, vars);

/**
 * Tỉ lệ khung của một ảnh, đo từ CHÍNH nó.
 *
 * `fromFile` bên `assetLibrary.ts` đã làm việc này cho `File`, nhưng hàm `measure` của nó không
 * export và cú thả trên bản cài không có `File` nào để đưa vào — chỉ có một đường dẫn đã thành
 * `asset://`. Tám dòng trùng, ghi ra đây để lượt sau ai dọn thì đưa cả hai (kể cả bản sao thứ
 * ba trong `Viewer.tsx`) về `lib/design.ts`, chỗ đúng của nó.
 *
 * Ném lỗi khi ảnh không mở được — người gọi hiện nguyên câu, tuyệt đối không nuốt: một asset
 * ghi vào kho với tỉ lệ đoán bừa là một logo bị bóp méo mà không ai biết vì sao.
 */
function measureAspect(src: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth / Math.max(1, img.naturalHeight));
    img.onerror = () => reject(new Error(tr('Could not open the image: {src}', { src })));
    img.src = src;
  });
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TÁCH NỀN CHO LAYER ẢNH / LOGO BẰNG ENGINE (vòng 4 · D.21 + A.6)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Engine ĐÃ có matting thật (BiRefNet, cùng thứ tab Background dùng) nhưng nó không có endpoint
   nào TRẢ VỀ mặt nạ: `/matte` chỉ dựng sẵn rồi cache và trả {ready, cached, ms}, `/preview` trả
   JPEG (không mang alpha), còn PNG trong suốt chỉ ra đời ở đường XUẤT FILE (`render_file` ghi
   xuống đĩa). Sửa engine nằm ngoài phạm vi đợt này, nên alpha được LẤY LẠI từ chính engine bằng
   đại số, không phải đoán:

       nền ĐEN :  B = F·α + 0·(1−α) = F·α
       nền TRẮNG:  W = F·α + 1·(1−α) = B + (1−α)
       ⇒  α = 1 − (W − B)      và      F = B / α

   Hai lần `/preview` với `background.mode='color'` (đen rồi trắng) là đủ để giải chính xác cả α
   lẫn màu thật, kể cả ở rìa tóc nửa trong nửa đục — đúng chỗ mà mọi phép "chấm màu rồi khử" đều
   hỏng. Sai số duy nhất là nén JPEG (quality 82), thấy được ở vùng phẳng dưới dạng α lệch 1–2/255
   nên có ngưỡng dọn ở dưới.

   Giá: một lần `/import` + một lần dựng matte (~9 s cho ảnh đầu) + hai lần render. Vì thế nút có
   trạng thái chờ và chạy nền, không chặn panel.
*/

/** Vẽ một Blob ảnh vào canvas và lấy ImageData — hai lần render phải cùng khổ mới trừ được nhau. */
async function blobToImageData(blob: Blob): Promise<ImageData> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas 2d unavailable');
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, c.width, c.height);
}

/**
 * Tách nền một ảnh bất kỳ (objectURL của layer) → objectURL PNG có alpha thật.
 * Ném lỗi khi engine không tách được chủ thể — người gọi báo êm, không nuốt lỗi.
 * `export` cho đúng MỘT người gọi ngoài nút: bàn đo bản cài `?kichban=gopben` (B-T1) chạy CHÍNH hàm này với
 * engine thật thay vì chép lại chuỗi import → matte → hai render → `giuAnhSinh`.
 */
export async function cutoutViaEngine(src: string): Promise<string> {
  const blob = await (await fetch(src)).blob();
  const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  const up = await importPhoto(new File([blob], `design-layer.${ext}`, { type: blob.type || 'image/png' }));

  /* Dựng matte TRƯỚC và chờ xong: nếu để `/preview` tự dựng thì lần render đầu ôm luôn ~9 giây
     và giao diện không biết vì sao nó lâu — đúng cái bẫy `/matte` được tách ra để tránh. */
  const status = await prepareMatte(up.path);
  if (!status.ready) throw new Error(status.reason || 'matte-not-ready');

  // Tuần tự chứ không song song: hai lần render cùng một ảnh dùng chung session đã cache trong
  // engine; bắn song song là ép nó dựng hai session cho cùng một tấm.
  const onBlack = await preview(up.path, { background: { mode: 'color', color: [0, 0, 0] } }, 2048, undefined, true);
  const onWhite = await preview(up.path, { background: { mode: 'color', color: [1, 1, 1] } }, 2048, undefined, true);
  const B = await blobToImageData(onBlack.blob);
  const W = await blobToImageData(onWhite.blob);
  if (B.width !== W.width || B.height !== W.height) throw new Error('size-mismatch');

  const out = new ImageData(B.width, B.height);
  for (let i = 0; i < B.data.length; i += 4) {
    // α trung bình ba kênh — một kênh đơn lẻ dễ bị nhiễu JPEG kéo lệch.
    const diff =
      W.data[i] - B.data[i] + (W.data[i + 1] - B.data[i + 1]) + (W.data[i + 2] - B.data[i + 2]);
    let a = Math.min(1, Math.max(0, 1 - diff / (3 * 255)));
    // Dọn hai đuôi: dưới 2% coi như trong suốt hẳn, trên 98% coi như đặc hẳn — nếu không, nền
    // "đã xoá" vẫn còn một lớp sương 1/255 và chủ thể có một màng mờ không ai giải thích được.
    if (a < 0.02) a = 0;
    else if (a > 0.98) a = 1;
    const inv = a > 0 ? 1 / a : 0;
    out.data[i + 0] = Math.min(255, Math.max(0, Math.round(B.data[i + 0] * inv)));
    out.data[i + 1] = Math.min(255, Math.max(0, Math.round(B.data[i + 1] * inv)));
    out.data[i + 2] = Math.min(255, Math.max(0, Math.round(B.data[i + 2] * inv)));
    out.data[i + 3] = Math.round(a * 255);
  }
  const c = document.createElement('canvas');
  c.width = out.width;
  c.height = out.height;
  c.getContext('2d')?.putImageData(out, 0, 0);
  const png = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
  c.width = 1;
  c.height = 1;
  if (!png) throw new Error('encode-failed');
  // R03: ghi qua `/import` TRƯỚC khi layer đổi `src` — mở lại app ảnh tách nền vẫn còn (không còn «mất nguồn»).
  return giuAnhSinh(png, 'cutout', out.width / out.height);
}

/** Kỳ vọng cho cả chuỗi tách nền của layer (import + matte + 2 render) — đo tay trên máy này.
 *  Từ 02/08 nó CHỈ còn nuôi đường cong tiến độ giả bên dưới (hằng số thời gian của `1−exp`);
 *  chữ hiện ra đã thôi in con số này — riêng bước matte đã đo 7,7–27,4 s tuỳ khổ ảnh (cùng phép
 *  đo với nhãn «9 giây» cũ), nên một «15 giây» ghim cứng là lời hứa sai với mọi ảnh to. */
const CUTOUT_SECONDS = 15;

/**
 * Nút "Tách nền (engine)" dùng chung cho layer ẢNH và layer LOGO (A.6 + D.21) — một hành vi,
 * một chỗ viết. Trạng thái chờ nằm TRONG nút vì nó là việc của riêng nút đó; lỗi hiện thành một
 * dòng chữ mềm ngay dưới, không phải alert chặn màn hình.
 *
 * While it runs it must LOOK like it runs: the icon becomes a SPINNING Loader2 (the same spinner
 * as FileRow in Group.tsx — one waiting language for the whole app), the button is disabled, and
 * BELOW it `<ProgressAsymptote>` counts REAL seconds, as on the Background tab. Both callers
 * (logo + image layer) share this component, so a change here covers both.
 */
function RemoveBgButton({ src, onDone }: { src: string; onDone: (nextSrc: string) => void }) {
  const t = useT();
  /* `since` kiêm luôn cờ busy: null = đang rảnh. Cùng dáng matteState {since} của useStore. */
  const [since, setSince] = React.useState<number | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const busy = since !== null;
  return (
    <div className="flex flex-col gap-1">
      <Button
        variant="secondary"
        size="sm"
        disabled={busy}
        title={t('Runs the same subject matting the Background tab uses (a few seconds to half a minute the first time)')}
        onClick={() => {
          setSince(Date.now());
          setErr(null);
          cutoutViaEngine(src)
            .then(onDone)
            .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
            .finally(() => setSince(null));
        }}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Eraser className="size-4" />}
        {busy ? t('Removing the background…') : t('Remove background (engine)')}
      </Button>
      {since !== null ? (
        <ProgressAsymptote
          role="status"
          since={since}
          tauSeconds={CUTOUT_SECONDS}
          label={t('Removing the background…')}
          note={t(
            'First run on an image takes a few seconds to half a minute, depending on photo size; after that the matte is cached.',
          )}
        />
      ) : null}
      {err ? (
        <p className="text-caption text-ink-soft">
          {t('The engine could not separate a subject in this image ({reason}).', { reason: err })}
        </p>
      ) : null}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   EMOJI — the full set grouped by common Unicode blocks, drawn with the system font
   ══════════════════════════════════════════════════════════════════════════════════════════
   A HAND-PICKED list (~330 emoji, 8 groups) rather than one generated from Unicode ranges: a
   generated range mixes in codepoints macOS fonts do not cover (tofu boxes) and meaningless lone
   modifiers — a picker with white squares is a broken picker. The string is split on spaces, so
   multi-codepoint emoji (❤️ = U+2764 U+FE0F) stay whole; ZWJ sequences (👨‍👩‍👧) are deliberately
   absent because splitting/measuring them correctly needs a segmentation library, which this
   panel does not pull in. */
const EMOJI_GROUPS: ReadonlyArray<{ id: string; label: string; chars: readonly string[] }> = [
  {
    id: 'smileys',
    label: 'Smileys',
    chars:
      '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 🥲 😋 😛 😜 🤪 😝 🤗 🤭 🤫 🤔 🙄 😏 😌 😴 🥱 😎 🤓 🥳 🤠 😢 😭 😤 😡 😱 🤯 😳 🥺 😬 🙃 🤤'.split(' '),
  },
  {
    id: 'people',
    label: 'People & gestures',
    chars:
      '👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👋 🤚 ✋ 🖖 👏 🙌 🤝 🙏 💪 👀 👁️ 💋 🗣️ 👶 🧒 👧 👦 🧑 👩 👨 🧔 👵 👴 💃 🕺 🧘 🏃'.split(' '),
  },
  {
    id: 'hearts',
    label: 'Hearts & symbols',
    chars:
      '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 ✨ ⭐ 🌟 💫 ⚡ 🔥 💥 💯 ✅ ❌ ⭕ ❗ ❓ 💢 💤 🎵 🎶 ♻️ ⚠️ 🚫 ✔️ ➕ ➖'.split(' '),
  },
  {
    id: 'nature',
    label: 'Nature',
    chars:
      '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦆 🦅 🦉 🐴 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🐬 🐳 🐠 🐙 🦀 🌸 🌹 🌺 🌻 🌷 🌱 🌿 🍀 🌵 🌴 🌲 🍁 🍂 🌊 🌈 ☀️ 🌤️ ☁️ 🌧️ ❄️ 🌙 💧 🌍'.split(' '),
  },
  {
    id: 'food',
    label: 'Food & drink',
    chars:
      '🍎 🍊 🍋 🍌 🍉 🍇 🍓 🍑 🍒 🥭 🍍 🥥 🥝 🥑 🍅 🌽 🥕 🥦 🍞 🥐 🥨 🧀 🍳 🥓 🍗 🍔 🍟 🍕 🌭 🌮 🍿 🍜 🍝 🍣 🍤 🍚 🍩 🍪 🎂 🍰 🧁 🍫 🍬 🍭 🍦 ☕ 🍵 🧋 🥤 🧃 🍺 🍷 🥂 🍾 🥛'.split(' '),
  },
  {
    id: 'activities',
    label: 'Activities',
    chars:
      '⚽ 🏀 🏈 ⚾ 🎾 🏐 🎱 🏓 🏸 🥅 ⛳ 🏹 🎣 🥊 🥋 ⛸️ 🎿 🛹 🏄 🚴 🏊 🧗 🎯 🎮 🕹️ 🎲 🧩 ♟️ 🎨 🎬 🎤 🎧 🎼 🎸 🎹 🥁 🎺 🎻 🏆 🥇 🥈 🥉 🏅 🎟️ 🎪 🎭'.split(' '),
  },
  {
    id: 'travel',
    label: 'Travel & places',
    chars:
      '🚗 🚕 🚙 🚌 🏎️ 🚓 🚑 🚒 🚚 🚜 🚲 🛴 🛵 🏍️ 🚂 🚆 ✈️ 🛫 🚀 🛸 🚁 ⛵ 🚤 🚢 ⚓ ⛽ 🚦 🗺️ 🗽 🗼 🏰 🏯 🏟️ 🎡 🎢 🎠 ⛲ 🏖️ 🏝️ 🏜️ ⛰️ 🏔️ 🌋 🏕️ 🏠 🏡 🏢 🏬 🏥 🏦 🏨 🏪 🏫 ⛪ 🕌 ⛩️ 🌃 🌆 🌉'.split(' '),
  },
  {
    id: 'objects',
    label: 'Objects & party',
    chars:
      '🎉 🎊 🎈 🎁 🎀 👑 💎 💍 🛍️ 📸 📷 🎥 📹 📱 💻 ⌨️ 🖥️ ⌚ 📺 📻 🔋 🔌 💡 🔦 🕯️ 📚 📖 📝 ✏️ 🖊️ 🖌️ 📌 📎 ✂️ 📏 🔒 🔑 🔨 🛠️ ⚙️ 🧲 💰 💵 💳 🧧 📦 📅 ⏰ ⌛ 🧸 🎃 🎄 🎆 🧨 🎇'.split(' '),
  },
];

/* ══════════════════════════════════════════════════════════════════════════════════════════
   3×3 ANCHOR PAD, modelled on Design Studio's «Alignment Grid» (Controls.tsx)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Nine CLICKABLE CELLS fill the frame, one centre dot each, and the selected cell changes its
   whole background — a piano keyboard, not nine dots floating in an empty box. Size and the
   removed margin line: see the comment inside `AnchorPad`.
*/
function AnchorPad({ value, onPick }: { value: AnchorId; onPick: (a: AnchorId) => void }) {
  const t = useT();
  /* KHỔ BÀN NEO (duyệt của Đại ca 31/07 khuya, hai lượt):
       · "khu vực anchor bị rộng dài quá, thu hẹp lại" → rộng FULL cột, cao 76px CỐ ĐỊNH —
         ô ngang-thấp (~50×20px), đúng dáng Alignment Grid desktop của Design Studio
         (aspect 2.4:1); ô rộng 50px nên bấm vẫn chính xác dù thấp.
       · "bỏ đi cái viền dot trong anchor" → đường lề đứt nét (minh hoạ pad) đã GỠ; bàn chỉ
         còn nền + 9 chấm + ô đang chọn sáng. Con số lề vẫn đọc được ở thanh Lề ngay bên phải,
         không cần vẽ lần hai. */
  return (
    <div
      role="group"
      aria-label={t('Anchor')}
      className="grid w-full grid-cols-3 grid-rows-3 gap-1 rounded-control border border-hairline bg-sunken p-1"
      style={{ height: 76 }}
    >
      {ANCHOR_GRID.map((a) => {
        const on = value === a;
        return (
          <button
            key={a}
            type="button"
            aria-label={t('Anchor {name}', { name: a })}
            aria-pressed={on}
            title={t('Anchor {name}', { name: a })}
            onClick={() => onPick(a)}
            className={cn(
              'group flex items-center justify-center rounded-tick transition-colors',
              on ? 'bg-brand' : 'bg-surface hover:bg-brand-tint',
            )}
          >
            <span
              className={cn(
                'block rounded-full transition-all',
                on ? 'size-2 bg-surface' : 'size-1.5 bg-ink-mute group-hover:size-2 group-hover:bg-brand',
              )}
            />
          </button>
        );
      })}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   THUMBNAIL TIKTOK = MỘT NÚT (đính chính lần 2 của Đại ca, 31/07 khuya: "nó chỉ là 1 button
   ghi là thumbnail Tiktok thôi chứ ko phải nguyên cái grid" — bản grid 9:16 nhiều chấm dựng
   trước đó đã GỠ theo nguyên văn đó)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Đúng bài Design Studio (Controls.tsx · nút «Video Thumbnail»): một nút, bấm là logo về
   x47 · y300 · width130 trên khung 1080×1920 của họ — tức MÉP TRÁI theo lề (47/1080 ≈ 4.4%,
   khớp pad mặc định 4.5% của ta), tâm ~16% chiều cao (dưới thanh tab TikTok), cỡ 130px ≈
   preset S (12% cạnh ngắn). Vị trí đó né trọn UI TikTok: cột nút bên phải, caption dưới.
   Quy đổi sang hệ của ta: giữ lề `pad` đang chỉnh, tâm dọc 16% khung (kẹp cho logo to vẫn
   nằm dưới thanh tab), size = preset S — rồi `placeAt` quy về (anchor, dx, dy) như mọi vị trí.
*/
const TIKTOK_SIZE = LOGO_SIZE_PRESETS[0].size; // S — tương đương width 130/1080 của Design Studio

/** Tâm đích + size của vị trí thumbnail TikTok trên khung hiện tại. */
function tiktokTarget(logo: LogoLayer, frameW: number, frameH: number): { cx: number; cy: number } {
  const m = Math.min(frameW, frameH);
  const big = TIKTOK_SIZE * m;
  const w = logo.aspect >= 1 ? big : big * logo.aspect;
  const h = logo.aspect >= 1 ? big / logo.aspect : big;
  const padPx = logo.pad * m;
  return { cx: padPx + w / 2, cy: Math.max(0.16 * frameH, 0.08 * frameH + h / 2) };
}

/* Chiều cao danh sách layer, NHỚ QUA PHIÊN (vòng 4 · A.7 — khoá `retouch.designLayerListH`) dời sang
   `DesignLayers.tsx` cùng danh sách (LAYER-PRO). */

/* ══════════════════════════════════════════════════════════════════════════════════════════
   THƯ VIỆN ASSET — QUYẾT ĐỊNH 01/08 · C5 (trỏ file gốc, không copy) + G3 (nhãn tự đặt)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Dữ liệu, phép kiểm đường dẫn và cách chọn file nằm ở `lib/assetLibrary.ts` — đọc khối đầu
   file đó trước. Ở đây chỉ còn giao diện, và nó gánh đúng MỘT lời hứa mà C5 nợ người dùng:

     KHI FILE KHÔNG CÒN Ở ĐÓ THÌ PHẢI NÓI RA, NGAY TRÊN Ô ASSET, KÈM ĐƯỜNG DẪN CŨ,
     VÀ KHÔNG ĐƯỢC TỰ XOÁ MỤC ĐÓ HỘ NGƯỜI DÙNG.

   Ba trạng thái, ba câu KHÁC NHAU — gộp chúng lại là nói dối:
     · mất file   → khối đỏ, đường dẫn cũ, nút «Tìm lại…» và nút «Kiểm lại». Mục ở nguyên đó.
     · chưa hỏi được (engine chưa chạy, chỉ xảy ra ở bản trình duyệt) → khối vàng, KHÔNG dùng
       chữ «mất»: ta không biết gì cả, và nói bừa là làm người dùng đi tìm một file vẫn đang
       nằm yên chỗ cũ.
     · lấy được nhưng là bản 512px của `/thumb` → chip «512px», vì bản đó mất nền trong suốt.
*/

/* ── HÌNH DẠNG MỚI 01/08: LƯỚI 3 CỘT, KHÔNG PHẢI DANH SÁCH ────────────────────────────────
   Nguyên văn Đại ca: «ảnh tải lên trong này chuyển thành dạng ô card thumnail đơn giản, chia
   làm 3 cột, đừng làm dạng list».

   Hàng ngang cũ (ảnh 36px + tên + 2 nút + một hàng chip) đưa được đúng 5–6 mục vào tầm mắt và
   ô ảnh nhỏ tới mức không phân biệt nổi hai cái logo gần giống nhau — mà đó là việc DUY NHẤT
   con mắt làm khi mở kho. Ô vuông 3 cột đổi tỉ lệ đó: ảnh to gần gấp ba, một màn hình chứa
   9–12 mục.

   ĐỔI LẤY GÌ: ô hẹp (~90px) không đủ chỗ cho tên + chip + hai nút cùng lúc. Nên mọi thứ KHÔNG
   phải ảnh và tên đều lùi về góc: chip loại nằm góc trên-trái (bấm được, đổi Ảnh ↔ Logo), nút
   nhãn + nút xoá nấp ở góc dưới-phải và chỉ hiện khi rê chuột hoặc khi ô nhận tiêu điểm bàn
   phím (`group-focus-within`, để đường bàn phím không mất nút).

   THỨ DUY NHẤT KHÔNG ĐƯỢC NẤP là dấu hiệu «file đã mất»: viền đỏ + tam giác nằm ngay trên ảnh,
   thấy từ xa, không cần rê chuột. Phần chi tiết (đường dẫn cũ + «Tìm lại…» + «Kiểm lại») không
   nhét vừa ô 90px nên nó mở thành một khối RỘNG NGANG dưới lưới — xem `AssetTrouble`. */

/** Một ô trong lưới kho — component RIÊNG vì mỗi ô phải tự hỏi «file còn ở đó không», mà
 *  `useAssetProbe` là hook nên không gọi được trong vòng lặp `map`. */
function AssetCard({
  asset,
  onInsert,
  onTrouble,
  busy,
}: {
  asset: Asset;
  onInsert: (a: Asset) => void;
  /** Bấm vào một ô đang hỏng thì mở khối chi tiết rộng ngang bên dưới lưới. */
  onTrouble: (id: string) => void;
  busy: boolean;
}): React.ReactElement {
  const t = useT();
  const path = asset.kind === 'text' ? null : asset.path;
  const probe = useAssetProbe(path);
  const [editingTags, setEditingTags] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  /* Escape phải THẮNG onBlur. Gỡ tiêu điểm khỏi một ô đang bị tháo cũng bắn `blur`, và handler
     chạy lúc đó là handler của lượt render CŨ — nó còn cầm `draft` đã sửa và sẽ GHI đúng cái
     thay đổi mà người dùng vừa bảo bỏ. Một cờ trong ref không phụ thuộc thứ tự nào cả. */
  const cancelTags = React.useRef(false);

  const missing = probe.health === 'missing';
  const offline = probe.health === 'offline';
  /* Khối chữ luôn chèn được (không có file nào để mất). Ảnh/logo thì chặn ở hai ca ta BIẾT là
     sẽ hỏng — chèn một layer trống rồi để người dùng tự đoán vì sao là kiểu hỏng im lặng. */
  const canInsert = asset.kind === 'text' || !(missing || offline);

  const kindLabel = asset.kind === 'logo' ? t('Logo') : asset.kind === 'text' ? t('Text') : t('Image');
  const flipKind = () => setAssetKind(asset.id, asset.kind === 'logo' ? 'image' : 'logo');

  return (
    <div className="group relative">
      <button
        type="button"
        disabled={busy && canInsert}
        title={
          canInsert
            ? t('Add «{name}» to this photo', { name: asset.name })
            : missing
              ? t('The file is not at that path any more — locate it first')
              : t('Cannot reach the engine to read this file')
        }
        onClick={() => (canInsert ? onInsert(asset) : onTrouble(asset.id))}
        className="block w-full rounded-control p-1 text-left hover:bg-sunken/60 disabled:opacity-50"
      >
        <span
          className={cn(
            'relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-control bg-sunken',
            missing && 'ring-2 ring-danger',
            offline && 'ring-2 ring-warn-ink',
          )}
        >
          {asset.kind === 'text' ? (
            <span
              aria-hidden="true"
              className="max-w-full truncate px-1 text-body-md"
              style={{ fontFamily: asset.layer.font, color: asset.layer.color, fontWeight: asset.layer.weight }}
            >
              {asset.layer.content.slice(0, 6) || 'T'}
            </span>
          ) : probe.src ? (
            /* `object-cover` chứ không `object-contain` (lệnh 02/08: *"ảnh thu nhỏ fit một khổ
               vuông bo góc, ảnh crop trọn trong đó"*). `contain` giữ đúng tỉ lệ gốc nên một logo
               nằm ngang chỉ chiếm một dải mỏng giữa ô, ảnh dọc chỉ chiếm một cột — mắt đọc ra
               "các ô cao thấp lệch nhau" dù ô nào cũng vuông y hệt nhau. `cover` lấp kín ô: mọi
               ô nhìn thành một lưới đều, đổi lấy việc ảnh bị cắt bớt hai mép — chấp nhận được vì
               đây là ô NHẬN DIỆN 90px, không phải chỗ xem ảnh. `title` trên ô vẫn mang tên đầy
               đủ, và bấm vào là đặt nguyên ảnh (không cắt) xuống tài liệu. */
            <img src={probe.src} alt="" className="size-full object-cover" />
          ) : (
            <span aria-hidden="true" className="text-ink-mute">
              <ImageIcon className="size-5" />
            </span>
          )}
          {missing || offline ? (
            <span
              aria-hidden="true"
              className={cn(
                'absolute inset-x-0 bottom-0 flex items-center justify-center py-0.5',
                missing ? 'bg-danger-tint text-ink' : 'bg-warn-tint text-warn-ink',
              )}
            >
              <AlertTriangle className="size-4" />
            </span>
          ) : null}
        </span>
        {/* TÊN một dòng dưới ảnh — tên file là thứ DUY NHẤT phân biệt hai logo giống nhau, nên
            nó ở lại trên ô chứ không lùi vào tooltip. `title` trên ô đã mang tên đầy đủ. */}
        <span className="mt-0.5 block truncate text-caption">{asset.name}</span>
      </button>

      {/* CHIP LOẠI — góc trên-trái, luôn hiện. Bấm để đổi Ảnh ↔ Logo: file kéo-thả vào kho không
          tự khai nó là logo hay ảnh minh hoạ, mà hai loại đặt xuống tài liệu bằng hai đường
          khác hẳn (logo có neo góc + lề + lưới watermark). */}
      <div className="absolute left-1.5 top-1.5">
        {asset.kind !== 'text' ? (
          <Chip
            role="button"
            tabIndex={0}
            size="micro"
            tone={asset.kind === 'logo' ? 'blue' : 'neutral'}
            className="cursor-pointer select-none"
            title={t('Click to switch between Image and Logo')}
            onClick={flipKind}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                flipKind();
              }
            }}
          >
            {kindLabel}
          </Chip>
        ) : (
          <Chip size="micro">{kindLabel}</Chip>
        )}
      </div>

      {/* Chip 512px — góc trên-phải. Chỉ ra đời ở bản trình duyệt, và phải ở lại: nó nói bản
          đang xem KHÔNG còn nền trong suốt, không phải một chi tiết trang trí. */}
      {probe.degraded ? (
        <div className="absolute right-1.5 top-1.5">
          <Chip
            size="micro"
            tone="amber"
            title={t('This dev build can only read a 512px JPEG copy through the engine — no transparency, not export sharpness. The desktop build reads the original file.')}
          >
            512px
          </Chip>
        </div>
      ) : null}

      {/* NÚT PHỤ — góc dưới-phải của ảnh, hiện khi rê chuột hoặc khi ô nhận tiêu điểm. */}
      <div className="pointer-events-none absolute inset-x-1.5 bottom-6 flex justify-end gap-0.5 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
        <IconButton
          aria-label={t('Edit tags')}
          title={asset.tags.length ? asset.tags.map((x) => `#${x}`).join(' ') : t('Edit tags')}
          variant="secondary"
          size="sm"
          className="size-6 [&>svg]:size-3"
          aria-pressed={editingTags}
          onClick={() => {
            setDraft(asset.tags.join(', '));
            setEditingTags((v) => !v);
          }}
        >
          <Tag />
        </IconButton>
        <IconButton
          aria-label={t('Remove from the library')}
          title={t('Remove from the library (the file on disk is not touched)')}
          variant="secondary"
          size="sm"
          className="size-6 [&>svg]:size-3"
          onClick={() => removeAsset(asset.id)}
        >
          <Trash2 />
        </IconButton>
      </div>

      {/* Ô đã gắn nhãn thì có một chấm ở góc dưới-trái — nhãn không còn chỗ để in ra chữ trong
          ô 90px, nhưng «có nhãn hay chưa» thì vẫn phải nhìn thấy mà không cần rê chuột. */}
      {asset.tags.length && !editingTags ? (
        <span
          aria-hidden="true"
          title={asset.tags.map((x) => `#${x}`).join(' ')}
          className="absolute bottom-6 left-1.5 size-1.5 rounded-full bg-brand-ink"
        />
      ) : null}

      {editingTags ? (
        <input
          autoFocus
          value={draft}
          placeholder={t('Tags, separated by commas')}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (!cancelTags.current) setAssetTags(asset.id, parseTags(draft));
            cancelTags.current = false;
            setEditingTags(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              cancelTags.current = true;
              e.currentTarget.blur();
            }
          }}
          className="mt-0.5 h-control-sm w-full rounded-control bg-sunken px-1.5 text-caption outline-none"
        />
      ) : null}
    </div>
  );
}

/**
 * KHỐI CHI TIẾT của một mục đang hỏng — rộng ngang, nằm DƯỚI lưới.
 *
 * Nó gánh nguyên lời hứa của C5 mà ô 90px không chở nổi: nói ra ĐƯỜNG DẪN CŨ, cho đường đi tìm
 * lại file, và nói thẳng rằng mục KHÔNG bị xoá hộ. Ba trạng thái vẫn là ba câu KHÁC NHAU —
 * gộp chúng lại là nói dối:
 *   · mất file   → khối đỏ, đường dẫn cũ, «Tìm lại…» + «Kiểm lại». Mục ở nguyên đó.
 *   · chưa hỏi được (engine chưa chạy, chỉ ở bản trình duyệt) → khối vàng, KHÔNG dùng chữ
 *     «mất»: ta không biết gì cả, và nói bừa là bắt người dùng đi tìm một file vẫn nằm yên.
 */
function AssetTrouble({
  asset,
  onError,
  onClose,
}: {
  asset: FileAsset;
  onError: (msg: string | null) => void;
  onClose: () => void;
}): React.ReactElement | null {
  const t = useT();
  const probe = useAssetProbe(asset.path);
  const missing = probe.health === 'missing';
  const offline = probe.health === 'offline';
  if (!missing && !offline) return null;

  const relink = async () => {
    onError(null);
    // KHÔNG await gì trước lời gọi này — hộp thoại của trình duyệt chỉ mở được khi còn trong
    // cử chỉ click (xem `pickDesignImage`).
    const picked = await pickDesignImage();
    if (!picked) return;
    try {
      relinkAsset(asset.id, await ensurePath(picked), picked.aspect);
      onClose();
    } catch (cause) {
      onError(errText(cause));
    }
  };

  return (
    <div className={cn('rounded-control px-2 py-1.5', missing ? 'bg-danger-tint' : 'bg-warn-tint')}>
      <div className={cn('flex items-start gap-1.5 text-body', missing ? 'text-ink' : 'text-warn-ink')}>
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <span>
          {missing
            ? `${asset.name} — ${t('File not found — it was renamed, moved or deleted')}`
            : `${asset.name} — ${t('Could not check this file — the engine did not answer. The file may well be fine.')}`}
        </span>
      </div>
      <div className="mt-1 break-all text-caption text-ink-soft" title={asset.path}>
        {asset.path}
      </div>
      {offline && probe.detail ? <div className="mt-1 text-caption text-ink-mute">{probe.detail}</div> : null}
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {missing ? (
          <Button size="sm" variant="secondary" onClick={() => void relink()}>
            <FolderSearch className="size-4" /> {t('Locate the file…')}
          </Button>
        ) : null}
        <Button size="sm" variant={missing ? 'ghost' : 'secondary'} onClick={() => checkAsset(asset.path, true)}>
          <RefreshCw className="size-4" /> {t('Check again')}
        </Button>
      </div>
      {missing ? (
        <p className="mt-1 text-caption text-ink-mute">
          {t('This entry stays in the library until you delete it — nothing is removed for you.')}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Khu «Thư viện asset» của panel — thêm · lọc · tìm · dùng lại.
 *
 * 01/08 — Đại ca: «asset library chuyển xuống thành session cuối cùng trong panel, khi nào cần
 * thì mở ra lấy». Nên khu này TỰ VẼ tiêu đề của mình (một nút gập, không phải `SectionLabel`
 * tĩnh) và mặc định ĐÓNG. Lý do nó phải đóng: đây là khu duy nhất trong panel không phục vụ
 * tấm ảnh đang mở — nó là cái tủ, mở ra khi cần lấy đồ. Mở sẵn thì mọi lần cuộn xuống Layer
 * Manager đều phải lướt qua một cái kho.
 *
 * KÉO-THẢ VẪN CHẠY KHI ĐANG ĐÓNG: rê file qua tiêu đề là khu tự mở ra rồi nhận thả. Nếu không,
 * gập lại đồng nghĩa với mất đường thêm nhanh nhất, và người dùng không có cách nào đoán được
 * là mình phải bấm mở trước.
 */
function AssetLibrarySection({
  photoId,
  frameW,
  frameH,
  selected,
}: {
  photoId: string;
  frameW: number;
  frameH: number;
  selected: DesignLayer | null;
}): React.ReactElement {
  const t = useT();
  const addLayer = useDesignStore((s) => s.addLayer);
  const all = useAssets();

  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [tags, setTags] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [dropOver, setDropOver] = React.useState(false);
  /* Mục đang mở khối «file hỏng» rộng ngang dưới lưới. Một mục một lúc: hai khối đỏ chồng nhau
     dưới một cái lưới là đọc không ra cái nào nói về ô nào. */
  const [troubleId, setTroubleId] = React.useState<string | null>(null);

  const counts = tagCounts(all);
  const shown = sortAssets(matchAssets(all, { query, tags }));

  /* Nhãn đang lọc cũng là nhãn GẮN SẴN cho mục vừa thêm: đang lọc "cưới" mà kéo thêm ba cái
     logo vào thì gần như chắc chắn chúng cũng thuộc "cưới". Tiết kiệm đúng cái thao tác mà
     người dùng sẽ phải làm ngay sau đó. */
  const presetTags = tags;

  const addFromDisk = async (kind: 'logo' | 'image') => {
    setError(null);
    const picked = await pickDesignImage();
    if (!picked) return;
    setBusy(true);
    try {
      addFileAsset({
        kind,
        path: await ensurePath(picked),
        aspect: picked.aspect,
        name: picked.name,
        tags: presetTags,
      });
    } catch (cause) {
      setError(errText(cause));
    } finally {
      setBusy(false);
    }
  };

  const addDropped = async (files: File[]) => {
    const good = files.filter(isAssetFile);
    if (!good.length) {
      setError(t('Drop a PNG, JPG, WEBP or SVG file'));
      return;
    }
    setBusy(true);
    try {
      for (const file of good) {
        const picked = await fromFile(file);
        addFileAsset({
          kind: 'image',
          path: await ensurePath(picked),
          aspect: picked.aspect,
          name: picked.name,
          tags: presetTags,
        });
      }
    } catch (cause) {
      setError(errText(cause));
    } finally {
      setBusy(false);
    }
  };

  /* Cùng việc `addDropped` làm, cho bản CÀI — nơi cú thả về dưới dạng đường dẫn thật (20/08,
     xem `lib/dropRouter.ts`). Ngắn hơn hẳn vì đúng cái tốn kém nhất đã biến mất: không phải
     `ensurePath`, tức không phải đẩy nội dung ảnh qua `POST /import` chỉ để lấy về một đường
     dẫn mà hệ điều hành vốn đã đưa sang. Đúng tinh thần C5 (kho TRỎ tới file gốc, không copy).
     `noteOrigin` vẫn phải gọi tay: `fromFile`/`pickDesignImage` tự ghi sổ src→file gốc, đường
     này không đi qua hai hàm đó, mà thiếu sổ là nút «cất layer đang chọn vào kho» mờ đi vô cớ. */
  const addDroppedPaths = async (paths: string[]) => {
    const good = paths.filter((p) => {
      const lower = baseName(p).toLowerCase();
      return ASSET_EXTENSIONS.some((e) => lower.endsWith(`.${e}`));
    });
    if (!good.length) {
      setError(t('Drop a PNG, JPG, WEBP or SVG file'));
      return;
    }
    setBusy(true);
    try {
      const { convertFileSrc } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
      for (const path of good) {
        const src = convertFileSrc(path);
        const aspect = await measureAspect(src);
        const name = baseName(path);
        noteOrigin({ path, file: null, src, aspect, name });
        addFileAsset({ kind: 'image', path, aspect, name, tags: presetTags });
      }
    } catch (cause) {
      setError(errText(cause));
    } finally {
      setBusy(false);
    }
  };

  /* ── THÊM TỪ LAYER ĐANG CHỌN ────────────────────────────────────────────────────────────
     Chữ thì cất thẳng ảnh chụp layer. Ảnh/logo thì phải biết nó ĐẾN TỪ FILE NÀO — `originFor`
     tra sổ của phiên (xem `assetLibrary.ts`). Tra không ra là ca THẬT chứ không phải lỗi:
     layer vừa qua «Tách nền» mang một objectURL do app tự dựng, phía sau không có file nào.
     Lúc đó nút phải MỜ kèm lý do, tuyệt đối không lặng lẽ nhét một đường dẫn bịa vào kho. */
  const origin = selected && (selected.kind === 'image' || selected.kind === 'logo') ? originFor(selected.src) : null;
  const addable = !!selected && (selected.kind === 'text' || !!origin);
  const addTitle = !selected
    ? t('Select a layer first')
    : addable
      ? t('Save the selected layer in the library')
      : selected.kind === 'image' || selected.kind === 'logo'
        ? t('This layer no longer points at a file on disk — use «Add image…» to point at the original file')
        : t('Only text, image and logo layers go into the library');

  const addSelected = async () => {
    setError(null);
    if (!selected) return;
    if (selected.kind === 'text') {
      addTextAsset(selected, selected.content.slice(0, 24) || selected.name, presetTags);
      return;
    }
    if (!origin || (selected.kind !== 'image' && selected.kind !== 'logo')) return;
    setBusy(true);
    try {
      addFileAsset({
        kind: selected.kind,
        path: await ensurePath(origin),
        aspect: origin.aspect,
        name: origin.name || baseName(origin.path ?? ''),
        tags: presetTags,
      });
    } catch (cause) {
      setError(errText(cause));
    } finally {
      setBusy(false);
    }
  };

  const insert = (a: Asset) => {
    setError(null);
    if (a.kind === 'text') {
      addLayer(photoId, textAssetLayer(a));
      markUsed(a.id);
      return;
    }
    const file = a as FileAsset;
    setBusy(true);
    void assetLayerSrc(file)
      .then(({ src }) => {
        addLayer(
          photoId,
          file.kind === 'logo'
            ? { ...makeLogo(src, file.aspect, frameW, frameH), name: file.name }
            : { ...makeImage(src, file.aspect), name: file.name },
        );
        markUsed(file.id);
      })
      .catch((cause: unknown) => setError(errText(cause)))
      .finally(() => setBusy(false));
  };

  /* VÙNG THẢ «design-overlay». Đăng ký một lần rồi gọi qua ref chứ không đưa `addDropped*` vào
     deps: hai hàm đó dựng lại mỗi lượt render (chúng đọc `presetTags`, `t`, …), nên để vào deps
     là gỡ-đăng-ký-rồi-đăng-ký-lại mỗi lượt render — và giữa hai nhịp đó có một khoảnh khắc
     vùng này không tồn tại với router. */
  const onDropRef = React.useRef<(p: DropPayload) => void>(() => {});
  onDropRef.current = ({ paths, files }) => {
    setError(null);
    if (paths.length) {
      const psds = paths.filter((p) => isPsdFile(p));
      const rest = paths.filter((p) => !isPsdFile(p));
      if (psds.length) void (async () => { for (const p of psds) await nhapPsdVaoDuAn(p, t); })();
      if (rest.length) void addDroppedPaths(rest);
    } else if (files.length) {
      const psds = files.filter((f) => isPsdFile(f.name));
      const rest = files.filter((f) => !isPsdFile(f.name));
      if (psds.length) void (async () => { for (const f of psds) await nhapPsdVaoDuAn(f, t); })();
      if (rest.length) void addDropped(rest);
    }
  };
  React.useEffect(
    () =>
      registerDropZone('design-overlay', {
        onHover: (over) => {
          setDropOver(over);
          // Rê file qua cái tủ đang đóng là MỞ nó ra — xem khối chú thích đầu component.
          if (over) setOpen(true);
        },
        onDrop: (payload) => onDropRef.current(payload),
      }),
    [],
  );

  const trouble = troubleId ? all.find((a) => a.id === troubleId) : null;

  return (
    <div
      /* Mốc hit-test của router (`lib/dropRouter.ts`). Trên bản cài wry nuốt cú kéo trước cả khi
         WKWebView thấy, nên bốn handler HTML5 cũ ở đây là mã chết trên chính bản mà người dùng
         chạy — thuộc tính này thay chúng, và cùng một dòng phục vụ cả bản web. */
      data-drop-zone="design-overlay"
      className={cn(
        'flex flex-col gap-1.5 rounded-control',
        dropOver && 'outline-2 outline-dashed outline-brand',
      )}
    >
      {/* TIÊU ĐỀ GẬP ĐƯỢC — cùng lớp chữ `SectionLabel` để panel vẫn đọc thành một khối, thêm
          mũi tên và số mục để lúc đóng vẫn biết trong tủ có gì. */}
      <button
        type="button"
        aria-expanded={open}
        title={open ? t('Fold the asset library away') : t('Open the asset library')}
        onClick={() => setOpen((v) => !v)}
        className="flex h-control-md items-center gap-1.5 rounded-control text-label text-ink-soft uppercase hover:text-ink"
      >
        {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        {t('Asset library')}
        {all.length ? (
          <Chip size="micro" tone="neutral">
            {all.length}
          </Chip>
        ) : null}
      </button>

      {open ? (
        <>
          <div className="flex flex-wrap items-center gap-1">
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void addFromDisk('image')}>
              <ImagePlus className="size-4" /> {t('Add image…')}
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void addFromDisk('logo')}>
              <Upload className="size-4" /> {t('Add logo…')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!addable || busy}
              title={addTitle}
              onClick={() => void addSelected()}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <PackagePlus className="size-4" />}
              {t('Add selected layer')}
            </Button>
          </div>
          <p className="text-caption text-ink-mute">
            {t('The library stores the PATH to the original file, never a copy — drop files here to add them.')}
          </p>

          {error ? <p className="text-caption text-warn-ink">{error}</p> : null}

          {all.length ? (
            <>
              <div className="flex h-control-sm items-center gap-1.5 rounded-control bg-sunken px-2">
                <Search className="size-3.5 shrink-0 text-ink-mute" aria-hidden="true" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('Search by name or tag')}
                  aria-label={t('Search by name or tag')}
                  className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-ink-mute"
                />
              </div>

              {counts.length ? (
                <div className="flex flex-wrap items-center gap-1">
                  <Chip
                    role="button"
                    tabIndex={0}
                    size="micro"
                    tone={tags.length ? 'neutral' : 'blue'}
                    className="cursor-pointer select-none"
                    title={t('Show every asset')}
                    onClick={() => setTags([])}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setTags([]);
                      }
                    }}
                  >
                    {t('All')}
                  </Chip>
                  {counts.map(({ tag, count }) => {
                    const on = tags.some((x) => x.toLowerCase() === tag.toLowerCase());
                    const toggle = () =>
                      setTags((prev) =>
                        on ? prev.filter((x) => x.toLowerCase() !== tag.toLowerCase()) : [...prev, tag],
                      );
                    return (
                      <Chip
                        key={tag.toLowerCase()}
                        role="button"
                        tabIndex={0}
                        size="micro"
                        tone={on ? 'blue' : 'neutral'}
                        className="cursor-pointer select-none"
                        /* Nhiều nhãn = phép VÀ (thu hẹp) — nói ra vì phép HOẶC cũng hợp lý ngang
                           và người dùng không đoán được ta chọn cái nào. */
                        title={t('{tag} — {count} in the library. Picking several tags narrows down.', {
                          tag,
                          count,
                        })}
                        onClick={toggle}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggle();
                          }
                        }}
                      >
                        {tag} {count}
                      </Chip>
                    );
                  })}
                </div>
              ) : null}

              {/* LƯỚI 3 CỘT — lệnh 01/08. `overflow-y-auto` giữ kho không đẩy Layer Manager đi
                  mất khi có vài chục mục; `pr-0.5` chừa chỗ cho thanh cuộn khỏi đè lên nút góc. */}
              {shown.length ? (
                <div className="grid max-h-[300px] grid-cols-3 gap-1.5 overflow-y-auto pr-0.5">
                  {shown.map((a) => (
                    <AssetCard key={a.id} asset={a} busy={busy} onInsert={insert} onTrouble={setTroubleId} />
                  ))}
                </div>
              ) : (
                <p className="text-caption text-ink-soft">{t('Nothing matches that filter.')}</p>
              )}

              {/* Chi tiết một mục hỏng — rộng ngang, không nhét vừa ô 90px của lưới. */}
              {trouble && trouble.kind !== 'text' ? (
                <AssetTrouble asset={trouble} onError={setError} onClose={() => setTroubleId(null)} />
              ) : null}
            </>
          ) : (
            <p className="text-caption text-ink-soft">
              {t('The library is empty — add a logo, an image or the selected text layer to reuse it on other photos.')}
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

/* `LayerThumb` (ảnh mẫu của hàng layer) dời sang `DesignLayers.tsx` cùng danh sách (LAYER-PRO). */

/** Sáu nút align theo KHUNG ảnh — mép/tâm hai trục, thứ tự đọc trái→phải như Photoshop. */
const ALIGN_ACTIONS = [
  { k: 'left', label: 'Align to the left edge', icon: <AlignStartVertical /> },
  { k: 'hmid', label: 'Center horizontally', icon: <AlignCenterVertical /> },
  { k: 'right', label: 'Align to the right edge', icon: <AlignEndVertical /> },
  { k: 'top', label: 'Align to the top edge', icon: <AlignStartHorizontal /> },
  { k: 'vmid', label: 'Center vertically', icon: <AlignCenterHorizontal /> },
  { k: 'bottom', label: 'Align to the bottom edge', icon: <AlignEndHorizontal /> },
] as const;
type AlignKey = (typeof ALIGN_ACTIONS)[number]['k'];

/**
 * HAI PROP DUY NHẤT CỦA PANEL NÀY, và chúng chỉ sống ở MÀN RỖNG (chưa mở ảnh) — R-16 · 08/09.
 * Tuỳ chọn + `= {}` ở destructure là CỐ Ý: `PANELS` bên `retouch/panels.tsx` là bảng tra một kiểu chung
 * (prop bắt buộc ⇒ tsc đỏ), và mọi chỗ đang mount `<DesignPanel />` trần (gate, đối chứng âm)
 * phải còn chạy được — thiếu dây thì màn rỗng lui về đúng câu chữ cũ, không nổ.
 */
export function DesignPanel({ onPickPhotos, onStartBlank }: {
  onPickPhotos?: () => void;
  onStartBlank?: () => void;
} = {}): React.ReactElement {
  const t = useT();
  const photoId = useStore((s) => s.photoId);
  const photoIds = useStore((s) => s.photoIds);
  const photos = useStore((s) => s.photos);

  /* Công tắc hít vào đường gióng — KHÔNG nằm trong `useDesignStore`: nó là thói quen của MÁY,
     không phải thuộc tính của tấm ảnh. Xem khối đầu `lib/designSnap.ts`. */
  const snapOn = useSnapOn();

  const docs = useDesignStore((s) => s.docs);
  const selectedId = useDesignStore((s) => s.selectedId);
  const selectedIds = useDesignStore((s) => s.selectedIds);
  const showDesign = useDesignStore((s) => s.showDesign);
  const clipboard = useDesignStore((s) => s.clipboard);
  const frame = useDesignStore((s) => s.frame);
  const measured = useDesignStore((s) => s.measured);
  const select = useDesignStore((s) => s.select);
  const toggleShowDesign = useDesignStore((s) => s.toggleShowDesign);
  const addLayer = useDesignStore((s) => s.addLayer);
  const updateLayer = useDesignStore((s) => s.updateLayer);
  const removeLayer = useDesignStore((s) => s.removeLayer);
  const nudgeLayer = useDesignStore((s) => s.nudgeLayer);
  const distribute = useDesignStore((s) => s.distribute);
  const cropLayerId = useDesignStore((s) => s.cropLayerId);
  const setCropLayer = useDesignStore((s) => s.setCropLayer);
  const brush = useDesignStore((s) => s.brush);
  const setBrush = useDesignStore((s) => s.setBrush);
  const clearStrokes = useDesignStore((s) => s.clearStrokes);
  /* HOÀN TÁC CHUNG (HM-KT-15): nút Hoàn tác/Làm lại của cọ đi đúng ngăn xếp của nút trên Header —
     một nét là một bước trong đó, nên «lùi nét vừa vẽ» và «lùi bước vừa làm» là một. */
  const canUndo = useStore(selectCanUndo);
  const canRedo = useStore(selectCanRedo);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const copyDoc = useDesignStore((s) => s.copyDoc);
  const pasteDoc = useDesignStore((s) => s.pasteDoc);
  const applyToAll = useDesignStore((s) => s.applyToAll);
  const pushToast = useStore((s) => s.pushToast);

  const [picker, setPicker] = React.useState<'shape' | 'emoji' | null>(null);
  /* Đổi tên layer tại chỗ (nhấp đúp) sống cùng danh sách trong `DesignLayers.tsx` (LAYER-PRO). */
  /** Lời lỗi của hai nút chèn ảnh/logo — hộp thoại huỷ thì im, hỏng thật thì phải hiện chữ. */
  const [pickError, setPickError] = React.useState<string | null>(null);
  /** «Canh theo» (BIEN-DOI) — Photoshop «Align To». Trạng thái công cụ của phiên, mặc định = luật 05/09. */
  const [mocCanh, setMocCanh] = React.useState<MocCanh>('vungchon');
  /** Đang nhúng asset + đóng gói file dự án — nút Lưu tự khoá để một cú bấm đúp không ra hai file. */
  const [savingProject, setSavingProject] = React.useState(false);

  const doc = docOf(docs, photoId);
  const selected = doc.layers.find((l) => l.id === selectedId) ?? null;

  /* ── LƯU FILE DỰ ÁN (.retouchdesign) — chỉ tài liệu CANVAS có nút này. ──────────────────────
     Ảnh thường không có: khổ + nền của nó nằm trong chính file ảnh trên đĩa, còn design của nó
     đã có copy/paste + «Áp cho mọi ảnh» lo; file dự án tồn tại cho đúng cái thứ KHÔNG có file
     gốc nào giữ hộ — một canvas dựng tay đang làm dở. Mở lại bằng «Mở ảnh» hoặc kéo-thả. */
  const canvasSpec = (photoId ? photos[photoId] : null)?.canvas ?? null;
  const saveProject = async () => {
    if (!canvasSpec) return;
    setSavingProject(true);
    try {
      await saveProjectFile(canvasSpec, doc);
      // Chữ tiếng Anh làm khoá — ToastViewport dịch lúc render, cùng đường mọi toast của store.
      pushToast('ok', 'Project file saved — check your downloads folder.');
    } catch (e) {
      pushToast('error', e instanceof Error ? e.message : String(e));
    } finally {
      setSavingProject(false);
    }
  };

  const logos = doc.layers.filter((l): l is LogoLayer => l.kind === 'logo');
  /* Layer Manager CHỈ quản layer thường — logo sống ở khu Brand Logo và luôn vẽ trên cùng
     (feedback vòng 1: "Logo là riêng, ko cần add vào layer"). `DesignLayers` tự lọc. */

  /* Hàng hiển thị + kéo-thả của danh sách layer dời sang `DesignLayers.tsx` (LAYER-PRO) —
     cây thư mục lồng nhau, mọi phép đổi cấu trúc đi qua `lib/designCay.ts`. */

  /* ── ⌘Z / ⇧⌘Z (HM-KT-15) ─────────────────────────────────────────────────────────────
     Trước đây panel này nghe ⌘Z RIÊNG hai lần: một cho nhật ký nét (khi cầm cọ), một cho ngăn xếp
     dán style (khi ngăn ấy còn bước) — còn ⌘Z ngoài hai ca đó đi lùi THAM SỐ ảnh, và kéo/xoá/sửa
     chữ một layer thì không lùi được gì. Nay mọi thao tác Thiết kế là một bước của ngăn xếp chung,
     nên ⌘Z chỉ có MỘT người nghe: `useShortcuts` (`retouch.undo`/`retouch.redo`, sổ phím chung).
     Cầm cọ cũng vậy — nét vừa vẽ là bước trên đỉnh. */

  /* ĐỔI THỨ TỰ LAYER BẰNG BÀN PHÍM — ⌘] lên, ⌘[ xuống, đúng phím của Photoshop.
     ============================================================================================
     Có từ 01/08 vì hai nút ▲▼ trong hàng layer đã bị bỏ theo lệnh Đại ca ("đã có drag & drop
     thì ko cần nút mũi tên nữa"). Bỏ nút mà không để lại gì thì người dùng bàn phím MẤT HẲN
     đường đổi thứ tự — kéo thả cần chuột. Đây là đường thay thế, và nó là phím quen tay sẵn.

     Chỉ chạy khi có layer đang chọn và con trỏ KHÔNG nằm trong ô nhập liệu: ⌘[ trong một ô text
     là lệnh của trình duyệt, cướp nó là làm hỏng một thứ đang đúng. */
  React.useEffect(() => {
    if (!photoId) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key !== '[' && e.key !== ']') return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const id = selectedIds[selectedIds.length - 1];
      if (!id) return;
      e.preventDefault();
      nudgeLayer(photoId, id, e.key === ']' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [photoId, selectedIds, nudgeLayer]);

  /* PHẦN PHÍM TẮT CÒN LẠI CỦA F2 (02/08) — mũi tên nudge 1px (Shift=10px) · ⌘J/⌘D nhân bản ·
     ⌘G gom nhóm · Delete/Backspace xoá · Esc bỏ chọn · V/T/U = về công cụ chọn/thêm chữ/thêm shape.
     ============================================================================================
     Cùng các cửa chặn với hai effect phím ở trên, cộng thêm hai cửa của phím TRẦN:
       · panel chỉ mount khi tab Thiết kế đang mở — nghe ở đây tự động đúng phạm vi tab;
       · đang gõ trong ô nhập / vùng sửa chữ thì nhả hết — Delete ở đó là xoá KÝ TỰ, không phải
         xoá layer, và V/T/U là chữ người ta đang gõ;
       · IME tiếng Việt đang ghép vần (`isComposing`) thì nhả — gõ Telex ngoài ô nhập không được
         phép đẻ ra layer chữ mới;
       · hộp thoại modal đang mở thì nhả — cùng dấu hiệu `[role="dialog"][aria-modal]` mà
         useShortcuts đọc, phím thuộc về hộp thoại.
     Đọc doc/selection bằng `getState()` TẠI LÚC BẤM: giữ phím mũi tên là hàng chục cú nudge
     mỗi giây, re-bind listener theo từng cú là tự tạo việc cho GC không đổi lấy gì. */
  React.useEffect(() => {
    if (!photoId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const st = useDesignStore.getState();
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      /* ⌘J / ⌘D — nhân bản layer đang chọn. Không có gì chọn thì KHÔNG preventDefault:
         ⌘D là bookmark của trình duyệt, chỉ cướp phím khi cú bấm thật sự làm ra điều gì. */
      if (mod && !e.shiftKey && !e.altKey && (key === 'j' || key === 'd')) {
        if (e.repeat || !st.selectedIds.length) return;
        e.preventDefault();
        st.duplicateSelected(photoId);
        return;
      }
      /* ⌘⇧G — RÃ thư mục chứa layer chính (LAYER-PRO, «Ungroup Layers» của Photoshop). */
      if (mod && e.shiftKey && !e.altKey && key === 'g') {
        const doc = st.docs[photoId];
        const l = doc?.layers.find((x) => x.id === st.selectedId);
        if (e.repeat || !l?.groupId) return;
        e.preventDefault();
        st.ungroup(photoId, l.groupId);
        return;
      }
      /* ⌘G — gom thư mục (store tự lọc logo). Từ LAYER-PRO gom được cả MỘT layer, như Photoshop;
         tên thư mục đặt ở đây vì chỉ panel có `t()`. */
      if (mod && !e.shiftKey && !e.altKey && key === 'g') {
        if (e.repeat || st.selectedIds.length < 1) return;
        e.preventDefault();
        st.groupSelected(photoId, t('Group {n}', { n: (st.docs[photoId]?.groups?.length ?? 0) + 1 }));
        return;
      }
      /* ⌘⇧] / ⌘⇧[ — lên ĐỈNH / xuống ĐÁY trong thư mục đang chứa (Bring to Front / Send to Back).
         Đọc `code` chứ không `key`: có Shift thì `key` thành «}»/«{» và đổi theo bố cục bàn phím. */
      if (mod && e.shiftKey && !e.altKey && (e.code === 'BracketRight' || e.code === 'BracketLeft')) {
        if (!st.selectedId) return;
        e.preventDefault();
        st.sendToEdge(photoId, st.selectedId, e.code === 'BracketRight' ? 1 : -1);
        return;
      }
      /* ⌘/ — khoá tất cả / mở khoá các layer đang chọn (Photoshop). */
      if (mod && !e.shiftKey && !e.altKey && e.code === 'Slash') {
        const doc = st.docs[photoId];
        const chon = doc?.layers.filter((l) => st.selectedIds.includes(l.id) && l.kind !== 'logo') ?? [];
        const chinh = chon.find((l) => l.id === st.selectedId) ?? chon[0];
        if (e.repeat || !chinh) return;
        e.preventDefault();
        for (const l of chon) st.updateLayer(photoId, l.id, { locked: !chinh.locked });
        return;
      }
      /* ⌥] / ⌥[ — chọn layer ngay TRÊN / DƯỚI layer chính (theo thứ tự vẽ, bỏ logo), như Photoshop.
         `code` vì ⌥ trên macOS đổi `key` thành ký tự đặc biệt. */
      if (!mod && e.altKey && !e.shiftKey && (e.code === 'BracketRight' || e.code === 'BracketLeft')) {
        const thuong = (st.docs[photoId]?.layers ?? []).filter((l) => l.kind !== 'logo');
        if (!thuong.length) return;
        const i = thuong.findIndex((l) => l.id === st.selectedId);
        const j = i < 0 ? thuong.length - 1 : Math.min(thuong.length - 1, Math.max(0, i + (e.code === 'BracketRight' ? 1 : -1)));
        e.preventDefault();
        st.select(thuong[j].id);
        return;
      }
      if (mod || e.altKey) return; // từ đây xuống toàn phím TRẦN — có modifier là của người khác

      /* Mũi tên — dịch layer đang chọn 1px KHUNG mỗi cú bấm, Shift = 10px. Cho `repeat` chạy:
         giữ phím là trượt liên tục, đúng cảm giác nudge của Photoshop. Layer khoá đứng yên —
         cùng luật với kéo chuột trên overlay. */
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const doc = st.docs[photoId];
        const fr = st.frame;
        if (!doc || !fr || !st.selectedIds.length) return;
        const step = e.shiftKey ? 10 : 1;
        const px = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const py = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        // Khoá vị trí / khoá tất cả / thư mục khoá (LAYER-PRO) đều đứng yên.
        const moving = doc.layers.filter((l) => st.selectedIds.includes(l.id) && !khoaViTri(doc, l));
        if (!moving.length) return;
        e.preventDefault(); // mũi tên trần cuộn trang — để lọt là ảnh nhích kèm cả panel trôi
        for (const l of moving) {
          st.updateLayer(photoId, l.id, { dx: l.dx + px / fr.w, dy: l.dy + py / fr.h });
        }
        return;
      }
      /* Delete/Backspace — xoá MỌI layer đang chọn. Layer khoá được tha: khoá là lời hứa
         "đứng yên đấy", một cú phím lạc không được phép phá nó. */
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const doc = st.docs[photoId];
        if (!doc) return;
        const gone = doc.layers.filter((l) => st.selectedIds.includes(l.id) && !khoaTatCa(doc, l));
        if (!gone.length) return;
        e.preventDefault();
        for (const l of gone) st.removeLayer(photoId, l.id);
        return;
      }
      /* Esc — bỏ chọn (select(null) tự tắt luôn chế độ cắt tự do, xem store). Popover nào đang
         mở đã stopPropagation Escape của nó trước khi tới đây. */
      if (e.key === 'Escape') {
        /* `useShortcuts` (nghe trước) vừa BUÔNG CỌ bằng cú Esc này (R-08) — bỏ chọn là nấc sau. */
        if (e.defaultPrevented) return;
        /* BIEN-DOI: đang ở chế độ nghiêng/phối cảnh trên khung ⇒ Esc chỉ THOÁT chế độ (giữ chọn), như
           Photoshop «Enter/Esc» kết thúc phiên Transform. Nấc sau mới là bỏ chọn. */
        if (st.bienDoiVe) {
          e.preventDefault();
          st.setBienDoiVe(null);
          return;
        }
        if (!st.selectedIds.length && !st.cropLayerId) return;
        e.preventDefault();
        st.select(null);
        return;
      }
      if (e.repeat) return;
      /* V — về công cụ chọn/di chuyển (tắt chế độ vẽ), đúng nghĩa phím V của Photoshop.
         T/U — thêm layer chữ / shape chữ nhật, cùng đường `addLayer` với nút trên panel nên
         layer mới cũng tự được chọn ngay. */
      if (key === 'v') {
        if (st.brush.on) st.setBrush({ on: false });
        return;
      }
      if (key === 't') {
        e.preventDefault();
        st.addLayer(photoId, makeTextHopNen(photoId, t('Your headline')));
        return;
      }
      if (key === 'u') {
        e.preventDefault();
        st.addLayer(photoId, makeShape('rectangle'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [photoId, t]);

  /* Short edge of the EXPORTED image, to turn size % into px for the reader. `meta` may not be
     loaded yet — then the readout shows "—" instead of an invented number. */
  const meta = photoId ? photos[photoId]?.meta : null;
  const exportMin = meta ? Math.min(meta.width, meta.height) : null;

  /* Khung px do DesignOverlay công bố — cùng hệ toạ độ với những gì đang vẽ. Chưa có khung
     (ảnh chưa render) thì coi như vuông 1×1: mọi phép đặt vẫn ra offset hợp lệ, chỉ hơi
     lệch tỉ lệ, và sẽ tự đúng ngay lượt bấm sau khi khung xuất hiện. */
  const frameW = frame?.w ?? 1;
  const frameH = frame?.h ?? 1;

  if (!photoId) {
    /* MÀN RỖNG — LUAT-GIAO-DIEN §Q3: một câu nói bước tiếp theo + MỘT nút primary mở đúng cửa
       của app, và cửa ấy không bao giờ dẫn vào một hộp đang khoá. Trước 08/09 chỗ này chỉ có
       thẻ <p>: tab Thiết kế khi chưa mở ảnh là ngõ cụt DUY NHẤT của app — đọc xong câu chữ rồi
       không bấm được gì, phải mò sang khung xem mới ra.
       Hai cửa lấy Y HỆT màn rỗng của `Viewer` (Viewer.tsx ~1663-1673), không đẻ cửa thứ ba:
       «Chọn ảnh» primary + «Tạo mới từ đầu» là popover secondary.
       `placement="down"` ÉP mở XUỐNG chứ không để `auto` tự đo: cụm này nằm ĐẦU cột panel
       `[data-cuon-mo]` (RetouchWorkspace.tsx) — một cột `overflow-y-auto`, mà phép đo của StartPopover chỉ
       biết `window.innerHeight`, không biết mép cột cuộn, nên `auto` ở đây dễ lật lên rồi bị
       chính cột xén. Đứng đầu cột thì bên dưới luôn dư chỗ.
       KHÔNG truyền `onCollage`: `StartPopover` tự cho mục Collage `disabled` kèm title «sắp có»
       khi thiếu handler — mở khoá nó ở đây là mở rộng ngoài R-16, để lệnh riêng.
       `data-thietke-trong` là móc cho cổng UX-15: `co-day` = App đã nối dây, `chua-day` = panel
       mount trần. Không có móc này thì cổng không phân biệt được nút của panel với nút cùng
       nhãn «Chọn ảnh» đang hiện bên khung xem. */
    return (
      <div
        data-thietke-trong={onPickPhotos ? 'co-day' : 'chua-day'}
        className="flex flex-col gap-3"
      >
        <p className="text-body text-ink-soft">{t('Open a photo to start designing.')}</p>
        <div className="flex flex-wrap items-center gap-2">
          {onPickPhotos ? (
            <Button variant="primary" onClick={onPickPhotos}>
              {t('Choose Photos')}
            </Button>
          ) : null}
          <StartPopover onBlankCanvas={onStartBlank} placement="down" />
          {/* HM-RT-36: mẫu album/thiệp PSD mở thẳng thành canvas — không cần mở ảnh trước. */}
          <NutNhapPsd />
        </div>
      </div>
    );
  }

  const set: SetLayer = (id, patch) => updateLayer(photoId, id, patch);

  /* ── CHÈN MỘT ẢNH / LOGO TỪ ĐĨA ──────────────────────────────────────────────────────────
     ĐỔI SO VỚI BẢN TRƯỚC, CỐ Ý (01/08 · C5). Bản cũ dùng `<input type="file">` ở CẢ HAI môi
     trường: trình duyệt giấu đường dẫn, mà bản desktop cũng đi cùng đường đó nên nó cũng chỉ
     có một `File` — tức app không bao giờ biết cái logo Đại ca vừa chèn nằm ở file nào. Với
     thư viện asset «trỏ file gốc», đó là điểm chết: nút «Thêm layer đang chọn vào kho» sẽ
     không có gì để trỏ tới.

     `pickDesignImage()` đi hộp thoại HỆ THỐNG của Tauri ở bản desktop (trả thẳng đường dẫn
     tuyệt đối, và ảnh vẽ bằng `asset://` là ĐỦ ĐỘ PHÂN GIẢI file gốc thay vì một bản blob
     trong RAM), còn bản trình duyệt vẫn là `<input type="file">` như cũ. Hành vi thấy được
     của hai nút không đổi: bấm → chọn file → layer hiện ra.

     Huỷ hộp thoại trả `null` và IM LẶNG — đổi ý không phải là lỗi. Hỏng thật (file không giải
     mã được) thì hiện chữ ngay dưới hàng nút. */
  const addImageLayer = async (kind: 'logo' | 'image') => {
    setPickError(null);
    // KHÔNG được `await` gì trước lời gọi này — xem ghi chú ở `pickDesignImage`.
    try {
      const picked = await pickDesignImage();
      if (!picked) return;
      addLayer(
        photoId,
        kind === 'logo'
          ? makeLogo(picked.src, picked.aspect, frameW, frameH)
          : makeImage(picked.src, picked.aspect),
      );
    } catch (cause) {
      setPickError(errText(cause));
    }
  };

  /* ── ALIGN — MỐC LÀ VÙNG CHỌN, KHÔNG PHẢI MỘT LAYER (vá 05/09) ────────────────────────────
     Đại ca: «chọn nhiều lớp rồi Align thì các lớp KHÔNG được canh cùng nhau; hiện chỉ dời lớp
     chọn SAU CÙNG so với toàn khung». Đúng: bản trước chỉ đọc `selected` (layer tiêu điểm) và
     mốc luôn là khung ảnh, nên năm layer kia đứng im còn layer thứ sáu dán vào mép ảnh.

     Nay đúng nhịp Photoshop, và HAI mốc chứ không một — cùng cách Photoshop đổi «Align To»:
       · MỘT layer đang chọn  → mốc là KHUNG ẢNH (align-to-canvas cũ, không mất chức năng nào);
       · TỪ HAI layer trở lên → mốc là BIÊN CỦA VÙNG CHỌN, và MỌI layer trong vùng chọn cùng dời.
     Hộp lấy y như cũ: text/emoji dùng số đo DOM (ôm sát chữ), còn lại hộp hình học; vị trí quy
     về (anchor, dx, dy) qua `placeAt` để đổi crop vẫn giữ nghĩa.

     LAYER BỊ CẮT ĐI THEO NỀN CỦA NÓ. Canh một shape mà cái ảnh clip vào nó đứng im là ảnh trượt
     ra khỏi mặt nạ của chính nó — đúng lỗi vòng 4 · A.1 mà `moveSetOf` đã chữa cho cú KÉO; ở đây
     cùng luật ấy, chỉ khác là bù đúng một véc-tơ dời. Layer con nào cũng đang được chọn thì nó
     tự có mốc riêng, không bù hai lần. */
  const alignEligible = (l: DesignLayer) =>
    hienThat(doc, l) && !khoaViTri(doc, l) && l.kind !== 'paint' && !(l.kind === 'logo' && l.watermark);
  const alignTargets = doc.layers.filter((l) => selectedIds.includes(l.id) && alignEligible(l));

  const alignSelected = (k: AlignKey) => {
    if (!frame || !alignTargets.length) return;
    const hopCua = (l: DesignLayer) => {
      const geo = layerBoxPx(l, frameW, frameH);
      const m = l.kind === 'text' || l.kind === 'emoji' ? measured[l.id] : undefined;
      const c = layerCenter(l, frameW, frameH);
      return { l, id: l.id, w: m?.w ?? geo.w, h: m?.h ?? geo.h, cx: c.cx, cy: c.cy };
    };
    const items = alignTargets.map(hopCua);
    /* BIEN-DOI: toán canh dời về `designBienDoi.canhHop` (hàm thuần, gate jsdom hỏi thẳng) + mốc «Canh
       theo» (vùng chọn / khung ảnh). Mốc mặc định «vùng chọn» ≡ luật 05/09 từng số. */
    const moi = canhHop(items, k, mocCanh, frameW, frameH);
    const dangChon = new Set(alignTargets.map((l) => l.id));
    for (const it of items) {
      const dich = moi.get(it.id);
      if (!dich) continue;
      const cx = dich.x;
      const cy = dich.y;
      const ddx = cx - it.cx;
      const ddy = cy - it.cy;
      if (ddx === 0 && ddy === 0) continue;
      set(it.l.id, placeAt(cx, cy, frameW, frameH));
      for (const con of doc.layers) {
        if (!con.clipped || dangChon.has(con.id) || con.kind === 'paint' || khoaCung(doc, con)) continue;
        if (clipBaseOf(doc.layers, con.id)?.id !== it.l.id) continue;
        const cc = layerCenter(con, frameW, frameH);
        set(con.id, placeAt(cc.cx + ddx, cc.cy + ddy, frameW, frameH));
      }
    }
  };
  /* Layer VẼ đứng ngoài align cùng lý do với watermark: nó ghim vào khung, `dx/dy` của nó không
     vẽ ra một pixel nào (xem PaintLayer trong design.ts) — sáu nút align sẽ là sáu nút chết.
     Điều kiện mờ soi ĐÚNG bộ lọc mà lệnh dùng, để nút không bao giờ bấm-mà-không-thấy-gì. */
  const alignDisabled = !frame || alignTargets.length === 0;

  /* ── DISTRIBUTE — dimmed when there is nothing to distribute:
     ≥3 SELECTED layers distribute the selection; fewer, and the store falls back to EVERY
     visible layer (so the button works before any multi-select). The dim condition mirrors the
     store's filter exactly, so the button never does nothing visible when pressed. ─────────── */
  const distEligible = doc.layers.filter(
    (l) => hienThat(doc, l) && !khoaViTri(doc, l) && !(l.kind === 'logo' && l.watermark) && l.kind !== 'paint',
  );
  const distChosen = distEligible.filter((l) => selectedIds.includes(l.id));
  const canDistribute = !!frame && (distChosen.length >= 3 || distEligible.length >= 3);
  const distributeTitle = t(
    'Needs 3 or more layers — Cmd/Shift-click in the list to select several; with fewer selected it spreads every visible layer',
  );

  /* ── LOGO: neo + lề + size, cả ba phải giữ ĐÚNG lề mép (feedback "padding ở các góc chưa
     đc"). "Đứng ở neo chuẩn" = offset hiện tại khớp công thức lề — sai số 0.002 khung là
     dưới 1px ở mọi cỡ preview, đủ chặt để kéo-tay-tự-do không bị nhận nhầm. ─────────────── */
  const logoAtStandard = (logo: LogoLayer) => {
    const p = logoPlacement(logo.anchor, logo.pad, logo.size, logo.aspect, frameW, frameH);
    return Math.abs(p.dx - logo.dx) < 0.002 && Math.abs(p.dy - logo.dy) < 0.002;
  };
  const placeLogoAt = (logo: LogoLayer, anchor: AnchorId) =>
    set(logo.id, logoPlacement(anchor, logo.pad, logo.size, logo.aspect, frameW, frameH));
  const setLogoPad = (logo: LogoLayer, pad: number) =>
    set(logo.id, {
      pad,
      // Logo đang đứng đúng neo chuẩn thì lề mới áp NGAY — kéo slider thấy logo chạy theo.
      ...(logoAtStandard(logo) ? logoPlacement(logo.anchor, pad, logo.size, logo.aspect, frameW, frameH) : null),
    });
  const setLogoSize = (logo: LogoLayer, size: number) =>
    set(logo.id, {
      size,
      // Đổi size ở neo chuẩn cũng giữ lề: to lên là lùi vào, không phải tràn ra mép.
      ...(logoAtStandard(logo) ? logoPlacement(logo.anchor, logo.pad, size, logo.aspect, frameW, frameH) : null),
    });

  return (
    <div className="flex flex-col gap-2">
      {/* HM-RT-36: hộp báo cáo chuyển đổi của lượt nhập PSD vừa xong (store ngoài React — sống qua lượt đổi tài liệu). */}
      <HopBaoCaoPsd />
      {/* No «DEMO» banner: the Design tab is complete — export, asset library and shared undo are
          all wired (see the header of `lib/design.ts`). */}

      {/* ════ 1 · THÊM LAYER — THANH CÔNG CỤ CHÍNH CỦA TAB, ĐỨNG ĐẦU PANEL ═══════════════════
              Lệnh 01/08 của Đại ca, nguyên văn: «thanh công cụ add lớp layer text, hình, bursh
              gì đó, chỗ đó cần làm nổi bật lên» — và ngay sau đó: «ko cần thêm nhãn chữ vào
              icon». Trước bản này cụm nút nằm giữa panel, 5 nút ghost 32px, không nền, không
              viền: nhìn hệt hàng align ở Layer Manager, trong khi nó là thứ người dùng bấm
              ĐẦU TIÊN mỗi lần vào tab.

              BỐN ĐÒN BẨY ĐƯỢC PHÉP DÙNG, và chỉ bốn:
                · lên đầu panel (thứ bấm trước thì đứng trước)
                · nút 40px thay 32px, glyph 20px thay 16px
                · cả cụm thành MỘT KHỐI có nền `sunken` + viền hairline, tách hẳn khỏi nền panel
                · giãn `justify-between` — 5 nút trải rộng cả khối thay vì dồn một góc

              HAI THỨ BỊ CẤM, và lý do:
                · KHÔNG nhãn chữ dưới icon — Đại ca nói thẳng. Tên vẫn còn nguyên ở `title` +
                  `aria-label`, nên tooltip và trình đọc màn hình không mất gì.
                · KHÔNG tô màu thương hiệu lên nút. Trong app này màu nhấn = TRẠNG THÁI ĐANG
                  BẬT (xem `ToggleIconButton`); bôi nó lên một nút luôn-đứng-đó là dạy sai cả
                  quy ước đọc màu. Hai nút shape/emoji VẪN đổi sang `primary` — nhưng đúng lúc
                  picker của nó đang mở, tức là đang bật thật. ══════════════════════════════ */}
      <SectionLabel>{t('Add layer')}</SectionLabel>
      {/* BO GÓC 26px chứ không phải `rounded-card` (20px) — lệnh 02/08: *"khung ngoài bo góc tròn
          nhiều hơn"*. Khối cao 58px (đo trên DOM: 5 nút 40px + `p-2` hai bên), nên 26px gần chạm
          mức viên-thuốc (29px) mà vẫn chừa một đoạn mép thẳng: đủ tròn để thấy rõ là đã đổi, và
          cung bo vẫn chạy NGOÀI góc của hai nút đầu-cuối thay vì cắt vào chúng. */}
      <div className="flex items-center justify-between gap-1.5 rounded-tray border border-hairline bg-sunken/70 p-2">
        <IconButton
          aria-label={t('Add text')}
          title={t('Add text')}
          size="lg"
          variant="secondary"
          className="[&>svg]:size-5"
          onClick={() => addLayer(photoId, makeTextHopNen(photoId, t('Your headline')))}
        >
          <Type />
        </IconButton>
        <IconButton
          aria-label={t('Add an image')}
          title={t('Add an image')}
          size="lg"
          variant="secondary"
          className="[&>svg]:size-5"
          onClick={() => void addImageLayer('image')}
        >
          <ImageIcon />
        </IconButton>
        <IconButton
          aria-label={t('Add a shape')}
          title={t('Add a shape')}
          size="lg"
          variant={picker === 'shape' ? 'primary' : 'secondary'}
          className="[&>svg]:size-5"
          onClick={() => setPicker(picker === 'shape' ? null : 'shape')}
        >
          <Shapes />
        </IconButton>
        <IconButton
          aria-label={t('Add an emoji')}
          title={t('Add an emoji')}
          size="lg"
          variant={picker === 'emoji' ? 'primary' : 'secondary'}
          className="[&>svg]:size-5"
          onClick={() => setPicker(picker === 'emoji' ? null : 'emoji')}
        >
          <Smile />
        </IconButton>
        {/* LAYER VẼ — nút này làm HAI việc trong một cú bấm: tạo lớp trong suốt rồi bật luôn chế
            độ vẽ. Nguyên văn Đại ca: "trước khi vẽ thì sẽ cần tạo 1 layer blank". Bắt bấm hai
            nút để làm đúng một việc quen thuộc ("tôi muốn vẽ") là bắt học một thứ tự thao tác
            không có lý do gì tồn tại — lớp vẫn hiện trong Layer Manager như mọi lớp khác, chọn
            lại nó lúc nào cũng được. */}
        <IconButton
          aria-label={t('Add a paint layer and start drawing')}
          title={t('Add a blank paint layer and switch to the brush')}
          size="lg"
          variant="secondary"
          className="[&>svg]:size-5"
          onClick={() => {
            addLayer(photoId, makePaint(t('Paint')));
            setBrush({ on: true });
          }}
        >
          <Brush />
        </IconButton>
      </div>
      {pickError ? <p className="text-caption text-warn-ink">{pickError}</p> : null}

      {picker === 'shape' ? (
        <ShapePicker
          onPick={(s) => {
            addLayer(photoId, makeShape(s.id));
            setPicker(null);
          }}
        />
      ) : null}
      {picker === 'emoji' ? (
        <EmojiPicker
          onPick={(c) => {
            addLayer(photoId, makeEmoji(c));
            setPicker(null);
          }}
        />
      ) : null}

      <Divider />

      {/* ── Hàng công cụ chung: mắt tổng · copy · paste · nhập PSD · lưu file dự án · áp tất cả. ─
          `flex-wrap`: trên canvas hàng này mang HAI nút chữ («Lưu file dự án» + «Áp cho mọi
          ảnh») — panel 360px không đủ một dòng, không wrap là nút thò ra ngoài mép bị cắt cụt. */}
      <div className="flex flex-wrap items-center gap-1">
        <IconButton
          aria-label={showDesign ? t('Temporarily hide the whole design') : t('Show the design again')}
          title={showDesign ? t('Temporarily hide the whole design (nothing is lost)') : t('Show the design again')}
          variant={showDesign ? 'ghost' : 'primary'}
          onClick={toggleShowDesign}
        >
          {showDesign ? <Eye /> : <EyeOff />}
        </IconButton>
        <IconButton
          aria-label={t("Copy this photo's design")}
          title={t("Copy this photo's design")}
          variant="ghost"
          disabled={!doc.layers.length}
          onClick={() => copyDoc(photoId)}
        >
          <Copy />
        </IconButton>
        <IconButton
          aria-label={t('Paste the design into this photo')}
          title={clipboard ? t('Paste the design (replaces every current layer)') : t('No design in the clipboard yet')}
          variant="ghost"
          disabled={!clipboard}
          onClick={() => pasteDoc(photoId)}
        >
          <ClipboardPaste />
        </IconButton>
        <div className="flex-1" />
        {/* HM-RT-36: mở một mẫu Photoshop thành canvas mới + hộp báo cáo chuyển đổi (`DesignNhapPsd.tsx`). */}
        <NutNhapPsd />
        {canvasSpec ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={savingProject}
            title={t('Save this canvas as a self-contained .retouchdesign file — open it again with «Open photos» or by dropping it in')}
            onClick={() => void saveProject()}
          >
            <Save className="size-4" /> {t('Save project file')}
          </Button>
        ) : null}
        <Button
          variant="secondary"
          size="sm"
          disabled={!doc.layers.length || photoIds.length < 2}
          title={t('Copy this design to EVERY photo (independent copies — editing one photo changes only that photo)')}
          onClick={() => applyToAll(photoId, photoIds)}
        >
          {t('Apply to all photos')}
        </Button>
      </div>

      <Divider />

      {/* ════ 2 · BRAND LOGO — khu riêng, không dính Layer Manager, luôn vẽ trên cùng. ═════ */}
      <SectionLabel>{t('Brand Logo')}</SectionLabel>
      <Button variant="secondary" size="sm" onClick={() => void addImageLayer('logo')}>
        <Upload className="size-4" /> {t('Upload a logo…')}
      </Button>

      {logos.map((logo) => (
        <div
          key={logo.id}
          className={`flex items-center gap-1 rounded-control px-1.5 py-1 ${
            selectedId === logo.id ? 'bg-sunken' : 'hover:bg-sunken/60'
          }`}
        >
          <button
            type="button"
            aria-label={t('Select {name}', { name: logo.name })}
            onClick={() => select(logo.id)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <img src={logo.src} alt="" className="size-6 shrink-0 rounded-nub object-contain" />
            <span className="truncate text-body-md">{logo.name}</span>
            {logo.watermark ? <span className="shrink-0 text-caption text-ink-soft">{t('watermark')}</span> : null}
          </button>
          <IconButton
            aria-label={logo.visible ? t('Hide the logo') : t('Show the logo')}
            title={logo.visible ? t('Hide the logo') : t('Show the logo')}
            variant="ghost"
            size="sm"
            onClick={() => set(logo.id, { visible: !logo.visible })}
          >
            {logo.visible ? <Eye /> : <EyeOff />}
          </IconButton>
          <IconButton
            aria-label={t('Delete the logo')}
            title={t('Delete the logo')}
            variant="ghost"
            size="sm"
            onClick={() => removeLayer(photoId, logo.id)}
          >
            <Trash2 />
          </IconButton>
        </div>
      ))}

      {/* ════ LOGO PROPERTIES — CHỈ hiện khi layer đang chọn LÀ logo, và nằm ngay trong khu
              Brand Logo (vòng 4 · B.8). Logo vì thế KHÔNG có khối Properties thứ hai ở cuối
              panel: mọi điều khiển của nó (kể cả Blend/Độ mờ/Xoay) ở đúng một chỗ. ════════ */}
      {selected?.kind === 'logo' ? (
        <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
          {/* ── CỤM 4 CHỨC NĂNG TRÊN, 2 CỘT (đính chính lần 2 · 31/07 khuya) ──────────────
              Cột TRÁI : Grid Anchor FULL cột · DƯỚI là nút Thumbnail TikTok.
              Cột PHẢI : CHỈ Margin + Standard size (S/M/L) — slider size là session riêng
                         bên dưới cụm (nguyên văn Đại ca).
              MỘT grid 2×2 phẳng chứ không hai cột flex rời: Đại ca duyệt "align của button
              tiktok thumbnail cần ngang đều với standard size bên kia" — hàng của grid tự
              chia baseline chung, nút TikTok `self-end` để MÉP DƯỚI của nó đáp đúng mép dưới
              hàng chip S/M/L, không phải căn tay bằng margin. */}
          <TwoCol>
            <AnchorPad value={selected.anchor} onPick={(a) => placeLogoAt(selected, a)} />
            {/* B.10: mọi thanh trong khu logo là thanh RĂNG CƯA như phần còn lại của app. */}
            <RulerRow
              label={t('Margin')}
              value={Math.round(selected.pad * 200) / 2}
              min={0}
              max={15}
              step={0.5}
              origin={4.5}
              format={(v) => `${v}%`}
              onChange={(v) => setLogoPad(selected, v / 100)}
            />
            {/* HÀNG 2 của grid — lượt spacing thứ ba (nguyên văn: "tiktok thumbnail button cần
                cho sát padding lên với anchor hơn, đồng nghĩa chỗ chỉnh standard size cũng cần
                nhích lên"): nút bám ĐỈNH hàng (hết self-end) nên chỉ cách bàn neo đúng 4px gap
                của lưới; bên phải, «Cỡ chuẩn» đổi từ nhãn-trên-chip-dưới thành MỘT hàng ngang
                (nhãn trái · chip phải) — thấp bằng nút, nên nút ↔ S·M·L vẫn chung một đường
                ngang như đã chốt lượt trước mà cả hai cùng nhích lên. */}
            {(() => {
              const tk = tiktokTarget(selected, frameW, frameH);
              const cur = layerCenter(selected, frameW, frameH);
              const atTk =
                Math.abs(selected.size - TIKTOK_SIZE) < 0.015 &&
                Math.hypot(cur.cx - tk.cx, cur.cy - tk.cy) < 0.025 * Math.min(frameW, frameH);
              return (
                <Button
                  variant={atTk ? 'primary' : 'secondary'}
                  size="sm"
                  className="w-full"
                  title={t('Places the logo for a TikTok thumbnail — top-left under the tab bar, size S, clear of the TikTok UI')}
                  onClick={() => set(selected.id, { size: TIKTOK_SIZE, ...placeAt(tk.cx, tk.cy, frameW, frameH) })}
                >
                  <Video className="size-4" /> {t('TikTok thumbnail')}
                </Button>
              );
            })()}
            <div className="flex min-w-0 items-center justify-between gap-1">
              <span className="min-w-0 truncate text-body text-ink-soft">{t('Standard size')}</span>
              <div className="flex shrink-0 items-center gap-1">
                {LOGO_SIZE_PRESETS.map((p) => {
                  const active = Math.abs(p.size - selected.size) < 0.015;
                  return (
                    <Chip
                      key={p.id}
                      role="button"
                      tabIndex={0}
                      /* `micro`: hàng «Cỡ chuẩn» giờ là nhãn + chip CHUNG một dòng trong nửa cột —
                         chip 24px đẩy nhãn thành "Cỡ chu…"; cỡ 20px là đúng ca mà token micro
                         được sinh ra (badge trong chỗ chật), nhãn còn nguyên chữ. */
                      size="micro"
                      tone={active ? 'blue' : 'neutral'}
                      title={t('{id} = {pct}% of the short edge', { id: p.id, pct: Math.round(p.size * 100) })}
                      onClick={() => setLogoSize(selected, p.size)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setLogoSize(selected, p.size);
                        }
                      }}
                      className="cursor-pointer select-none"
                    >
                      {p.id}
                    </Chip>
                  );
                })}
              </div>
            </div>
          </TwoCol>
          {/* SESSION DƯỚI cụm 4 chức năng: slider size (đính chính lần 2 — "slider này nằm
              session bên dưới"), rồi mới tới nút Remove Background.
              `mt-2` trên TỪNG session (duyệt 31/07 khuya: "cần padding... đang bị dính nhau
              quá, nhìn rối"): gap gốc 6px của khu + 8px = ~14px giữa các session, trong khi
              hàng TRONG session vẫn sát 6px — nhịp giãn nói cho mắt biết đâu là ranh nhóm. */}
          <div className="mt-2">
            <RulerRow
              label={t('Fine-tune size')}
              value={Math.round(selected.size * 100)}
              min={5}
              max={60}
              origin={18}
              format={(v) => `${v}% ≈ ${exportMin ? `${Math.round((v / 100) * exportMin)}px` : '—'}`}
              onChange={(v) => setLogoSize(selected, v / 100)}
            />
          </div>
          {/* A.6 — logo cũng tách nền được, cùng đường engine với layer ảnh (D.21). */}
          <div className="mt-2">
            <RemoveBgButton src={selected.src} onDone={(next) => set(selected.id, { src: next })} />
          </div>
          <div className="mt-1">
            <ToggleRow
              name={t('Repeating watermark grid')}
              on={selected.watermark}
              onToggle={() =>
                set(selected.id, {
                  watermark: !selected.watermark,
                  /* Logo đơn đậm 100% là đúng, nhưng LƯỚI 100% là bít ảnh — lần bật đầu hạ về
                     mức watermark quen mắt; người dùng chỉnh tiếp bằng slider Opacity chung. */
                  ...(!selected.watermark && selected.opacity > 0.9 ? { opacity: 0.35 } : null),
                })
              }
            />
          </div>
          {selected.watermark ? (
            /* B.11 — Spacing + Grid angle CÙNG một hàng, hai cột. */
            <TwoCol>
              <RulerRow
                label={t('Spacing')}
                value={Math.round(selected.wmGap * 100)}
                min={15}
                max={100}
                origin={42}
                format={(v) => `${v}%`}
                onChange={(v) => set(selected.id, { wmGap: v / 100 })}
              />
              <RulerRow
                label={t('Grid angle')}
                value={selected.wmAngle}
                min={-90}
                max={90}
                origin={-30}
                format={(v) => `${v}°`}
                onChange={(v) => set(selected.id, { wmAngle: v })}
              />
            </TwoCol>
          ) : null}
          {/* Blend + Độ mờ + Xoay của logo ở NGAY ĐÂY (B.8) — không đẩy xuống khối Properties
              chung nữa, vì khối đó không còn hiện với logo. */}
          <BlendOpacityRow layer={selected} set={set} />
          <RulerRow
            label={t('Rotation')}
            value={Math.round(selected.rotation)}
            min={-180}
            max={180}
            origin={0}
            format={(v) => `${v}°`}
            onChange={(v) => set(selected.id, { rotation: v })}
          />
          {/* BIEN-DOI — logo dán lên tường/biển hiệu: nghiêng + phối cảnh (lưới watermark không nhận). */}
          <BienDoiLop layer={selected} set={set} khoa={khoaViTri(doc, selected)} />
        </div>
      ) : null}

      <Divider />

      {/* ════ 3 · LAYER MANAGER — cụm QUẢN LÝ: align + distribute + danh sách kéo-thả. ═════ */}
      <SectionLabel>{t('Layer Manager')}</SectionLabel>

      {/* ALIGN row — 6 buttons align the selected layer to the image FRAME (Photoshop's
          align-to-canvas) + 2 DISTRIBUTE buttons. Edges are the layer's REAL box edges. */}
      <div className="flex items-center gap-0.5">
        {ALIGN_ACTIONS.slice(0, 3).map((a) => (
          <IconButton
            key={a.k}
            aria-label={t(a.label)}
            title={`${t(a.label)} — ${t('relative to the photo frame')}`}
            variant="ghost"
            size="sm"
            disabled={alignDisabled}
            onClick={() => alignSelected(a.k)}
          >
            {a.icon}
          </IconButton>
        ))}
        <div className="mx-1 h-4 w-px bg-hairline" />
        {ALIGN_ACTIONS.slice(3).map((a) => (
          <IconButton
            key={a.k}
            aria-label={t(a.label)}
            title={`${t(a.label)} — ${t('relative to the photo frame')}`}
            variant="ghost"
            size="sm"
            disabled={alignDisabled}
            onClick={() => alignSelected(a.k)}
          >
            {a.icon}
          </IconButton>
        ))}
        <div className="mx-1 h-4 w-px bg-hairline" />
        <IconButton
          aria-label={t('Distribute horizontally')}
          title={`${t('Distribute horizontally')} — ${distributeTitle}`}
          variant="ghost"
          size="sm"
          disabled={!canDistribute}
          onClick={() => distribute(photoId, 'h')}
        >
          <AlignHorizontalDistributeCenter />
        </IconButton>
        <IconButton
          aria-label={t('Distribute vertically')}
          title={`${t('Distribute vertically')} — ${distributeTitle}`}
          variant="ghost"
          size="sm"
          disabled={!canDistribute}
          onClick={() => distribute(photoId, 'v')}
        >
          <AlignVerticalDistributeCenter />
        </IconButton>
      </div>

      {/* BIEN-DOI — «Canh theo» (Photoshop Align To) + chia đều KHOẢNG TRỐNG. Mốc chỉ có nghĩa khi chọn ≥ 2
          lớp (một lớp luôn canh vào khung — vùng chọn của một lớp là chính nó); hai nút khoảng trống cùng
          điều kiện mờ với hai nút chia đều tâm. */}
      <div className="flex items-center justify-between gap-1.5">
        <span className="shrink-0 text-caption text-ink-soft">{t('Align to')}</span>
        <div className="flex items-center gap-1">
          <SegmentedControl
            size="sm"
            className="text-caption [&>button]:px-1.5"
            aria-label={t('Align to')}
            options={[
              { value: 'vungchon', label: t('Selection'), title: t('Several layers line up with the edges of the whole selection') },
              { value: 'khung', label: t('Photo frame'), title: t('Every selected layer lines up with the photo frame on its own') },
            ]}
            value={mocCanh}
            onChange={(v) => setMocCanh(v as MocCanh)}
          />
          <div className="mx-0.5 h-4 w-px bg-hairline" />
          <IconButton
            aria-label={t('Distribute horizontal spacing')}
            title={`${t('Distribute horizontal spacing')} — ${t('equal gaps between the layers, the two outermost stay put')}`}
            variant="ghost"
            size="sm"
            disabled={!canDistribute}
            onClick={() => distribute(photoId, 'h', 'khoang')}
          >
            <AlignHorizontalSpaceBetween />
          </IconButton>
          <IconButton
            aria-label={t('Distribute vertical spacing')}
            title={`${t('Distribute vertical spacing')} — ${t('equal gaps between the layers, the two outermost stay put')}`}
            variant="ghost"
            size="sm"
            disabled={!canDistribute}
            onClick={() => distribute(photoId, 'v', 'khoang')}
          >
            <AlignVerticalSpaceBetween />
          </IconButton>
        </div>
      </div>

      {/* ── CÔNG TẮC ĐƯỜNG GIÓNG THÔNG MINH ───────────────────────────────────────────────
          Đặt ngay dưới hàng Align vì cùng một việc: sáu nút trên căn MỘT PHÁT, công tắc này
          quyết định lúc kéo tay có bị căn giúp hay không. Trước bản này không có đường nào
          tắt — đặt một layer lệch tâm vài pixel là bị hít về, không thoát ra được (nguyên văn
          Đại ca: "còn nó toggle bật tắt").

          Là <button> bọc <Switch> chứ không phải `ToggleRow`: hàng này cần `title` để nói ra
          phím Alt, mà `ToggleRow` không nhận `title`. Đúng khuôn mà chính `Switch` khuyến
          nghị ở đầu file nó — nút mang onClick/aria, Switch chỉ vẽ.

          Trạng thái nhớ ở localStorage, cùng cách chiều cao danh sách layer ngay bên dưới. */}
      <button
        type="button"
        role="switch"
        aria-checked={snapOn}
        aria-label={t('Smart guides')}
        title={t(
          'Snap layers to the frame edges, the frame centre, and to other layers while dragging. Hold Alt during a drag to place freely without snapping.',
        )}
        onClick={toggleSnapOn}
        className="flex w-full items-center rounded-control px-1 hover:bg-sunken/60"
      >
        <Switch name={t('Smart guides')} on={snapOn} className="w-full justify-between" />
      </button>
      {/* BIEN-DOI — hít vào đâu (khung · lớp · lưới) + lưới bố cục. Xem `DesignBienDoi.tsx`. */}
      <LuoiVaHit />

      {/* ── BẢNG LAYER CHUYÊN NGHIỆP (LAYER-PRO) — thay danh sách + dải multi-select cũ ─────
          Thư mục lồng nhau kéo-thả, mắt/khoá của thư mục, Blend · Độ mờ · Độ đặc · ba khoá ở đầu
          bảng, ô tìm, menu chuột phải, thanh dưới (thư mục mới · nhân bản · gộp xuống · xuất PNG ·
          xoá). Kiểm kê chức năng cũ ở đầu `DesignLayers.tsx`. */}
      <DesignLayers photoId={photoId} doc={doc} />

      {/* ════ 4 · PROPERTIES — theo loại layer đang chọn (khu cuối là Thư viện asset, ở dưới).
              LOGO đứng ngoài (B.8): mọi thuộc tính của nó nằm trong khu Brand Logo phía trên.
              Mỗi loại tự xếp hàng của mình theo đúng thứ tự Đại ca đặt ở vòng 4 (Alignment +
              Blend một hàng, Opacity một hàng, Curve + Rotation một hàng…), nên khối chung cuối
              chỉ còn bộ toggle hiệu ứng. */}
      {selected && selected.kind !== 'logo' ? (
        <>
          <Divider />
          <SectionLabel>
            {t('Properties')} — {selected.name}
          </SectionLabel>

          {/* KHOÁ (LAYER-PRO): khoá điểm ảnh / khoá tất cả / thư mục khoá ⇒ cả khối Properties
              `inert` (không bấm, không Tab tới) + mờ, kèm MỘT dòng nói vì sao và nút mở khoá tại
              chỗ — không có control nào bấm mà không thấy gì. Khoá vị trí ⇒ chỉ ô Xoay + Cắt tự
              do mờ (KhoaViTriCtx); cỡ chữ và mọi thứ nội dung vẫn sửa được, như Photoshop. */}
          {khoaDiemAnh(doc, selected) ? (
            <div className="flex items-center gap-2 rounded-control bg-sunken/60 px-2 py-1">
              <span className="min-w-0 flex-1 text-caption text-ink-soft">
                {traCuuCay(doc).toTien(selected).some((g) => g.locked)
                  ? t('This layer is inside a locked folder — unlock the folder to edit it.')
                  : t('This layer is locked — unlock it to edit its properties.')}
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (selected.locked || selected.lockPx) set(selected.id, { locked: false, lockPx: false });
                  for (const g of traCuuCay(doc).toTien(selected)) {
                    if (g.locked) useDesignStore.getState().setGroup(photoId, g.id, { locked: false });
                  }
                }}
              >
                {t('Unlock')}
              </Button>
            </div>
          ) : null}
          <KhoaViTriCtx.Provider value={khoaViTri(doc, selected)}>
          <div inert={khoaDiemAnh(doc, selected) || undefined} className={cn('flex flex-col gap-2', khoaDiemAnh(doc, selected) && 'opacity-50')}>
          {selected.kind === 'text' ? <TextProps layer={selected} set={set} /> : null}
          {selected.kind === 'shape' ? <ShapeProps layer={selected} set={set} /> : null}
          {selected.kind === 'image' ? (
            <ImageProps
              layer={selected}
              set={set}
              cropping={cropLayerId === selected.id}
              onCrop={(on) => setCropLayer(on ? selected.id : null)}
            />
          ) : null}
          {selected.kind === 'emoji' ? <EmojiProps layer={selected} set={set} /> : null}
          {selected.kind === 'paint' ? (
            <PaintProps
              layer={selected}
              set={set}
              brush={brush}
              setBrush={setBrush}
              exportMin={exportMin}
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={undo}
              onRedo={redo}
              onClear={() => clearStrokes(photoId, selected.id)}
            />
          ) : null}

          {/* BIEN-DOI — nghiêng · phối cảnh, ngay dưới hàng Xoay của từng loại lớp. */}
          <BienDoiLop layer={selected} set={set} khoa={khoaViTri(doc, selected)} />

          {/* `reflection` TẮT cho layer vẽ: bóng nước là bản lật của cái HỘP layer, mà hộp của
              layer vẽ đúng bằng khung ảnh — bản lật rơi trọn ra ngoài khung và bị cắt sạch. Một
              công tắc bật lên không thấy gì đổi thì thà đừng có. Đổ bóng thì GIỮ: nó bám alpha
              của nét (drop-shadow), nên viền nét vẫn có bóng thật. */}
          <div data-design-fx="" className="scroll-mt-2" />
          <FxRows
            layer={selected}
            set={set}
            border={selected.kind === 'image' || selected.kind === 'emoji'}
            reflection={selected.kind !== 'paint'}
          />
          {/* HM-RT-29 — viền theo hình · phủ màu · bóng trong · vát nổi, rồi MẶT NẠ LỚP. Cùng khuôn
              hàng công tắc với FxRows; chỉ watermark lưới đứng ngoài (xem `DesignLopPro.tsx`). */}
          <HieuUngTheoHinh layer={selected} set={set} />
          <MatNaLop photoId={photoId} layer={selected} set={set} />

          {/* F4+F5 — chép/dán style + preset đặt tên; xem docstring StyleTools. */}
          <StyleTools photoId={photoId} layer={selected} />
          </div>
          </KhoaViTriCtx.Provider>
        </>
      ) : null}

      <Divider />

      {/* ════ 4b · LỊCH SỬ (HM-KT-15) — bước của ngăn xếp chung + phương án; gập sẵn như Thư viện.
              Xem đầu `DesignLichSu.tsx`. */}
      <DesignLichSu photoId={photoId} />

      <Divider />

      {/* ════ 5 · THƯ VIỆN ASSET (C5 + G3) — KHU CUỐI CÙNG, GẬP SẴN ══════════════════════════
              Lệnh 01/08, nguyên văn: «asset library chuyển xuống thành session cuối cùng trong
              panel, khi nào cần thì mở ra lấy». Trước bản này nó đứng thứ ba, mở toang, và mỗi
              lần cuộn từ «Thêm layer» xuống Layer Manager đều phải lướt qua cả cái kho.

              Nó đứng cuối được vì nó là khu DUY NHẤT không nói về tấm ảnh đang mở: bốn khu trên
              đều là "sửa cái đang có trước mắt", còn đây là "đi lấy đồ ở tủ". Trạng thái gập
              và lưới 3 cột nằm trong `AssetLibrarySection`. ══════════════════════════════════ */}
      <AssetLibrarySection photoId={photoId} frameW={frameW} frameH={frameH} selected={selected} />
    </div>
  );
}

/* ================================================================================================
 * PICKER — shape theo 8 nhóm catalog (70 hình) + emoji theo nhóm Unicode. Dùng ở cả cụm
 * "Thêm layer" lẫn Properties (đổi hình/emoji của layer đang chọn) — MỘT bản, hai chỗ gọi.
 * ============================================================================================== */

/**
 * MỘT vùng cuộn duy nhất, 8 nhóm nối tiếp có tiêu đề (18 hình học → 7 khác) — lướt một
 * mạch là thấy hết 70 hình, không phải bấm lần lượt 8 tab mới biết app có những gì.
 * Hover từng ô hiện tên hình theo ngôn ngữ đang chọn (icon 22px không tự nói được nó là
 * "vát góc chéo" hay "bo góc chéo").
 */
function ShapePicker({ onPick }: { onPick: (def: CatalogShapeDef) => void }) {
  const lang = useLang();
  return (
    <div className="flex max-h-72 flex-col gap-2 overflow-y-auto rounded-control bg-sunken/50 p-2">
      {SHAPE_CATEGORIES.map((c) => (
        <section key={c.id}>
          <h4 className="mb-1 text-label text-ink-soft uppercase">
            {pickEngineText(lang, c.label, c.label_en)}
          </h4>
          <div className="flex flex-wrap gap-0.5">
            {shapesByCategory(c.id).map((s) => (
              <button
                key={s.id}
                type="button"
                title={pickEngineText(lang, s.label, s.label_en)}
                aria-label={pickEngineText(lang, s.label, s.label_en)}
                onClick={() => onPick(s)}
                className="flex size-9 items-center justify-center rounded-control hover:bg-sunken"
              >
                <svg width={22} height={22} viewBox="0 0 100 100" aria-hidden="true">
                  <path
                    d={s.path}
                    fill={s.outlineOnly ? 'none' : 'currentColor'}
                    stroke={s.outlineOnly ? 'currentColor' : 'none'}
                    strokeWidth={6}
                  />
                </svg>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function EmojiPicker({ onPick }: { onPick: (char: string) => void }) {
  const t = useT();
  const [group, setGroup] = React.useState(0);
  return (
    <div className="flex flex-col gap-2 rounded-control bg-sunken/50 p-2">
      <div role="tablist" aria-label={t('Emoji group')} className="flex flex-wrap gap-1">
        {EMOJI_GROUPS.map((g, i) => {
          const selected = i === group;
          return (
            <Chip
              key={g.id}
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              tone={selected ? 'blue' : 'neutral'}
              onClick={() => setGroup(i)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setGroup(i);
                }
              }}
              className="cursor-pointer select-none"
            >
              {t(g.label)}
            </Chip>
          );
        })}
      </div>
      <div className="flex max-h-48 flex-wrap gap-0.5 overflow-y-auto">
        {EMOJI_GROUPS[group].chars.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={c}
            onClick={() => onPick(c)}
            className="flex size-8 items-center justify-center rounded-control text-glyph hover:bg-sunken"
          >
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ================================================================================================
 * FONT — a dropdown of the FULL system catalogue, with a DEMO of each font in the list: the font
 * name is drawn in THAT font + a demo string with Vietnamese diacritics to expose missing glyphs.
 * No native <select>: <option> ignores its own font-family on WebKit — the demo is the whole
 * reason for this dropdown.
 * ============================================================================================== */

function FontSelect({ value, onPick }: { value: string; onPick: (font: FontDef) => void }) {
  const t = useT();
  const lang = useLang();
  const [open, setOpen] = React.useState(false);
  const wrapRef = React.useRef<HTMLDivElement>(null);

  /* Lọc font máy MỘT lần mỗi mount — document.fonts.check đồng bộ và rẻ, nhưng gọi nó cho
     34 font ở mỗi lượt render là việc vô ích thấy được trên profiler. */
  const fonts = React.useMemo(() => availableFonts(), []);
  const current =
    fonts.find((f) => f.family === value) ??
    /* Doc cũ lưu family kiểu demo ('system-ui', 'Georgia'): nhận họ hàng qua tiền tố để nút
       vẫn hiện đúng tên thay vì nguyên chuỗi CSS. */
    fonts.find((f) => f.family.startsWith(value));

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  return (
    <div
      ref={wrapRef}
      className="relative w-full"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <Button
        type="button"
        variant="secondary"
        size="md"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('Font')}
        onClick={() => setOpen(!open)}
        className="w-full justify-between"
        trailing={<ChevronDown />}
      >
        <span className="truncate" style={{ fontFamily: value }}>
          {current?.label ?? value}
        </span>
      </Button>

      {open ? (
        /* Neo `left-0 right-0` như ColorPickerPopover: cột panel là overflow-y-auto, thò
           ngang là bị cắt — popover rộng đúng bằng nút mở nó. */
        <div
          role="listbox"
          aria-label={t('Font')}
          className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-72 overflow-y-auto rounded-card border border-hairline bg-surface p-1.5 shadow-raised"
        >
          {FONT_GROUPS.map((g) => {
            const list = fonts.filter((f) => f.group === g.id);
            if (!list.length) return null;
            return (
              <div key={g.id}>
                <div className="px-1.5 pt-2 pb-1 text-label-xs text-ink-soft uppercase">
                  {pickEngineText(lang, g.label, g.label_en)}
                </div>
                {list.map((f) => {
                  const sel = f.family === value;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      role="option"
                      aria-selected={sel}
                      onClick={() => {
                        onPick(f);
                        setOpen(false);
                      }}
                      className={cn(
                        'flex w-full items-baseline justify-between gap-2 rounded-chip px-1.5 py-1 text-left',
                        sel ? 'bg-brand-tint text-brand-ink' : 'hover:bg-sunken',
                      )}
                    >
                      <span className="truncate text-body" style={{ fontFamily: f.family }}>
                        {f.label}
                      </span>
                      {/* Demo có dấu: font thiếu glyph Việt sẽ lộ ngay chữ fallback lệch tông. */}
                      <span className="shrink-0 text-caption text-ink-soft" style={{ fontFamily: f.family }}>
                        {FONT_DEMO_TEXT}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* ================================================================================================
 * KHỐI CHUNG — Blend+Opacity 1 hàng 2 cột + bộ toggle hiệu ứng full như Design Studio.
 * ============================================================================================== */

function BlendOpacityRow({ layer, set }: { layer: DesignLayer; set: SetLayer }) {
  const t = useT();
  return (
    <TwoCol>
      <BlendCol layer={layer} set={set} />
      <RulerRow
        label={t('Opacity')}
        value={Math.round(layer.opacity * 100)}
        min={0}
        max={100}
        origin={100}
        format={(v) => `${v}%`}
        onChange={(v) => set(layer.id, { opacity: v / 100 })}
      />
    </TwoCol>
  );
}

/** Rotation — the row reused by shape/emoji (text and image have their own combined rows). */
function RotationRow({ layer, set }: { layer: DesignLayer; set: SetLayer }) {
  const t = useT();
  const khoaVT = React.useContext(KhoaViTriCtx);
  return (
    <RulerRow
      label={t('Rotation')}
      value={Math.round(layer.rotation)}
      min={-180}
      max={180}
      origin={0}
      disabled={khoaVT}
      format={(v) => `${v}°`}
      onChange={(v) => set(layer.id, { rotation: v })}
    />
  );
}

/**
 * Effect toggles, in this order: Border · Drop shadow · Reflection. Turning one on shows the FULL
 * parameter set as in Design Studio (`ShadowReflectionControl.tsx`): shadow = colour/offset
 * X-Y/blur/opacity (that tool asks for angle+distance but STORES the offset — here the offset is
 * dragged directly, one step fewer); reflection = size/gap (NEGATIVE down to −40, to tuck under
 * text with descenders)/opacity. Each ruler's origin is the makeEffects default — double-click
 * returns to the Design Studio number.
 *
 * `border` is only on for image + emoji: text has its own text stroke and shapes their own vector
 * stroke — two borders stacked on one layer would be two controls fighting over one "Border".
 */
function FxRows({
  layer,
  set,
  border,
  reflection = true,
}: {
  layer: DesignLayer;
  set: SetLayer;
  border: boolean;
  /** Tắt cho layer VẼ — xem lý do ở chỗ gọi. */
  reflection?: boolean;
}) {
  const t = useT();
  const fx = layer.fx;
  // Đọc qua glowOf: layer đời trước F9 chưa có `fx.glow` — thiếu là bản mặc định TẮT.
  const glow = glowOf(fx);
  const patch = (p: Partial<LayerEffects>) => set(layer.id, { fx: { ...fx, ...p } });

  return (
    <div className="flex flex-col gap-1">
      {border ? (
        <>
          <ToggleRow
            name={t('Border')}
            on={fx.border.on}
            onToggle={() => patch({ border: { ...fx.border, on: !fx.border.on } })}
          />
          {fx.border.on ? (
            <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
              <ColorPickerPopover
                value={fx.border.color}
                label={t('Border color')}
                onChange={(hex) => patch({ border: { ...fx.border, color: hex } })}
              />
              <RulerRow
                label={t('Border width')}
                value={Math.round(fx.border.width)}
                min={1}
                max={12}
                origin={2}
                format={(v) => `${v}px`}
                onChange={(v) => patch({ border: { ...fx.border, width: v } })}
              />
              {/* D.24 — viền ảnh chọn được vị trí nét, cùng control với viền chữ (C.16). */}
              <StrokePosRow
                value={fx.border.pos}
                onChange={(p) => patch({ border: { ...fx.border, pos: p } })}
              />
            </div>
          ) : null}
        </>
      ) : null}

      <ToggleRow
        name={t('Drop shadow')}
        on={fx.shadow.on}
        onToggle={() => patch({ shadow: { ...fx.shadow, on: !fx.shadow.on } })}
      />
      {fx.shadow.on ? (
        <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
          <ColorPickerPopover
            value={fx.shadow.color}
            label={t('Shadow color')}
            onChange={(hex) => patch({ shadow: { ...fx.shadow, color: hex } })}
          />
          <TwoCol>
            <RulerRow
              label={t('Offset X')}
              value={Math.round(fx.shadow.dx)}
              min={-50}
              max={50}
              origin={0}
              format={(v) => `${v}px`}
              onChange={(v) => patch({ shadow: { ...fx.shadow, dx: v } })}
            />
            <RulerRow
              label={t('Offset Y')}
              value={Math.round(fx.shadow.dy)}
              min={-50}
              max={50}
              origin={0}
              format={(v) => `${v}px`}
              onChange={(v) => patch({ shadow: { ...fx.shadow, dy: v } })}
            />
          </TwoCol>
          <TwoCol>
            <RulerRow
              label={t('Blur')}
              value={Math.round(fx.shadow.blur)}
              min={0}
              max={50}
              origin={20}
              format={(v) => `${v}px`}
              onChange={(v) => patch({ shadow: { ...fx.shadow, blur: v } })}
            />
            <RulerRow
              label={t('Shadow opacity')}
              value={Math.round(fx.shadow.opacity * 100)}
              min={0}
              max={100}
              origin={50}
              format={(v) => `${v}%`}
              onChange={(v) => patch({ shadow: { ...fx.shadow, opacity: v / 100 } })}
            />
          </TwoCol>
        </div>
      ) : null}

      {/* F9 Outer glow — «a zero-offset shadow in a light colour»: exactly three parameters —
          colour + spread + strength, NO offset (offset belongs to Drop shadow just above). Ruler
          origin = the makeGlow default; double-click returns to the standard numbers (same rule
          as the other fx rulers). */}
      <ToggleRow
        name={t('Outer glow')}
        on={glow.on}
        onToggle={() => patch({ glow: { ...glow, on: !glow.on } })}
      />
      {glow.on ? (
        <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
          <ColorPickerPopover
            value={glow.color}
            label={t('Glow color')}
            onChange={(hex) => patch({ glow: { ...glow, color: hex } })}
          />
          <TwoCol>
            <RulerRow
              label={t('Glow size')}
              value={Math.round(glow.blur)}
              min={0}
              max={50}
              origin={24}
              format={(v) => `${v}px`}
              onChange={(v) => patch({ glow: { ...glow, blur: v } })}
            />
            <RulerRow
              label={t('Glow opacity')}
              value={Math.round(glow.opacity * 100)}
              min={0}
              max={100}
              origin={80}
              format={(v) => `${v}%`}
              onChange={(v) => patch({ glow: { ...glow, opacity: v / 100 } })}
            />
          </TwoCol>
        </div>
      ) : null}

      {reflection ? (
        <ToggleRow
          name={t('Reflection')}
          on={fx.reflection.on}
          onToggle={() => patch({ reflection: { ...fx.reflection, on: !fx.reflection.on } })}
        />
      ) : null}
      {reflection && fx.reflection.on ? (
        <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
          <TwoCol>
            <RulerRow
              label={t('Reflection size')}
              value={Math.round(fx.reflection.size * 100)}
              min={10}
              max={100}
              origin={50}
              format={(v) => `${v}%`}
              onChange={(v) => patch({ reflection: { ...fx.reflection, size: v / 100 } })}
            />
            <RulerRow
              label={t('Gap')}
              value={Math.round(fx.reflection.gap)}
              min={-40}
              max={50}
              origin={0}
              format={(v) => `${v}px`}
              onChange={(v) => patch({ reflection: { ...fx.reflection, gap: v } })}
            />
          </TwoCol>
          <RulerRow
            label={t('Reflection opacity')}
            value={Math.round(fx.reflection.opacity * 100)}
            min={0}
            max={100}
            origin={35}
            format={(v) => `${v}%`}
            onChange={(v) => patch({ reflection: { ...fx.reflection, opacity: v / 100 } })}
          />
        </div>
      ) : null}
    </div>
  );
}

/* ================================================================================================
 * F4 + F5 · STYLE CỦA LAYER — chép/dán style + preset đặt tên.
 * ================================================================================================
 * Nằm trong Properties chứ không menu chuột phải: app CHƯA có context menu nào (grep
 * onContextMenu = 0 kết quả), và chuột phải trong webview đang là menu mặc định của trình
 * duyệt — chế một hệ context menu chỉ để chở hai nút là mua cả cái khung cho một bức ảnh.
 * Properties là nơi mọi thao tác «sửa layer đang chọn» đã sống, hai nút này thuộc về đó.
 *
 * «Dán» áp lên TOÀN BỘ layer đang chọn (multi-select F1): chọn 5 badge, một cú bấm là đồng
 * bộ cả 5 — đúng việc thật của F4. Hoàn tác bằng Cmd/Ctrl+Z (effect trong DesignPanel chính,
 * cạnh effect Cmd+Z của nét vẽ).
 *
 * Preset (F5) sống trong kho máy (`assetLibrary.useStylePresets`) — tải lại trang còn nguyên;
 * bấm tên là áp cho loạt đang chọn, cùng đường `applyStyleTo` với dán nên cùng luật hoàn tác.
 * ============================================================================================== */

/** Ô màu nhỏ trước tên preset — cho danh sách preset có mặt, không phải một cột chữ trơn. */
function styleSwatchBg(st: LayerStyle): string {
  const main = st.color ?? '#8a8f98';
  return st.gradientTo ? `linear-gradient(${st.gradientAngle ?? 135}deg, ${main}, ${st.gradientTo})` : main;
}

function StyleTools({ photoId, layer }: { photoId: string; layer: DesignLayer }) {
  const t = useT();
  const styleClipboard = useDesignStore((s) => s.styleClipboard);
  const selectedIds = useDesignStore((s) => s.selectedIds);
  const copyStyle = useDesignStore((s) => s.copyStyle);
  const pasteStyle = useDesignStore((s) => s.pasteStyle);
  const applyStyleTo = useDesignStore((s) => s.applyStyleTo);
  const presets = useStylePresets();
  const [name, setName] = React.useState('');

  /* Đích dán = loạt đang chọn; phòng hờ selection rỗng (không lẽ ra — Properties chỉ hiện khi
     có layer chọn) thì rơi về đúng layer đang xem, để nút không bao giờ bấm-mà-không-thấy-gì. */
  const targets = selectedIds.length ? selectedIds : [layer.id];

  const save = () => {
    const clean = name.trim();
    if (!clean) return;
    addStylePreset(clean, styleOf(layer));
    setName('');
  };

  return (
    <div className="flex flex-col gap-1.5">
      <SectionLabel>{t('Layer style')}</SectionLabel>
      <div className="flex items-center gap-1">
        <Button
          variant="secondary"
          size="sm"
          title={t("Copy this layer's style — shadow, border, colour, blend, opacity (not content, position or size)")}
          onClick={() => copyStyle(photoId, layer.id)}
        >
          <Copy className="size-4" /> {t('Copy style')}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={!styleClipboard}
          title={
            styleClipboard
              ? t('Paste the copied style onto every selected layer (Cmd/Ctrl+Z undoes)')
              : t('No style copied yet — press Copy style on a layer first')
          }
          onClick={() => pasteStyle(photoId, targets)}
        >
          <ClipboardPaste className="size-4" /> {t('Paste style')}
        </Button>
      </div>

      {/* ── Preset đặt tên (F5) ── */}
      <div className="flex items-center gap-1">
        <div className="flex h-control-sm min-w-0 flex-1 items-center rounded-control bg-sunken px-2">
          <input
            value={name}
            placeholder={t('Preset name…')}
            aria-label={t('Preset name…')}
            className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-ink-mute"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              // Phím trong ô là của ô (cùng lệ ô đổi tên layer) — Enter chốt, không lọt ra ngoài.
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                save();
              }
            }}
          />
        </div>
        <IconButton
          aria-label={t('Save the current style as a named preset')}
          title={t('Save the current style as a named preset (same name overwrites, kept across sessions)')}
          variant="secondary"
          size="sm"
          disabled={!name.trim()}
          onClick={save}
        >
          <Plus />
        </IconButton>
      </div>
      {presets.length ? (
        <div className="flex flex-col gap-0.5">
          {presets.map((p) => (
            <div key={p.id} className="group/preset flex items-center gap-1 rounded-control px-1 py-0.5 hover:bg-sunken/60">
              <button
                type="button"
                title={t('Apply style preset «{name}» to the selected layers', { name: p.name })}
                onClick={() => applyStyleTo(photoId, targets, p.style)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <span
                  aria-hidden="true"
                  className="size-4 shrink-0 rounded-nub border border-black/10"
                  style={{ background: styleSwatchBg(p.style) }}
                />
                <span className="truncate text-body-md">{p.name}</span>
              </button>
              <IconButton
                aria-label={t('Delete preset «{name}»', { name: p.name })}
                title={t('Delete preset «{name}»', { name: p.name })}
                variant="ghost"
                size="sm"
                onClick={() => removeStylePreset(p.id)}
              >
                <Trash2 />
              </IconButton>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-caption text-ink-soft">{t('No style presets yet — name this style and press +.')}</p>
      )}
    </div>
  );
}

/* ================================================================================================
 * PROPERTIES BY LAYER TYPE — one small component per type; `set` is the only write path.
 * The layout follows the order Boss set for the Properties panel; Blend+Opacity + fx + Rotation
 * are appended by DesignPanel (the shared block).
 * ============================================================================================== */

/**
 * Text: font demo (1) → style icon row (2) → font size ruler (3) → line + letter spacing in two
 * columns (4) → colour palette + gradient (5) → text stroke (kept because removing it would lose
 * a feature) → alignment + curve in two columns (6).
 */
function TextProps({ layer, set }: { layer: TextLayer; set: SetLayer }) {
  const t = useT();
  const khoaVT = React.useContext(KhoaViTriCtx);
  return (
    <div className="flex flex-col gap-1">
      <textarea
        value={layer.content}
        rows={2}
        aria-label={t('Text content')}
        onChange={(e) => set(layer.id, { content: e.target.value, name: e.target.value.slice(0, 18) || t('Text') })}
        className="w-full resize-none rounded-control bg-sunken p-2 text-body"
      />

      <div className="py-1">
        <FontSelect value={layer.font} onPick={(f) => set(layer.id, { font: f.family })} />
      </div>

      {/* Style row, ONE row of icons: italic · bold · underline · UPPER · lower · Title Case —
          the three cases are ONE mutually exclusive field (caseMode); pressing the lit button
          returns to 'none'. Strikethrough stays after the divider because it is an existing
          feature. */}
      <Row label={t('Style')}>
        <div className="flex items-center gap-0.5">
          <ToggleIconButton on={layer.italic} label={t('Italic')} onClick={() => set(layer.id, { italic: !layer.italic })}>
            <Italic />
          </ToggleIconButton>
          <ToggleIconButton
            on={layer.weight >= 600}
            label={t('Bold')}
            onClick={() => set(layer.id, { weight: layer.weight >= 600 ? 400 : 700 })}
          >
            <Bold />
          </ToggleIconButton>
          <ToggleIconButton on={layer.underline} label={t('Underline')} onClick={() => set(layer.id, { underline: !layer.underline })}>
            <Underline />
          </ToggleIconButton>
          <ToggleIconButton
            on={layer.caseMode === 'upper'}
            label={t('UPPERCASE')}
            onClick={() => set(layer.id, { caseMode: layer.caseMode === 'upper' ? 'none' : 'upper' })}
          >
            <CaseUpper />
          </ToggleIconButton>
          <ToggleIconButton
            on={layer.caseMode === 'lower'}
            label={t('lowercase')}
            onClick={() => set(layer.id, { caseMode: layer.caseMode === 'lower' ? 'none' : 'lower' })}
          >
            <CaseLower />
          </ToggleIconButton>
          <ToggleIconButton
            on={layer.caseMode === 'title'}
            label={t('Title Case')}
            onClick={() => set(layer.id, { caseMode: layer.caseMode === 'title' ? 'none' : 'title' })}
          >
            <CaseSensitive />
          </ToggleIconButton>
          <div className="mx-0.5 h-4 w-px bg-hairline" />
          <ToggleIconButton on={layer.strike} label={t('Strikethrough')} onClick={() => set(layer.id, { strike: !layer.strike })}>
            <Strikethrough />
          </ToggleIconButton>
        </div>
      </Row>

      <RulerRow
        label={t('Font size')}
        value={Math.round(layer.size * 100)}
        min={10}
        max={120}
        origin={50}
        onChange={(v) => set(layer.id, { size: v / 100 })}
      />

      <TwoCol>
        <RulerRow
          label={t('Line height')}
          value={Math.round(layer.lineHeight * 100)}
          min={80}
          max={250}
          origin={115}
          format={(v) => (v / 100).toFixed(2)}
          onChange={(v) => set(layer.id, { lineHeight: v / 100 })}
        />
        <RulerRow
          label={t('Letter spacing')}
          value={Math.round(layer.letterSpacing * 100)}
          min={-5}
          max={50}
          origin={5}
          format={(v) => `${(v / 100).toFixed(2)}em`}
          onChange={(v) => set(layer.id, { letterSpacing: v / 100 })}
        />
      </TwoCol>

      <DesignColorSection
        label={t('Text color')}
        value={layer.color}
        onChange={(hex) => set(layer.id, { color: hex })}
        gradient={{
          to: layer.gradientTo,
          angle: layer.gradientAngle,
          onToggle: () => set(layer.id, { gradientTo: layer.gradientTo ? null : '#ff6a00' }),
          onTo: (hex) => set(layer.id, { gradientTo: hex }),
          onAngle: (deg) => set(layer.id, { gradientAngle: deg }),
        }}
      />

      {/* PILL BACKGROUND behind text, as in Design Studio (Controls.tsx «BACKGROUND PILL»: toggle +
          colour + opacity + radius + padding X/Y — all 6 parameters). It sits right after the
          text-colour block because it is the text layer's SECOND colour; the colour goes through
          DesignColorSection (the app's standard palette) and the four numbers are ruler sliders. */}
      <ToggleRow
        name={t('Background pill')}
        on={pillOf(layer).on}
        onToggle={() => set(layer.id, { bgPill: { ...pillOf(layer), on: !pillOf(layer).on } })}
      />
      {pillOf(layer).on ? (
        <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
          <DesignColorSection
            label={t('Pill color')}
            value={pillOf(layer).color}
            onChange={(hex) => set(layer.id, { bgPill: { ...pillOf(layer), color: hex } })}
          />
          <TwoCol>
            <RulerRow
              label={t('Horizontal padding')}
              value={Math.round(pillOf(layer).padX)}
              min={0}
              max={80}
              origin={20}
              format={(v) => `${v}px`}
              onChange={(v) => set(layer.id, { bgPill: { ...pillOf(layer), padX: v } })}
            />
            <RulerRow
              label={t('Vertical padding')}
              value={Math.round(pillOf(layer).padY)}
              min={0}
              max={80}
              origin={10}
              format={(v) => `${v}px`}
              onChange={(v) => set(layer.id, { bgPill: { ...pillOf(layer), padY: v } })}
            />
          </TwoCol>
          <TwoCol>
            <RulerRow
              label={t('Corner radius')}
              value={Math.round(pillOf(layer).radius)}
              min={0}
              max={60}
              origin={10}
              format={(v) => `${v}px`}
              onChange={(v) => set(layer.id, { bgPill: { ...pillOf(layer), radius: v } })}
            />
            <RulerRow
              label={t('Pill opacity')}
              value={Math.round(pillOf(layer).opacity * 100)}
              min={0}
              max={100}
              origin={80}
              format={(v) => `${v}%`}
              onChange={(v) => set(layer.id, { bgPill: { ...pillOf(layer), opacity: v / 100 } })}
            />
          </TwoCol>
        </div>
      ) : null}

      {/* C.15 — Viền chữ có CÔNG TẮC riêng; bật lên mới lộ độ dày/màu/vị trí. Bật = 2px (giá
          trị nhìn thấy được ngay), tắt = 0 như model vẫn quy ước "0 là không có viền". */}
      <ToggleRow
        name={t('Text outline')}
        on={layer.strokeW > 0}
        onToggle={() => set(layer.id, { strokeW: layer.strokeW > 0 ? 0 : 2 })}
      />
      {layer.strokeW > 0 ? (
        <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
          <ColorPickerPopover
            value={layer.strokeColor}
            label={t('Outline color')}
            onChange={(hex) => set(layer.id, { strokeColor: hex })}
          />
          <RulerRow
            label={t('Outline width')}
            value={layer.strokeW}
            min={1}
            max={12}
            origin={2}
            format={(v) => `${v}px`}
            onChange={(v) => set(layer.id, { strokeW: v })}
          />
          {/* C.16 — vị trí nét. Xem khối «NÉT THEO VỊ TRÍ» trong DesignOverlay cho cách dựng.
              Chữ CONG bỏ lựa chọn "Bên trong": Chrome không dựng được mặt nạ theo glyph của
              <textPath> (đo tận nơi — clipPath lẫn mask đều ra rỗng), nên nút đó sẽ là nút
              chết. Nói thẳng bằng một dòng chữ thay vì để Đại ca bấm rồi tự đoán. */}
          <StrokePosRow
            value={layer.strokePos}
            onChange={(p) => set(layer.id, { strokePos: p })}
            exclude={layer.curve !== 0 ? ['inside'] : undefined}
            note={layer.curve !== 0 ? t('Curved text can only carry a centered or outside stroke.') : undefined}
          />
        </div>
      ) : null}

      {/* C.17 — Căn lề + Blend cùng MỘT hàng. */}
      <TwoCol>
        <div className="min-w-0">
          <div className="mb-1 truncate text-body text-ink-soft">{t('Alignment')}</div>
          <SegmentedControl
            size="sm"
            fullWidth
            options={[
              { value: 'left', label: <AlignLeft className="size-4" />, 'aria-label': t('Align left') },
              { value: 'center', label: <AlignCenter className="size-4" />, 'aria-label': t('Align center') },
              { value: 'right', label: <AlignRight className="size-4" />, 'aria-label': t('Align right') },
            ]}
            value={layer.align}
            onChange={(v) => set(layer.id, { align: v })}
          />
        </div>
        <BlendCol layer={layer} set={set} />
      </TwoCol>

      {/* C.18 — Độ mờ một hàng RIÊNG, chiếm trọn bề ngang. */}
      <RulerRow
        label={t('Opacity')}
        value={Math.round(layer.opacity * 100)}
        min={0}
        max={100}
        origin={100}
        format={(v) => `${v}%`}
        onChange={(v) => set(layer.id, { opacity: v / 100 })}
      />

      {/* C.19 — Uốn cong + Xoay cùng một hàng. */}
      <TwoCol>
        <RulerRow
          label={t('Curve')}
          value={Math.round(layer.curve)}
          min={-100}
          max={100}
          origin={0}
          format={(v) => (v === 0 ? t('straight') : String(v))}
          onChange={(v) => set(layer.id, { curve: v })}
        />
        <RulerRow
          label={t('Rotation')}
          value={Math.round(layer.rotation)}
          min={-180}
          max={180}
          origin={0}
          disabled={khoaVT}
          format={(v) => `${v}°`}
          onChange={(v) => set(layer.id, { rotation: v })}
        />
      </TwoCol>
    </div>
  );
}

/**
 * Ba vị trí nét — cùng một control cho viền chữ (C.16) và viền ảnh (D.24), nên hai chỗ không
 * bao giờ lệch chữ hay lệch thứ tự. Thứ tự Inside · Center · Outside đọc từ trong ra ngoài.
 */
function StrokePosRow({
  value,
  onChange,
  exclude,
  note,
}: {
  value: StrokePos | undefined;
  onChange: (p: StrokePos) => void;
  /** Vị trí KHÔNG dựng được cho trường hợp này — bỏ hẳn khỏi hàng, kèm `note` nói vì sao. */
  exclude?: readonly StrokePos[];
  note?: string;
}) {
  const t = useT();
  const LABEL: Record<StrokePos, string> = {
    inside: t('Inside'),
    center: t('Center'),
    outside: t('Outside'),
  };
  const options = STROKE_POSITIONS.filter((p) => !exclude?.includes(p));
  const current = value ?? 'center';
  return (
    <div className="min-w-0">
      <div className="mb-1 truncate text-body text-ink-soft">{t('Stroke position')}</div>
      <SegmentedControl
        size="sm"
        fullWidth
        options={options.map((p) => ({ value: p, label: LABEL[p] }))}
        // Giá trị bị loại thì hiện cái đang THỰC SỰ được vẽ (center) — segmented không được
        // sáng ở một ô không còn tồn tại.
        value={options.includes(current) ? current : 'center'}
        onChange={onChange}
      />
      {note ? <p className="mt-1 text-caption text-ink-soft">{note}</p> : null}
    </div>
  );
}

/** Cột Blend đứng một mình — để ghép vào bất kỳ hàng 2 cột nào (C.17). */
function BlendCol({ layer, set }: { layer: DesignLayer; set: SetLayer }) {
  const t = useT();
  return (
    <div className="min-w-0">
      <div className="mb-1 truncate text-body text-ink-soft">{t('Blend')}</div>
      <select
        aria-label={t('Blend mode')}
        value={layer.blend}
        onChange={(e) => set(layer.id, { blend: e.target.value as DesignLayer['blend'] })}
        className="h-7 w-full rounded-control bg-sunken px-2 text-body"
      >
        {/* LAYER-PRO: cùng MỘT danh sách với đầu bảng Layer (16 mode, nhóm như Photoshop). */}
        <BlendOptions />
      </select>
    </div>
  );
}

/**
 * Shape: change shape (the 70-shape picker, same one as Add layer) → corner-radius ruler (ONLY for
 * shapes in CORNER_SHAPE_IDS — on others the slider would be a dead control) → fill palette +
 * gradient → vector stroke (the path's own stroke, not fx.border) → flip.
 */
function ShapeProps({ layer, set }: { layer: ShapeLayer; set: SetLayer }) {
  const t = useT();
  const lang = useLang();
  const [changing, setChanging] = React.useState(false);
  const def = shapeById(layer.shapeId);
  const cdef = catalogShapeById(layer.shapeId);
  const shapeLabel = cdef ? pickEngineText(lang, cdef.label, cdef.label_en) : def.label;
  const hasCorner = (CORNER_SHAPE_IDS as readonly string[]).includes(layer.shapeId);
  const outlineOnly = def.outlineOnly === true;

  return (
    <div className="flex flex-col gap-1">
      <Row label={t('Shape')}>
        <button
          type="button"
          aria-expanded={changing}
          title={t('Change the shape — the layer keeps its position and colors')}
          onClick={() => setChanging(!changing)}
          className="flex items-center gap-2 rounded-control bg-sunken px-2 py-1 text-body hover:bg-sunken/70"
        >
          <svg width={16} height={16} viewBox="0 0 100 100" aria-hidden="true">
            <path
              d={def.path}
              fill={outlineOnly ? 'none' : 'currentColor'}
              stroke={outlineOnly ? 'currentColor' : 'none'}
              strokeWidth={6}
            />
          </svg>
          <span className="max-w-28 truncate">{shapeLabel}</span>
          <ChevronDown className="size-3.5 text-ink-soft" />
        </button>
      </Row>
      {changing ? (
        <ShapePicker
          onPick={(s) => {
            /* Đổi hình GIỮ vị trí/màu/hiệu ứng — chỉ hình học đổi. cornerRadius về null để
               hình mới nhận bo góc mặc định CỦA NÓ thay vì thừa số của hình cũ. */
            set(layer.id, { shapeId: s.id, cornerRadius: null, name: s.label });
            setChanging(false);
          }}
        />
      ) : null}

      {hasCorner ? (
        <RulerRow
          label={t('Corner radius')}
          value={Math.round(layer.cornerRadius ?? getDefaultCornerRadius(layer.shapeId as CatalogShapeId, 100, 100))}
          min={0}
          max={50}
          origin={getDefaultCornerRadius(layer.shapeId as CatalogShapeId, 100, 100)}
          onChange={(v) => set(layer.id, { cornerRadius: v })}
        />
      ) : null}

      {!outlineOnly ? (
        <DesignColorSection
          label={t('Fill color')}
          value={layer.fill === 'transparent' ? '#000000' : layer.fill}
          onChange={(hex) => set(layer.id, { fill: hex })}
          gradient={{
            to: layer.gradientTo,
            angle: layer.gradientAngle,
            onToggle: () => set(layer.id, { gradientTo: layer.gradientTo ? null : '#ff6a00' }),
            onTo: (hex) => set(layer.id, { gradientTo: hex }),
            onAngle: (deg) => set(layer.id, { gradientAngle: deg }),
          }}
        />
      ) : null}

      {/* Viền của shape là STROKE của chính path (đúng nét theo hình), không phải fx.border.
          Hình chỉ-nét (Đường kẻ): nét LÀ hình — không có công tắc tắt, chỉ có màu + độ dày. */}
      {outlineOnly ? (
        <div className="flex flex-col gap-1.5 py-1">
          <ColorPickerPopover
            value={layer.strokeColor}
            label={t('Line color')}
            onChange={(hex) => set(layer.id, { strokeColor: hex })}
          />
          <RulerRow
            label={t('Line width')}
            value={Math.max(1, layer.strokeW)}
            min={1}
            max={12}
            origin={3}
            format={(v) => `${v}px`}
            onChange={(v) => set(layer.id, { strokeW: v })}
          />
        </div>
      ) : (
        <>
          <ToggleRow
            name={t('Border')}
            on={layer.strokeW > 0}
            onToggle={() => set(layer.id, { strokeW: layer.strokeW > 0 ? 0 : 3 })}
          />
          {layer.strokeW > 0 ? (
            <div className="flex flex-col gap-1.5 rounded-control bg-sunken/50 p-2">
              <ColorPickerPopover
                value={layer.strokeColor}
                label={t('Border color')}
                onChange={(hex) => set(layer.id, { strokeColor: hex })}
              />
              <RulerRow
                label={t('Border width')}
                value={layer.strokeW}
                min={1}
                max={8}
                origin={3}
                format={(v) => `${v}px`}
                onChange={(v) => set(layer.id, { strokeW: v })}
              />
            </div>
          ) : null}
        </>
      )}

      <Row label={t('Flip')}>
        <div className="flex items-center gap-0.5">
          <ToggleIconButton on={layer.flipH} label={t('Flip horizontally')} onClick={() => set(layer.id, { flipH: !layer.flipH })}>
            <FlipHorizontal2 />
          </ToggleIconButton>
          <ToggleIconButton on={layer.flipV} label={t('Flip vertically')} onClick={() => set(layer.id, { flipV: !layer.flipV })}>
            <FlipVertical2 />
          </ToggleIconButton>
        </div>
      </Row>

      <BlendOpacityRow layer={layer} set={set} />
      <RotationRow layer={layer} set={set} />
    </div>
  );
}

/**
 * Ảnh — vòng 4: Bo góc + Xoay MỘT hàng (D.20) · tách nền chạy engine thật (D.21) · cắt tự do
 * (D.22) · lật (D.23). Viền + vị trí nét (D.24) nằm trong khối FxRows chung phía sau.
 */
function ImageProps({
  layer,
  set,
  cropping,
  onCrop,
}: {
  layer: ImageLayer;
  set: SetLayer;
  cropping: boolean;
  onCrop: (on: boolean) => void;
}) {
  const t = useT();
  const khoaVT = React.useContext(KhoaViTriCtx);
  const c = cropOf(layer);
  const cropped = c.l + c.r + c.t + c.b > 0.001;
  return (
    <div className="flex flex-col gap-1">
      {/* D.20 — Bo góc + Xoay cùng một hàng. */}
      <TwoCol>
        <RulerRow
          label={t('Corner radius')}
          value={Math.round(layer.radius)}
          min={0}
          max={50}
          origin={8}
          format={(v) => `${v}%`}
          onChange={(v) => set(layer.id, { radius: v })}
        />
        <RulerRow
          label={t('Rotation')}
          value={Math.round(layer.rotation)}
          min={-180}
          max={180}
          origin={0}
          disabled={khoaVT}
          format={(v) => `${v}°`}
          onChange={(v) => set(layer.id, { rotation: v })}
        />
      </TwoCol>

      <BlendOpacityRow layer={layer} set={set} />

      {/* D.21 — nối thẳng matting của engine, hết nút mờ. */}
      <RemoveBgButton src={layer.src} onDone={(next) => set(layer.id, { src: next })} />

      {/* D.22 — bật chế độ cắt là tay nắm hiện NGAY TRÊN ẢNH (4 mép + 4 góc); panel chỉ giữ
          công tắc và nút trả về nguyên khổ. Vùng cắt lưu trong layer (`crop`). */}
      <div className="flex items-center gap-1">
        <Button
          variant={cropping ? 'primary' : 'secondary'}
          size="sm"
          className="flex-1"
          disabled={khoaVT && !cropping}
          title={t('Drag the edges or corners on the photo to crop this layer')}
          onClick={() => onCrop(!cropping)}
        >
          <CropIcon className="size-4" /> {cropping ? t('Done cropping') : t('Free crop')}
        </Button>
        {cropped ? (
          <Button
            variant="ghost"
            size="sm"
            title={t('Restore the full image')}
            onClick={() => set(layer.id, { crop: { ...NO_CROP } })}
          >
            {t('Reset crop')}
          </Button>
        ) : null}
      </div>
      {cropped ? (
        <p className="text-caption text-ink-soft">
          {t('Cropped to {w}% × {h}% of the original', {
            w: Math.round((1 - c.l - c.r) * 100),
            h: Math.round((1 - c.t - c.b) * 100),
          })}
        </p>
      ) : null}

      {/* D.23 — lật ảnh, cùng cặp nút với shape. */}
      <Row label={t('Flip')}>
        <div className="flex items-center gap-0.5">
          <ToggleIconButton
            on={layer.flipH === true}
            label={t('Flip horizontally')}
            onClick={() => set(layer.id, { flipH: !layer.flipH })}
          >
            <FlipHorizontal2 />
          </ToggleIconButton>
          <ToggleIconButton
            on={layer.flipV === true}
            label={t('Flip vertically')}
            onClick={() => set(layer.id, { flipV: !layer.flipV })}
          >
            <FlipVertical2 />
          </ToggleIconButton>
        </div>
      </Row>
    </div>
  );
}

/** Emoji: change emoji (the full picker, same one as Add layer) + size ruler; Blend+Opacity and
 *  the effect toggles are appended by the shared block. */
/* ================================================================================================
 * PROPERTIES CỦA LAYER VẼ (đợt công cụ vẽ 01/08/2026)
 * ================================================================================================
 * "khi ở chế độ vẽ, properties cho chọn chế độ cọ, các loại đầu cọ, size cọ, màu, độ blur,
 * opacity gì đó, và thêm nhiều chức năng cần thiết nữa" — nguyên văn.
 *
 * Bố cục theo đúng thứ tự tay người dùng đi: BẬT CỌ → cọ hay tẩy → đầu cọ → cỡ → màu → độ mềm →
 * độ đậm → hoàn tác/xoá. Ba thứ THÊM so với danh sách, mỗi thứ một lý do:
 *   · Undo/Redo buttons for strokes in the panel: they drive the shared undo stack (one stroke =
 *     one step), and they are clickable, not only ⌘Z, because a feature that exists only as a
 *     shortcut is a feature half the users never find.
 *   · Xoá hết nét: sau vài chục nét thì hoàn tác từng cái là một cực hình; và nó KHÁC xoá layer
 *     (giữ lại tên, thứ tự z, blend, bóng đã chỉnh).
 *   · Đảo màu cọ ↔ trắng/đen nhanh thì KHÔNG làm: bảng màu Design đã có sẵn hai ô đó ở đầu bảng.
 */

/*
 * ── BA PRESET ĐẦU CỌ ĐÃ ĐI ĐÂU (01/08/2026, đợt thanh cọ) ───────────────────────────────────
 * Bản trước bày ba preset «Tròn mềm / Tròn cứng / Vuông» ghi một lượt `tip` + `soft`. Chúng bị
 * gỡ vì giờ đã có thứ NÓI ĐÚNG hơn về cùng chuyện đó: DÃY BÚT (`lib/brushKit.ts`), trong đó
 * "tròn mềm" là Cọ lông, "tròn cứng" là Bút kim, "vuông" là Bút dạ quang — kèm cả độ ráp, độ
 * trong và mức ăn theo tốc độ mà ba preset kia không mang nổi.
 *
 * Giữ cả hai là để hai bộ điều khiển ghi lên CÙNG hai trường (`tip`, `soft`) mà không cái nào
 * biết cái kia: bấm "Vuông" xong dãy bút vẫn sáng ở "Bút chì" và nét ra vuông — đúng loại mâu
 * thuẫn im lặng mà repo này đã thề không có. Dãy chọn bút dưới đây thay chỗ chúng.
 */

/**
 * MỘT ICON PHẲNG CHO MỖI CÂY BÚT DỰNG SẴN (02/08).
 *
 * Lấy thẳng từ `lucide-react` — bộ hình mà cả app đang dùng — chứ không tự vẽ thêm một bộ thứ
 * hai: tám cái nút này ngồi cùng một panel với ba chục nút lucide khác, và một bộ hình tự vẽ có
 * độ dày nét lệch đi 0.2px là nhìn ra ngay ở cỡ 16px. Đây cũng là câu trả lời cho *"design đơn
 * giản lại… nếu đã ko làm đc kĩ đẹp thì làm simple"*.
 *
 * Khoá là id cây bút DỰNG SẴN. Bút tự đặt tra qua `baseKitId` nên bản sao của cọ lông vẫn mang
 * icon cọ lông — người ta nhớ cây bút của mình bằng dáng, không bằng tên.
 */
const KIT_ICON: Record<string, React.ReactElement> = {
  pencil: <Pencil />, // bút chì
  ink: <PenLine />, // bút kim — nét mảnh nhất dãy
  highlighter: <Highlighter />, // bút dạ quang
  eraser: <Eraser />, // tẩy
  charcoal: <PencilLine />, // bút chì than — cùng họ bút chì, vệt đậm hơn
  fountain: <PenTool />, // bút mực ngòi
  brush: <Brush />, // cọ lông
  wide: <PaintbrushVertical />, // bút lông dày — bản to nhất dãy
};

function PaintProps({
  layer,
  set,
  brush,
  setBrush,
  exportMin,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClear,
}: {
  layer: PaintLayer;
  set: SetLayer;
  brush: BrushSettings;
  setBrush: (patch: Partial<BrushSettings>) => void;
  /** Cạnh ngắn ảnh xuất — để quy cỡ cọ % ra px thật; null khi chưa đọc được meta. */
  exportMin: number | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
}) {
  const t = useT();
  const lang = useLang();
  /* NGUỒN DUY NHẤT của "đang cầm cây nào" là `useBrushKits` (`lib/brushKit.ts`). Panel không giữ
     bản sao nào — kể cả sau khi thanh cọ nổi trên ảnh bị gỡ (02/08) và panel thành chỗ chọn cọ
     duy nhất, chỗ này vẫn không được phép nuôi state riêng: mặt vẽ trên ảnh cũng đọc chính
     `useBrushKits` để đóng dấu họ cọ vào từng nét. */
  const { kits, active, activeId } = useBrushKits();
  const erasing = brush.mode === 'erase';
  const blocked = layer.locked || layer.lockPx ? t('locked') : !layer.visible ? t('hidden') : null;

  /** Sửa một con số: ghi vào CÂY BÚT (để nó nhớ) và vào số ĐANG CẦM (để nét sau ăn ngay). */
  const tune = (patch: { r?: number; opacity?: number; soft?: number }) => {
    tweakKit(activeId, patch);
    setBrush(patch);
  };

  return (
    <div className="flex flex-col gap-1">
      {/* ── CÙNG KHUÔN CỌ VỚI CẢ RETOUCH (04/09, `ui/BrushToolbar`) ──────────────────────────
              Hàng trên: CÔNG TẮC CHẾ ĐỘ VẼ — trọn dòng, đầu tiên, và đổi hẳn màu khi bật: đang
              cầm cọ thì mọi cú kéo trên ảnh là một nét chứ không phải một cú dời layer, đó là
              một sự đổi trạng thái của cả cái chuột nên nó phải nhìn thấy được từ xa. Ba mẹo
              (Alt lật cọ↔tẩy · Shift kẻ thẳng · ⌘Z lùi nét) từng đứng thường trực hai dòng
              dưới nút — nay vào chấm «?» cạnh nút (luật chữ gọn, `check:chu`): người hỏi một
              lần rồi thôi, không cần đọc lại mỗi lần mở lớp vẽ.

              Hàng dưới: DÃY BÚT — CHỖ DUY NHẤT CHỌN CỌ (02/08). Thanh cọ nổi giữa ảnh đã gỡ;
              nguyên văn: *"chỉ cần nằm trong panel và design đơn giản lại… nếu đã ko làm đc kĩ
              đẹp thì làm simple"*. Nên dãy này là ICON PHẲNG một nét, KHÔNG chữ, KHÔNG hình 3D
              — cùng ngôn ngữ hình với mọi nút khác của app. Tên đầy đủ nằm ở `title` +
              `aria-label`.

              Cục tẩy là MỘT CÂY trong dãy chứ không phải một công tắc riêng: một cái công tắc
              «cọ/tẩy» đứng cạnh một dãy bút đã có sẵn cây tẩy là hai đường tới cùng một trạng
              thái, và hai đường thì sớm muộn lệch nhau. Cục tẩy vẫn chỉ khoét CHÍNH lớp này.

              NÚT **+** VÀ NÚT XOÁ ở `trailing` (mép phải), vì trước chúng chỉ sống trên thanh
              nổi — gỡ thanh mà không dời chúng là lặng lẽ lấy mất khả năng tự thêm cọ. Khe hàng
              là `gap-1` theo khuôn chung; ở khổ bảng 320px tám cây bút + «+» có thể rơi «+»
              xuống dòng hai — thanh `flex-wrap` và «+» canh phải nên vẫn đọc là cùng một dãy. */}
      <BrushToolbar
        action={{
          on: brush.on,
          label: t('Draw'),
          onLabel: t('Drawing — click to stop'),
          icon: <Brush />,
          title: brush.on
            ? t('Leave the brush — dragging on the photo moves layers again')
            : t('Enter the brush — dragging on the photo paints on this layer'),
          onToggle: () => setBrush({ on: !brush.on }),
        }}
        aside={
          <InfoDot label={t('About drawing')}>
            {t('Hold Alt to flip brush ↔ eraser for one stroke · hold Shift for a straight line · Cmd/Ctrl+Z undoes a stroke')}
            {/* HM-RT-30 — hai tay cầm đổi cỡ/độ mềm từ trên ảnh (`MatVe.PaintSurface`). */}
            <span className="mt-1 block">
              {t('Brush size: [ ] or right-drag sideways on the photo · softness: Shift+[ ] or Shift+right-drag')}
            </span>
          </InfoDot>
        }
        tools={kits.map((k) => ({
          value: k.id,
          label: kitLabel(k, lang),
          icon: KIT_ICON[baseKitId(k)] ?? <Brush />,
        }))}
        value={activeId}
        onChange={(id) => {
          const k = kits.find((x) => x.id === id);
          if (!k) return;
          selectKit(k.id);
          setBrush(brushPatchOf(k));
        }}
        trailing={
          <>
            <IconButton
              size="md"
              variant="ghost"
              aria-label={t('Add a custom brush')}
              title={t('Add a custom brush — a copy of the pen you are holding')}
              onClick={() => {
                const id = addCustomKit(active, { vi: 'Cọ', en: 'Brush' });
                const made = allKits().find((k) => k.id === id);
                if (made) setBrush(brushPatchOf(made));
              }}
            >
              <Plus />
            </IconButton>
            {active.builtIn ? null : (
              <IconButton
                size="md"
                variant="ghost"
                aria-label={t('Delete this brush')}
                title={t('Delete this brush — the built-in pens cannot be deleted')}
                onClick={() => {
                  /* `removeKit` trả tay về cây Bút chì. Nạp bộ số của nó NGAY trong tay bấm chứ
                     không nhờ effect: effect chạy sau khi React commit, nên trong đúng khung hình
                     đó mặt vẽ vẫn cầm bộ số của cây bút vừa bị xoá. */
                  removeKit(activeId);
                  const back = allKits().find((k) => k.id === 'pencil');
                  if (back) setBrush(brushPatchOf(back));
                }}
              >
                <Trash2 />
              </IconButton>
            )}
          </>
        }
      />
      {brush.on && blocked ? (
        <p className="text-caption text-warn-ink">
          {t('This layer is {state} — nothing will be drawn until you change that', { state: blocked })}
        </p>
      ) : null}

      {/* Brush size = DIAMETER as % of the frame's short edge, plus px on the exported image — the
          same way the logo area reads size. % is the only number true in both the preview and an
          8000px image. */}
      <RulerRow
        label={`${t('Brush size')} · ${kitLabel(active, lang)}`}
        value={Math.round(brush.r * 200 * 10) / 10}
        min={Math.round(BRUSH_R_MIN * 200 * 10) / 10}
        max={Math.round(BRUSH_R_MAX * 200)}
        step={0.1}
        origin={3.2}
        format={(v) => `${v}% ≈ ${exportMin ? `${Math.round((v / 100) * exportMin)}px` : '—'}`}
        onChange={(v) => tune({ r: v / 200 })}
      />

      {/* Màu KHÔNG hiện ở chế độ tẩy: cục tẩy không có màu, bày ra là hứa một thứ không có.
          `defaultOpen` — lệnh 02/08: màu cọ là thứ chọn TRƯỚC khi vẽ nên bảng màu mở sẵn; xem
          khối ghi chú của chính prop đó trong `DesignColorList.tsx`. Đóng lại được như thường. */}
      {erasing ? null : (
        <DesignColorSection
          label={t('Brush color')}
          value={brush.color}
          onChange={(hex) => setBrush({ color: hex })}
          defaultOpen
        />
      )}

      <TwoCol>
        <RulerRow
          label={t('Edge softness')}
          value={Math.round(brush.soft * 100)}
          min={0}
          max={100}
          origin={60}
          format={(v) => `${v}%`}
          onChange={(v) => tune({ soft: v / 100 })}
        />
        <RulerRow
          label={t('Brush opacity')}
          value={Math.round(brush.opacity * 100)}
          min={1}
          max={100}
          origin={100}
          format={(v) => `${v}%`}
          onChange={(v) => tune({ opacity: v / 100 })}
        />
      </TwoCol>

      {/* HM-RT-30 — làm mượt kiểu dây kéo. Không ghi vào cây bút: đó là thói tay người vẽ, đổi bút
          không được đổi nó (xem `lib/coMuot.ts`). */}
      <ThanhLamMuot congCu="thietKe.ve" />

      {/* ── HOÀN TÁC / LÀM LẠI / XOÁ HẾT ─────────────────────────────────────────────────── */}
      <div className="mt-2 flex items-center gap-1">
        <IconButton
          aria-label={t('Undo')}
          title={t('Undo the last step — brush strokes share one history with every other edit (Cmd/Ctrl+Z)')}
          variant="ghost"
          size="sm"
          disabled={!canUndo}
          onClick={onUndo}
        >
          <Undo2 />
        </IconButton>
        <IconButton
          aria-label={t('Redo')}
          title={t('Redo (Shift+Cmd/Ctrl+Z)')}
          variant="ghost"
          size="sm"
          disabled={!canRedo}
          onClick={onRedo}
        >
          <Redo2 />
        </IconButton>
        {/* «Strokes: N» chứ không «N strokes»: tiếng Anh cần hai dạng số ít/số nhiều mà tiếng
            Việt thì không, và một khoá dịch phải phục vụ cả hai — "1 strokes" là lỗi hiện ngay
            ở nét đầu tiên. Dạng nhãn-hai-chấm đúng ở mọi con số trong cả hai thứ tiếng. */}
        <span className="min-w-0 flex-1 truncate text-caption text-ink-soft">
          {t('Strokes: {count}', { count: layer.strokes.length })}
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={!layer.strokes.length}
          title={t('Erase every stroke on this layer — the layer itself stays')}
          onClick={onClear}
        >
          <Trash2 className="size-4" /> {t('Clear')}
        </Button>
      </div>

      {/* Blend + độ mờ của CẢ LỚP — khác «Brush opacity» ở trên (độ đậm của từng nét). Hai con
          số này nhân nhau, đúng như Photoshop: nét 50% trên lớp 50% ra 25%. */}
      <BlendOpacityRow layer={layer} set={set} />
    </div>
  );
}

function EmojiProps({ layer, set }: { layer: EmojiLayer; set: SetLayer }) {
  const t = useT();
  const [changing, setChanging] = React.useState(false);
  return (
    <div className="flex flex-col gap-1">
      <Row label={t('Emoji')}>
        <button
          type="button"
          aria-expanded={changing}
          title={t('Change the emoji — the layer keeps its position and size')}
          onClick={() => setChanging(!changing)}
          className="flex items-center gap-1.5 rounded-control bg-sunken px-2 py-0.5 hover:bg-sunken/70"
        >
          <span className="text-glyph">{layer.char}</span>
          <ChevronDown className="size-3.5 text-ink-soft" />
        </button>
      </Row>
      {changing ? (
        <EmojiPicker
          onPick={(c) => {
            set(layer.id, { char: c, name: c });
            setChanging(false);
          }}
        />
      ) : null}
      <RulerRow
        label={t('Emoji size')}
        value={Math.round(layer.size * 100)}
        min={4}
        max={80}
        origin={14}
        format={(v) => `${v}%`}
        onChange={(v) => set(layer.id, { size: v / 100 })}
      />
      <BlendOpacityRow layer={layer} set={set} />
      <RotationRow layer={layer} set={set} />
    </div>
  );
}
