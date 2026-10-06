/**
 * FONT CATALOG — danh mục font HỆ THỐNG cho dropdown chọn font của tab Design.
 *
 * DECISION (Boss): fonts are not copied into the app — the system fonts are used directly
 * (this replaced a plan to bundle 36 Vietnamese-ready fonts).
 * → App KHÔNG bundle file font nào; danh mục dưới đây là bộ TUYỂN CHỌN font có sẵn
 *   trên macOS + web-safe, đủ phủ các vai (sans / serif / display / viết tay / mono).
 *
 * VÌ SAO tuyển chọn tay thay vì liệt kê toàn bộ font máy:
 *   - Web API duy nhất liệt kê được TOÀN BỘ font máy là `queryLocalFonts()` — chỉ có
 *     trên Chromium, cần permission "local-fonts" + user gesture. App chạy trong WKWebView
 *     (Tauri/macOS) KHÔNG có API này → đường liệt kê tự động hiện tại là ngõ cụt.
 *   - Danh sách cố định thì demo font (render tên bằng chính font đó — feedback A.1)
 *     hoạt động ngay bằng CSS thuần, không permission, không async.
 *   ĐƯỜNG NÂNG CẤP SAU (ghi lại để vòng tới cân nhắc, CHƯA làm): nếu app có bản chạy
 *   trong Chrome, gọi `const list = await queryLocalFonts()` trong click handler
 *   → list là [{ family, fullName, postscriptName, style }] → merge vào catalog này
 *   với source: 'system'.
 *
 * CHƯA AI IMPORT FILE NÀY — cố ý (data chuẩn bị sẵn). Vòng sửa Properties import:
 *
 *   import { FONT_CATALOG, FONT_GROUPS, isFontAvailable, FONT_DEMO_TEXT } from '../lib/fontCatalog';
 *   // dropdown: FONT_GROUPS.map(g => FONT_CATALOG.filter(f => f.group === g.id && isFontAvailable(f)))
 *   // demo từng dòng: <span style={{ fontFamily: f.family }}>{f.label} — {FONT_DEMO_TEXT}</span>
 *
 * LƯU Ý TIẾNG VIỆT: nhiều font display/script của macOS (Impact, Copperplate,
 * Marker Felt, Snell Roundhand…) THIẾU glyph có dấu — browser tự fallback TỪNG KÝ TỰ
 * sang font khác nên chữ có dấu sẽ "lệch tông" giữa câu. Không lọc bỏ chúng (tiêu đề
 * tiếng Anh vẫn cần), nhưng demo text có dấu để Đại ca thấy ngay font nào ăn tiếng Việt.
 */

/** 'app' giữ chỗ cho kịch bản sau này Đại ca đổi ý bundle font — interface khỏi phải sửa. */
export type FontSource = 'system' | 'app';

export type FontGroupId = 'sans' | 'serif' | 'display' | 'script' | 'mono';

export interface FontGroup {
  id: FontGroupId;
  label: string;
  label_en: string;
}

/** Thứ tự nhóm trong dropdown — sans trước vì ảnh TVC dùng nhiều nhất. */
export const FONT_GROUPS: readonly FontGroup[] = [
  { id: 'sans',    label: 'Không chân',  label_en: 'Sans serif' },
  { id: 'serif',   label: 'Có chân',     label_en: 'Serif' },
  { id: 'display', label: 'Trang trí',   label_en: 'Display' },
  { id: 'script',  label: 'Viết tay',    label_en: 'Script' },
  { id: 'mono',    label: 'Đơn cách',    label_en: 'Monospace' },
];

export interface FontDef {
  id: string;
  /** Tên hiện trong dropdown — dropdown render nhãn này bằng CHÍNH `family` để làm demo. */
  label: string;
  /** Chuỗi CSS đầy đủ, CÓ fallback — gán thẳng vào font-family / TextLayer.font. */
  family: string;
  /**
   * Tên family ĐƠN để dò máy có font không (document.fonts.check). Không khai báo
   * = luôn coi như có (dành cho mục toàn generic/system-ui — check kiểu gì cũng true).
   */
  probe?: string;
  source: FontSource;
  group: FontGroupId;
  /** Chỉ có khi source 'app': đường dẫn public của file font. Hiện không dùng. */
  file?: string;
}

/**
 * Chuỗi demo cho dropdown: có chữ HOA/thường + đủ dấu tiếng Việt để lộ ngay font
 * nào thiếu glyph Việt (ký tự thiếu sẽ nhảy sang font fallback, nhìn là thấy lệch).
 */
export const FONT_DEMO_TEXT = 'Aa Bb Đđ Ăă Ơơ 09';

export const FONT_CATALOG: readonly FontDef[] = [
  /* --- Không chân --- */
  { id: 'system-default',  label: 'Mặc định máy',    family: 'system-ui, -apple-system, "Segoe UI", sans-serif',                    source: 'system', group: 'sans' },
  { id: 'sf-pro',          label: 'SF Pro',          family: '"SF Pro Display", "SF Pro Text", -apple-system, system-ui, sans-serif', probe: 'SF Pro Display', source: 'system', group: 'sans' },
  { id: 'helvetica-neue',  label: 'Helvetica Neue',  family: '"Helvetica Neue", Helvetica, Arial, sans-serif',                      probe: 'Helvetica Neue', source: 'system', group: 'sans' },
  { id: 'arial',           label: 'Arial',           family: 'Arial, "Helvetica Neue", sans-serif',                                 probe: 'Arial',          source: 'system', group: 'sans' },
  { id: 'avenir-next',     label: 'Avenir Next',     family: '"Avenir Next", Avenir, system-ui, sans-serif',                        probe: 'Avenir Next',    source: 'system', group: 'sans' },
  { id: 'futura',          label: 'Futura',          family: 'Futura, "Trebuchet MS", sans-serif',                                  probe: 'Futura',         source: 'system', group: 'sans' },
  { id: 'gill-sans',       label: 'Gill Sans',       family: '"Gill Sans", "Trebuchet MS", sans-serif',                             probe: 'Gill Sans',      source: 'system', group: 'sans' },
  { id: 'optima',          label: 'Optima',          family: 'Optima, Candara, sans-serif',                                         probe: 'Optima',         source: 'system', group: 'sans' },
  { id: 'verdana',         label: 'Verdana',         family: 'Verdana, Geneva, sans-serif',                                         probe: 'Verdana',        source: 'system', group: 'sans' },
  { id: 'tahoma',          label: 'Tahoma',          family: 'Tahoma, Verdana, sans-serif',                                         probe: 'Tahoma',         source: 'system', group: 'sans' },
  { id: 'trebuchet',       label: 'Trebuchet MS',    family: '"Trebuchet MS", Tahoma, sans-serif',                                  probe: 'Trebuchet MS',   source: 'system', group: 'sans' },

  /* --- Có chân --- */
  { id: 'georgia',             label: 'Georgia',             family: 'Georgia, "Times New Roman", serif',                probe: 'Georgia',             source: 'system', group: 'serif' },
  { id: 'times-new-roman',     label: 'Times New Roman',     family: '"Times New Roman", Times, serif',                  probe: 'Times New Roman',     source: 'system', group: 'serif' },
  { id: 'palatino',            label: 'Palatino',            family: 'Palatino, "Palatino Linotype", "Book Antiqua", serif', probe: 'Palatino',        source: 'system', group: 'serif' },
  { id: 'baskerville',         label: 'Baskerville',         family: 'Baskerville, "Times New Roman", serif',            probe: 'Baskerville',         source: 'system', group: 'serif' },
  { id: 'didot',               label: 'Didot',               family: 'Didot, "Bodoni MT", "Times New Roman", serif',     probe: 'Didot',               source: 'system', group: 'serif' },
  { id: 'hoefler-text',        label: 'Hoefler Text',        family: '"Hoefler Text", Georgia, serif',                   probe: 'Hoefler Text',        source: 'system', group: 'serif' },
  { id: 'american-typewriter', label: 'American Typewriter', family: '"American Typewriter", "Courier New", serif',      probe: 'American Typewriter', source: 'system', group: 'serif' },
  { id: 'rockwell',            label: 'Rockwell',            family: 'Rockwell, "American Typewriter", serif',           probe: 'Rockwell',            source: 'system', group: 'serif' },

  /* --- Trang trí --- */
  { id: 'impact',        label: 'Impact',        family: 'Impact, "Arial Black", sans-serif',        probe: 'Impact',        source: 'system', group: 'display' },
  { id: 'arial-black',   label: 'Arial Black',   family: '"Arial Black", Impact, sans-serif',        probe: 'Arial Black',   source: 'system', group: 'display' },
  { id: 'copperplate',   label: 'Copperplate',   family: 'Copperplate, Georgia, serif',              probe: 'Copperplate',   source: 'system', group: 'display' },
  { id: 'phosphate',     label: 'Phosphate',     family: 'Phosphate, Impact, sans-serif',            probe: 'Phosphate',     source: 'system', group: 'display' },
  { id: 'chalkboard-se', label: 'Chalkboard SE', family: '"Chalkboard SE", "Comic Sans MS", cursive', probe: 'Chalkboard SE', source: 'system', group: 'display' },
  { id: 'comic-sans',    label: 'Comic Sans MS', family: '"Comic Sans MS", "Chalkboard SE", cursive', probe: 'Comic Sans MS', source: 'system', group: 'display' },
  { id: 'marker-felt',   label: 'Marker Felt',   family: '"Marker Felt", "Comic Sans MS", cursive',  probe: 'Marker Felt',   source: 'system', group: 'display' },

  /* --- Viết tay --- */
  { id: 'snell-roundhand', label: 'Snell Roundhand', family: '"Snell Roundhand", "Apple Chancery", cursive', probe: 'Snell Roundhand', source: 'system', group: 'script' },
  { id: 'apple-chancery',  label: 'Apple Chancery',  family: '"Apple Chancery", "Snell Roundhand", cursive', probe: 'Apple Chancery',  source: 'system', group: 'script' },
  { id: 'bradley-hand',    label: 'Bradley Hand',    family: '"Bradley Hand", "Marker Felt", cursive',       probe: 'Bradley Hand',    source: 'system', group: 'script' },
  { id: 'noteworthy',      label: 'Noteworthy',      family: 'Noteworthy, "Marker Felt", cursive',           probe: 'Noteworthy',      source: 'system', group: 'script' },

  /* --- Đơn cách --- */
  { id: 'menlo',       label: 'Menlo',       family: 'Menlo, Monaco, monospace',        probe: 'Menlo',       source: 'system', group: 'mono' },
  { id: 'monaco',      label: 'Monaco',      family: 'Monaco, Menlo, monospace',        probe: 'Monaco',      source: 'system', group: 'mono' },
  { id: 'sf-mono',     label: 'SF Mono',     family: '"SF Mono", Menlo, monospace',     probe: 'SF Mono',     source: 'system', group: 'mono' },
  { id: 'courier-new', label: 'Courier New', family: '"Courier New", Courier, monospace', probe: 'Courier New', source: 'system', group: 'mono' },
];

/**
 * Máy này có font đó không? — để dropdown ẨN font không có thay vì hiện demo sai
 * (thiếu font thì demo rơi về fallback, người dùng tưởng font trông như vậy thật).
 *
 * Cơ chế: `document.fonts.check('16px "<probe>"')` — family KHÔNG đăng ký qua
 * @font-face sẽ được dò theo font hệ thống: có thật → true, không có → false.
 * Đây là kỹ thuật dò font-máy chuẩn, chạy đồng bộ, không cần permission.
 *
 * try/catch + mặc định true khi lỗi/không có DOM: thà HIỆN THỪA một font (demo hơi sai)
 * còn hơn Ẩn NHẦM cả danh sách khi engine không hỗ trợ check() — dropdown rỗng là bug tệ hơn.
 */
export function isFontAvailable(font: FontDef): boolean {
  if (!font.probe) return true;
  try {
    if (typeof document === 'undefined' || !document.fonts?.check) return true;
    return document.fonts.check(`16px "${font.probe}"`);
  } catch {
    return true;
  }
}

/** Danh sách đã lọc theo máy — tiện cho dropdown gọi một phát. */
export function availableFonts(): FontDef[] {
  return FONT_CATALOG.filter(isFontAvailable);
}

/*
 * ═══ TẬP CON CHO PHỤ ĐỀ — chỉ font CÓ ĐỦ GLYPH TIẾNG VIỆT (đo thật 04/09/2026) ═══
 *
 * Phụ đề đi qua libass, không qua trình duyệt: trình duyệt thiếu glyph thì mượn font khác TỪNG KÝ
 * TỰ (chữ lệch tông nhưng còn đọc được); libass thiếu glyph thì ra Ô VUÔNG trên băng đã giao
 * khách. Nên danh sách này KHÔNG được tuyển bằng mắt — nó được ĐO: một script đo một lượt (không
 * còn trong kho; kết quả chép nguyên bên dưới) đọc bảng `cmap` của mọi font trong
 * /System/Library/Fonts (+Supplemental, /Library/Fonts) và hỏi sáu ký tự khó nhất
 * (ễ U+1EC5 · Đ U+0110 · ư U+01B0 · Ạ U+1EA0 · ỡ U+1EE1 · ỹ U+1EF9).
 *
 * Kết quả đo — ĐỦ: American Typewriter · Arial · Avenir Next · Baskerville · Chalkboard SE ·
 * Courier New · Georgia · Marker Felt · Monaco · Noteworthy · Palatino · Phosphate · Snell
 * Roundhand · Tahoma · Times New Roman · Verdana; Helvetica Neue đủ ở mặt Regular (một mặt
 * phụ thiếu ỡ). THIẾU (bị loại dù trông đẹp): Trebuchet MS · Comic Sans MS · Arial Black ·
 * Impact · Futura · Optima · Gill Sans · Didot · Hoefler · Rockwell · Copperplate · Apple
 * Chancery · Bradley Hand · Menlo (thiếu ễ). `system-default`/`sf-pro` bị loại vì tên family
 * thật của font hệ là `.SF NS` — libass không tra được tên ẩn ấy.
 *
 * ⚠️ Đo trên MÁY NÀY (macOS 27). Máy khách thiếu font thì libass rơi về mặc định IM LẶNG —
 * `isFontAvailable` ẩn font ấy khỏi dropdown là lưới duy nhất; không có lưới nào ở bước nung.
 */
const ID_PHU_DE_VIET: readonly string[] = [
  'helvetica-neue',
  'arial',
  'avenir-next',
  'verdana',
  'tahoma',
  'georgia',
  'times-new-roman',
  'palatino',
  'baskerville',
  'american-typewriter',
  'phosphate',
  'chalkboard-se',
  'marker-felt',
  'snell-roundhand',
  'noteworthy',
  'monaco',
  'courier-new',
];

/** Font dùng được cho phụ đề — thứ tự theo `FONT_CATALOG` (nhóm sans trước). */
export const FONT_PHU_DE_VIET: readonly FontDef[] = FONT_CATALOG.filter((f) =>
  ID_PHU_DE_VIET.includes(f.id),
);

/** Tra một `fontId` trong tập con phụ đề; id lạ (file dự án sửa tay, id đã bỏ) ⇒ `null`. */
export function fontPhuDeTheoId(id: string | undefined | null): FontDef | null {
  if (!id) return null;
  return FONT_PHU_DE_VIET.find((f) => f.id === id) ?? null;
}

