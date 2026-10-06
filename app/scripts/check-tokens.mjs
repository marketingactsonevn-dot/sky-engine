/**
 * GATE KHUÔN — `npm run check:tokens`. Mười bốn luật hình dạng, quét mọi `.tsx` dưới `src/`.
 * (T1–T7 17–29/08 · T8/T9 29/08 · T10/T11 04/09 · T12 08/09 · T13 13/09 · T14 23/09 — xem từng khối bên dưới.)
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * VÌ SAO FILE NÀY LỚN RA (đợt tề chỉnh hệ thống 29/08)
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * Bản đầu (17/08) chỉ canh MỘT lớp lỗi: «token ma» kiểu `text-body-sm` — 28 chỗ ở 8 file, Tailwind
 * lặng lẽ sinh 0 dòng CSS, phần tử render bằng chữ thừa kế và mọi gate khác đều xanh. Lớp lỗi ấy
 * vẫn là luật T1 dưới đây, không đổi một chữ.
 *
 * Đợt 29/08 đo lại TOÀN APP bằng máy quét DOM thật (`scripts/do-khuon.js`, chạy trong Chrome trên
 * cả 4 workspace + 4 Config Hub, đọc `getComputedStyle` chứ không đọc mã nguồn) và tìm ra bốn lớp
 * lỗi mà gate cũ không với tới, vì chúng KHÔNG phải token ma — chúng là số gõ tay hợp lệ với
 * Tailwind nhưng nằm ngoài hệ thống:
 *
 *     19 chỗ `rounded-[Npx]` (N ∈ 2,3,4,5,6,26)     ← ramp cũ dừng ở 10, không có bậc để lấy
 *      3 chỗ `gap-px` / `gap-y-px` (1px)            ← 1 không nằm trên lưới 4px
 *      1 chỗ `pr-7` (28px), hiện trên CẢ BỐN Hub    ← lệch khuôn duy nhất của Control Center
 *      5 chỗ cỡ chữ ngoài thang (`text-[9px]`, `text-sm`, `text-xl`)
 *
 * Chữa xong thì phải GHIM, nếu không lần sau lại mọc — nên sáu luật T2…T7 ra đời. Mỗi luật có
 * ĐỐI CHỨNG ÂM ở cuối file (luật lưới kiểm của kho): gate tự tiêm một chuỗi phạm luật vào chính
 * máy quét của mình rồi ĐÒI nó bắt được. Một máy quét không biết sủa là gate câm — nguy hơn đỏ.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * GATE NÀY KHÔNG CANH GÌ (nói ra để người sau khỏi tưởng nó canh)
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 *   · CHIỀU CAO/RỘNG gõ tay (`h-[2px]`, `max-h-[60vh]`, `aspect-[4/3]`). Chúng KHÔNG phải khoảng
 *     cách bố cục: `h-[2px]` là bề dày một đường dẫn hướng vẽ trên canvas, `max-h-[60vh]` là cái
 *     hãm chiều cao. Lưới 4px nói về khoảng CÁCH giữa các thứ, không nói về bề dày một nét vẽ.
 *     Bề ngang cứng đã có gate riêng: UX-05 trong `check:uxui`.
 *   · MÀU gõ tay. Đo 29/08: 0 chỗ trong mã (hai chỗ `grep` bắt được đều nằm trong chú thích).
 *     Chưa có lớp lỗi thì chưa dựng luật — thêm khi nó xuất hiện.
 *   · Hình dạng ĐO ĐƯỢC (chiều cao thật, tràn, chồng lấp). jsdom không chạy layout và file này
 *     không mở trình duyệt; phép hình dạng sống ở `check:uxui` và các gate đo trong Chrome.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * MỘT ĐIỀU KIỆN ĐÚNG ĐẮN: PHẢI BÓC CHÚ THÍCH TRƯỚC KHI QUÉT
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * Repo này chú thích rất dày, và các chú thích ĐANG TRÍCH DẪN chính những chuỗi bị cấm («bản cũ
 * mang `text-[11px] font-semibold`…»). Quét thô theo dòng thì gate đỏ vì một câu kể chuyện — và
 * cách duy nhất người sau làm nó xanh lại là XOÁ LỜI GIẢI THÍCH. Nên `bocChuThich()` chạy trước
 * mọi luật, và nó có đối chứng âm riêng.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../src', import.meta.url));

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   BẢNG TOKEN — chép từ `src/index.css`. Đổi ở đó thì đổi ở đây, và ngược lại.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

/** T1 · Mọi token chữ index.css sinh ra + hai vai ký-tự-làm-hình. Xem `@theme` và `@utility` ở đó. */
const CO_CHU = new Set([
  // `heading` (18/24/600) is the step between `title` (15) and `display` (28); without it a large
  // dialog title sits only 2px above an option name. It is used for the `<h2>` of `DialogShell` at
  // `xl`/`tao`/`wide`, the lead number of the Render Video summary column and the `<h3>` of
  // `HubMuc` (`LUAT-GIAO-DIEN.md` §1.1 and §Q12).
  'heading',
  'display', 'title', 'body-md', 'body', 'caption', 'label', 'label-xs',
  // Hai NHÃN VIẾT THƯỜNG (29/08): cùng cỡ/dòng/đậm với `label`/`label-xs`, tracking 0. Chúng ra
  // đời vì 86 chuỗi viết thường đang bị giãn như chữ hoa — xem khối `--text-label-lc` ở index.css.
  'label-lc', 'label-xs-lc',
  // Hai token SỐ LIỆU — khai bằng @utility, không qua biến --text-*.
  'mono', 'mono-sm',
  // Hai vai KHÔNG-PHẢI-CHỮ (29/08): một emoji dùng làm hình. Cỡ lấy từ thang ICON.
  'glyph', 'glyph-sm',
]);

/** T1 · `text-*` KHÔNG phải cỡ chữ: màu mực/ngữ nghĩa + tiện ích căn chữ của Tailwind. */
const KHONG_PHAI_CO = new RegExp(
  // `surface`/`canvas`/`sunken`/`hairline`/`stage` là MÀU NỀN nhưng vẫn là màu: `text-surface` (chữ
  // trên nền `bg-ink`) do index.css sinh thật — T1 chỉ bắt token index.css KHÔNG sinh (04/09).
  // `on-brand` (07/09 v10): MỰC ĐẶT TRÊN NỀN `brand` ĐẶC. Không phải một màu cố định —
  // `lib/mauThuongHieu.ts` tính lại nó theo độ sáng của màu chủ đạo người dùng chọn, nên 16 chỗ
  // từng gõ `text-white` cạnh `bg-brand` nay phải dùng token này (một màu chủ đạo sáng + chữ
  // trắng = một cái nút không có chữ, và nút ấy có khi chính là nút mở Config Hub để sửa lại).
  '^(ink|ink-soft|ink-mute|on-brand|brand|brand-ink|danger|danger-ink|danger-fill|warn|warn-ink|ok|' +
  'surface|canvas|sunken|hairline|stage|' +
  'ok-ink|info|info-ink|accent|white|black|transparent|current|inherit|left|center|right|' +
  'justify|start|end|clip|ellipsis|nowrap|wrap|balance|pretty|' +
  // TÊN THUỘC TÍNH CSS trong style-object/chuỗi CSS (không phải class): DesignOverlay dựng
  // text-shadow/-stroke/-transform bằng chuỗi; `align` cùng ca (text-align viết trong chuỗi).
  // `anchor` cùng họ, thêm 05/09: `setAttribute('text-anchor', …)` khi DesignOverlay dựng tài
  // liệu SVG mặt nạ chữ (`svgMatNaChu`) — thuộc tính trình bày của SVG, không phải một class.
  'shadow|stroke|transform|align|anchor)$',
);

/** T2 · Thang cỡ chữ của Tailwind — bị gạch tên khỏi app này (14px và 16px «đọc như trang web»). */
const THANG_TAILWIND = /^(xs|sm|base|lg|xl|[2-9]xl)$/;

/**
 * T3 · 4px grid, per the spacing table in §2 of `docs/LUAT-GIAO-DIEN.md`.
 * `0.5` = 2px is allowed for a segmented track's inset, chip inner padding, and the GAP of a dense
 * repeated list (LutPanel/MakeupPanel/DesignColorList), which used to be `gap-px` (1px, off the
 * scale). `2.5` = 10px is valid only as a control's HORIZONTAL padding.
 */
const BAC_LUOI = new Set(['0', '0.5', '1', '1.5', '2', '2.5', '3', '4', '5', '6', '8', '10']);
const TIEN_TO_LUOI =
  'p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|gap|gap-x|gap-y|space-x|space-y';

/** T4 · Sáu bậc bán kính + viên thuốc + không bo. Mọi bậc đều là số CHẴN; không có bậc lẻ. */
const BAC_GOC = new Set(['nub', 'tick', 'chip', 'control', 'card', 'tray', 'full', 'none']);

/**
 * T5 · Ba tầng NỔI + một bậc LÕM. Xem `@utility shadow-*` trong index.css.
 * `recessed` (05/09) không phải tầng độ cao thứ tư: nó là `inset`, tức nói «vật này LÚN», cùng lý
 * do mà luật này đã tha cho `shadow-[0_0_0_Npx]` (một cái VÒNG cũng không nói gì về độ cao).
 * Một vật lún thì không có gì lún hơn nó — thang ấy có đúng một bậc và sẽ chỉ có một.
 */
const BAC_BONG = new Set(['flat', 'resting', 'raised', 'recessed', 'none']);

/**
 * T6 · Ba utility ĐƯỢC PHÉP đứng cạnh một token chữ, và chỉ ba.
 * `tracking-caps` là modifier duy nhất luật cho phép. `tracking-normal` + `normal-case` là hai cú
 * GỠ THỪA KẾ (letter-spacing và text-transform đều thừa kế; xem InfoDot.tsx). Mọi thứ khác —
 * `font-medium`, `leading-4`, `tracking-wider` — đều SET một biến `--tw-*` mà token chữ đọc qua
 * `var()`, nên nó thắng token trong MỌI thứ tự viết. Hỏng IM LẶNG: đúng class, sai độ đậm.
 */
const MODIFIER_CHO_PHEP = new Set(['tracking-caps', 'tracking-normal']);

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   MÁY QUÉT — sáu hàm THUẦN trên một chuỗi. Gate và đối chứng âm dùng chung đúng thân này.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Bóc `/* … *\/` và `// …` khỏi mã. Thô nhưng đủ: mục tiêu là để một chuỗi bị cấm nằm TRONG lời
 * kể không làm gate đỏ. Chuỗi `'//'` trong URL bị bóc theo — chấp nhận được, vì thứ còn lại chỉ
 * dùng để dò tên class, không dùng để biên dịch.
 */
export function bocChuThich(src) {
  return src
    /* GIỮ NGUYÊN SỐ DÒNG. Một khối `/* … *\/` trải 12 dòng mà thay bằng một dấu cách thì mọi số
       dòng SAU nó lệch đi 11 — gate vẫn bắt đúng lớp lỗi nhưng chỉ sai chỗ, và người đọc báo lỗi
       sẽ mở đúng file, sai dòng, rồi kết luận là gate hỏng. Nên khối bị thay bằng đúng chừng ấy
       ký tự xuống dòng. (Bẫy này tự cắn đợt 29/08: bốn «lỗi» đầu tiên đều là ảo ảnh lệch dòng.) */
    .replace(/\/\*[\s\S]*?\*\//g, (khoi) => khoi.replace(/[^\n]/g, ' '))
    .split('\n')
    .map((d) => d.replace(/\/\/.*$/, ' '))
    .join('\n');
}

/**
 * Bóc CHUỖI NGƯỜI DÙNG ĐỌC. Mọi chữ hiện ra màn hình trong app này đi qua `t(…)` / `tr(…)` (luật
 * i18n của repo), và tiếng Anh có những từ TRÙNG TÊN CLASS: `t('A rounded box behind the text…')`
 * làm luật T4 mắng một câu văn. Nên đối số chuỗi của `t`/`tr` bị thay bằng khoảng trắng — giữ
 * nguyên số dòng, như `bocChuThich`.
 */
export function bocChuNguoiDoc(ma) {
  return ma.replace(/\b(?:t|tr|translate)\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g, (khop) =>
    khop.replace(/[^\n]/g, ' '),
  );
}

/** T1 + T2 · cỡ chữ. */
export function quetChu(ma) {
  const loi = [];
  for (const [i, dong] of ma.split('\n').entries()) {
    for (const m of dong.matchAll(/(?<![\w-])text-\[([^\]]+)\]/g)) {
      if (/^(var|--)/.test(m[1])) continue; // `text-[var(--x)]` là màu động, không phải cỡ
      loi.push([i + 1, m[0], 'T2 cỡ chữ gõ tay — thang chữ có chín bậc, dùng bậc']);
    }
    for (const m of dong.matchAll(/(?<![\w-])text-([a-z][a-z0-9-]*)\b/g)) {
      const t = m[1];
      if (KHONG_PHAI_CO.test(t)) continue;
      if (THANG_TAILWIND.test(t)) {
        loi.push([i + 1, m[0], 'T2 thang cỡ chữ của Tailwind — 14px/16px không có trong app này']);
        continue;
      }
      if (!CO_CHU.has(t)) loi.push([i + 1, m[0], 'T1 token chữ ma — index.css không sinh CSS cho nó']);
    }
  }
  return loi;
}

/** T3 · lưới 4px cho KHOẢNG CÁCH (padding/margin/gap/space). Không đụng h-/w-/inset-. */
export function quetLuoi(ma) {
  const loi = [];
  /* Không có `\b` ở cuối: `p-[13px]` kết thúc bằng `]`, một ký tự KHÔNG-từ, nên `\b` ở đó đòi
     ký tự kế phải là chữ — mà nó là dấu nháy. Chốt bằng «hết class» thay vì bằng ranh giới từ. */
  const re = new RegExp(
    '(?:^|[\\s\'"`])-?(' + TIEN_TO_LUOI + ')-(\\[[^\\]]+\\]|px|[\\d.]+)(?![\\w.[-])',
    'g',
  );
  for (const [i, dong] of ma.split('\n').entries()) {
    for (const m of dong.matchAll(re)) {
      const lop = m[0].trim();
      const v = m[2];
      if (v.startsWith('[')) { loi.push([i + 1, lop, 'T3 khoảng cách gõ tay — lưới 4px có bậc sẵn']); continue; }
      if (v === 'px') { loi.push([i + 1, lop, 'T3 khe 1px — 1 không nằm trên bậc nào; bậc nhỏ nhất là 0.5 (2px)']); continue; }
      if (!BAC_LUOI.has(v)) loi.push([i + 1, lop, `T3 ${Number(v) * 4}px ngoài lưới 4px`]);
    }
  }
  return loi;
}

/** T4 · bán kính. Bắt cả `rounded` trần (Tailwind cho 4px, nhưng đó là số KHÔNG AI CHỌN). */
export function quetGoc(ma) {
  const loi = [];
  for (const [i, dong] of ma.split('\n').entries()) {
    /* Nhóm MẶT (`-t`, `-br`…) chỉ ăn khi SAU NÓ CÒN MỘT GẠCH — nếu không thì `rounded-tick` bị
       đọc thành «mặt trên, không có giá trị» và gate mắng oan một class hợp lệ. */
    for (const m of dong.matchAll(
      /(?<![\w-])rounded(?:-(?:tl|tr|br|bl|ss|se|ee|es|[tbrlse])(?=-))?(-[a-z0-9[\]#.%_-]+)?/g,
    )) {
      const duoi = m[1] ? m[1].slice(1) : null;
      if (duoi === null) { loi.push([i + 1, m[0], 'T4 `rounded` trần — ramp có sáu bậc có tên, chọn một']); continue; }
      if (duoi.startsWith('[')) { loi.push([i + 1, m[0], 'T4 bán kính gõ tay — thêm bậc vào ramp rồi dùng, đừng gõ số']); continue; }
      if (!BAC_GOC.has(duoi)) loi.push([i + 1, m[0], 'T4 bán kính ngoài ramp {nub,tick,chip,control,card,tray,full,none}']);
    }
  }
  return loi;
}

/**
 * T5 · bóng. `shadow-[0_0_0_Npx_…]` ĐƯỢC THA và đó là một phân biệt chứ không phải một lỗ hổng:
 * spread thuần với blur 0 là một cái VÒNG (VideoPlayer vẽ viền trắng quanh khung cắt để nó còn
 * thấy được trên khung hình bất kỳ), không phải một tầng ĐỘ CAO. Ba tầng flat/resting/raised nói
 * về «vật này nổi bao nhiêu»; một cái vòng không nói gì về độ cao.
 */
export function quetBong(ma) {
  const loi = [];
  for (const [i, dong] of ma.split('\n').entries()) {
    for (const m of dong.matchAll(/(?<![\w-])shadow-(\[[^\]]+\]|[a-z0-9-]+)/g)) {
      const v = m[1];
      if (v.startsWith('[')) {
        if (/^\[0_0_0_/.test(v)) continue; // một cái VÒNG, xem trên
        loi.push([i + 1, m[0], 'T5 bóng gõ tay — ba tầng flat/resting/raised, chọn một']);
        continue;
      }
      if (!BAC_BONG.has(v)) loi.push([i + 1, m[0], 'T5 bóng ngoài ba tầng']);
    }
  }
  return loi;
}

/**
 * T6 · bẫy `--tw-*`. Quét TOÀN FILE chứ không chỉ dòng có token chữ: cả `--tw-font-weight` lẫn
 * `--tw-tracking` đều là custom property, tức chúng THỪA KẾ — một `font-medium` đặt trên thẻ cha
 * đi xuyên xuống mọi `text-*` con của nó, ở file khác, cách đó năm tầng. Nên luật là tuyệt đối:
 * trong app này không có utility `font-*` hay `leading-*` nào cả, và `tracking-*` chỉ có hai.
 */
export function quetBay(ma) {
  const loi = [];
  for (const [i, dong] of ma.split('\n').entries()) {
    for (const m of dong.matchAll(
      /(?<![\w-])(font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)|leading-[a-z0-9[\].\/-]+|tracking-[a-z0-9[\].\/-]+)\b/g,
    )) {
      if (MODIFIER_CHO_PHEP.has(m[1])) continue;
      loi.push([i + 1, m[0], 'T6 utility này SET `--tw-*` mà token chữ đọc qua var() — nó thắng token, im lặng']);
    }
  }
  return loi;
}

/**
 * T7 · `tracking-caps` ĐẶT LÊN MỘT TOKEN CAPS-NATIVE — index.css nói thẳng: «DO NOT put it on
 * `text-label-xs`, `text-label`, `text-mono-sm` or `text-mono`». Trên `text-label` (0.04em) nó là
 * mã chết; trên `text-label-xs` nó là một LỖI IM LẶNG — token khai 0.06em, `tracking-caps` khai
 * 0.04em, và cái sau thắng. Hậu quả đo được 29/08: hai nhãn micro 10px cạnh nhau TRÊN CÙNG MỘT
 * MÀN có hai độ giãn khác nhau (ColorPanel: «Dải màu» 0.04em, «Vùng tối» 0.06em). Đúng thứ mắt
 * thấy là «chưa chỉnh» mà không chỉ được tên. 60 chỗ đã gỡ; luật này giữ cho chúng không mọc lại.
 *
 * Quét THEO TỪNG CHUỖI chứ không theo dòng: một dòng có thể mang class của hai phần tử. Đổi lại,
 * một `className` viết tách qua nhiều dòng `cn('text-label', …, 'tracking-caps')` thì luật này
 * không thấy — chỗ đó là việc của máy đo DOM (`scripts/do-khuon.js`), thứ đọc giá trị đã tính.
 */
const CAPS_NATIVE = /\btext-(label-xs|label|mono-sm|mono)\b/;
/**
 * CHIỀU NGƯỢC CỦA T7 (mở 29/08, mũi C). Hai token `-lc` khai thẳng «chuỗi này viết THƯỜNG»;
 * `tracking-caps` khai «chuỗi này viết HOA». Dán cả hai lên một phần tử là hai lời khai ngược
 * nhau, và trên màn hình nó là đúng cái lỗi §1.4 mà token `-lc` vừa sinh ra để dọn.
 */
const CAPS_NGUOC = /\btext-(label-lc|label-xs-lc)\b/;

/**
 * Gom mọi chuỗi nháy nằm TRONG một lời gọi `cn(…)` thành MỘT chuỗi.
 *
 * VÌ SAO CẦN: `cn()` là chỗ duy nhất trong app này mà class của một phần tử được viết TÁCH RA
 * NHIỀU DÒNG, và máy quét theo-dòng của T7 mù ở đúng đó. Ca sống bắt được 29/08 —
 * `ControlCenter.tsx` `FoldCard`:
 *
 *     cn('min-w-0 flex-1 truncate tracking-caps group-hover:text-ink',
 *        nested ? 'text-caption text-ink-soft' : 'text-label text-ink-soft')
 *
 * `tracking-caps` ở dòng một, `text-label` ở dòng ba — hai chuỗi khác nhau, hai dòng khác nhau,
 * và luật T7 (quét từng chuỗi một) tha cả hai. Trên trình duyệt nó là một phần tử duy nhất mang
 * cả hai class: 12 tiêu đề thẻ Config Hub mang modifier caps trên một token đã caps-native.
 *
 * Cắt bằng ĐẾM NGOẶC CÂN BẰNG chứ không bằng regex: thân `cn()` chứa ngoặc của chính nó
 * (`cn(a, b && c(d))`), và một regex `\(([^)]*)\)` sẽ dừng ở dấu đóng ĐẦU TIÊN — tức cắt mất
 * đúng phần đuôi nơi token chữ hay nằm. Bỏ qua ngoặc trong chuỗi nháy.
 */
export function goiCn(ma) {
  const ra = [];
  for (const m of ma.matchAll(/\bcn\(/g)) {
    let i = m.index + m[0].length;
    let sau = 1;
    let nhay = null;
    for (; i < ma.length && sau > 0; i++) {
      const c = ma[i];
      if (nhay) {
        if (c === '\\') i += 1;
        else if (c === nhay) nhay = null;
        continue;
      }
      if (c === "'" || c === '"' || c === '`') { nhay = c; continue; }
      if (c === '(') sau += 1;
      else if (c === ')') sau -= 1;
    }
    const than = ma.slice(m.index + m[0].length, i - 1);
    /* Số dòng của lời gọi = số dòng của chữ `cn(` — báo lỗi phải trỏ vào chỗ người ta mở mắt ra
       thấy đầu tiên, không phải vào dòng cuối của một lời gọi trải bốn dòng. */
    const dong = ma.slice(0, m.index).split('\n').length;
    const chuoi = [...than.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`\n]*)`/g)]
      .map((q) => q[1] ?? q[2] ?? q[3] ?? '')
      .join(' ');
    ra.push([dong, chuoi]);
  }
  return ra;
}

export function quetCapsNative(ma) {
  const loi = [];
  /** Một chuỗi class (đã gộp hay chưa) phạm luật nào? */
  const soi = (t, dong) => {
    if (!t.includes('tracking-caps')) return;
    if (CAPS_NATIVE.test(t)) {
      loi.push([dong, 'tracking-caps + ' + CAPS_NATIVE.exec(t)[0],
        'T7 modifier caps trên một token ĐÃ caps-native — trên label-xs nó HẠ 0.06em xuống 0.04em']);
    }
    if (CAPS_NGUOC.test(t)) {
      loi.push([dong, 'tracking-caps + ' + CAPS_NGUOC.exec(t)[0],
        'T7 modifier caps trên một token NHÃN VIẾT THƯỜNG — token nói «thường», modifier nói «hoa»']);
    }
  };
  for (const [i, dong] of ma.split('\n').entries()) {
    for (const m of dong.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`\n]*)`/g)) {
      soi(m[1] ?? m[2] ?? m[3] ?? '', i + 1);
    }
  }
  /* Lượt hai: cả lời gọi `cn()` gộp làm một — chỗ mà lượt một mù. */
  for (const [dong, chuoi] of goiCn(ma)) soi(chuoi, dong);
  return loi;
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   T8 · MỘT PRIMITIVE KHÔNG ĐƯỢC GÕ CỨNG `tracking-caps` (29/08, mũi C)
   ═══════════════════════════════════════════════════════════════════════════════════════════
   T7 canh «modifier caps trên token nào»; nó KHÔNG canh được — và không thể canh được — «chuỗi
   thật sự viết hoa hay không», vì chuỗi đến từ `t()` và bản dịch đổi được. Ở một primitive nhận
   nhãn qua PROP thì câu ấy còn không trả lời được lúc viết mã.

   ĐO ĐƯỢC 29/08: `ui/StatRow.tsx` dán `text-caption tracking-caps` cho MỌI nhãn, và ba nhãn viết
   thường đi qua đó — «Engine chỉnh ảnh (Python + model)» (Hub Retouch), «yt-dlp» (Hub Download),
   «Runtime MiniMax H3 (sky-h3-bridge)» (Hub MiniMax) — bị giãn như chữ hoa. Cùng lớp lỗi mà
   `capsTracking.ts` đã sinh ra để chữa cho `<Button>` và `<SegmentedControl>` từ trước.

   NÊN LUẬT LÀ MỘT CÂU VỀ CHỖ, KHÔNG PHẢI VỀ CHUỖI: dưới `components/ui/` — nơi mọi thứ đều nhận
   nội dung từ người gọi — `tracking-caps` phải đến từ `trackingChoCaps()`, không được gõ thẳng.
   Ngoại lệ duy nhất là chính `capsTracking.ts` (nó là nơi chuỗi ấy được SINH ra) và `cn.ts`
   (nó chỉ kể tên các nhóm merge). Ngoài thư mục ấy luật này im lặng: ở đó người viết mã nhìn
   thấy chính chuỗi mình đang đặt vào.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
const UI_TU_LO = /(^|\/)(capsTracking|cn)\.tsx?$/;
export function quetCapsPrimitive(ma, duong) {
  if (!/(^|\/)components\/ui\//.test(duong) || UI_TU_LO.test(duong)) return [];
  const loi = [];
  for (const [i, dong] of ma.split('\n').entries()) {
    for (const m of dong.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`\n]*)`/g)) {
      const t = m[1] ?? m[2] ?? m[3] ?? '';
      if (/(^|\s)tracking-caps(\s|$)/.test(t)) {
        loi.push([i + 1, 'tracking-caps',
          'T8 primitive gõ cứng modifier caps — nhãn đến từ prop, dùng trackingChoCaps()']);
      }
    }
  }
  return loi;
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   T9 · LUẬT MÀU ĐỎ — xem §Đ của `docs/LUAT-GIAO-DIEN.md` (29/08, mũi C)
   ═══════════════════════════════════════════════════════════════════════════════════════════
   Luật: ĐỎ nói đúng hai điều — «một hành động PHÁ HUỶ đang chờ đúng một cú bấm nữa» hoặc «đây
   là một lỗi THẬT». Dùng đỏ ngoài hai điều đó là tiêu vốn của chính nó: mũi soát 29/08 tìm ra
   ba nút đỏ «lạc nhóm» (tẩy của Retouch, thùng rác của Fast Cut, DỪNG của Download khi hàng đợi
   0/0), và cái giá là lần thật sự có chuyện thì đỏ không còn báo được cho ai.

   HAI HÌNH DẠNG ĐỌC ĐƯỢC BẰNG MÁY QUÉT CHỮ, và chúng đúng là hai hình dạng của ba lỗi trên:

   T9a  `variant="danger"` GÕ THẲNG trên một phần tử CÙNG LÚC mang `disabled`.
        «Đỏ» nói sắp phá huỷ; «khoá» nói không làm gì được. Một nút không thể nói cả hai. Ca
        sống: nút DỪNG của Download đứng đỏ chói ở hàng đợi 0/0 (disabled chỉ mờ đi 50%, KHÔNG
        đổi màu), và nút Huỷ của hộp Xuất trong lúc `stopping`.
        Cách chữa không phải bỏ `disabled` mà là cho MÀU đi theo việc: `variant={coViec ?
        'danger' : 'secondary'}` — lúc ấy `variant` không còn là hằng nên luật này tha đúng.

   T9b  Một biểu thức ba ngôi trong `className` mà CẢ HAI NHÁNH đều mang lớp đỏ.
        Hai nhánh cùng đỏ nghĩa là điều kiện kia không điều khiển màu — nút ấy đỏ vĩnh viễn, và
        cái ternary chỉ làm người đọc tưởng là có trạng thái. Ca sống: nút tẩy của header
        Retouch (`clearAsk ? 'border-danger-line bg-danger-tint text-danger' : 'border-danger-
        line text-danger hover:bg-danger-tint'`). Đỏ khi RÊ CHUỘT thì hợp lệ và luật tha, vì
        `hover:text-danger` không phải trạng thái nghỉ.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

/** Lớp đỏ ở TRẠNG THÁI NGHỈ. `hover:`/`focus-visible:`/`active:`/`group-*:` không tính. */
const DO_NGHI = /(?<![\w:-])(bg-danger|text-danger|border-danger)(?![\w-])/;

/**
 * Cắt lấy KHỐI PROP của một phần tử JSX, từ `<Ten` tới dấu `>` đóng thẻ mở.
 *
 * Đếm ngoặc nhọn và bỏ qua chuỗi nháy, vì prop của app này đầy `onClick={() => …}` — một regex
 * dừng ở `>` đầu tiên sẽ cắt ngay giữa một mũi tên hàm và đọc sai hoàn toàn khối prop.
 */
export function khoiProp(ma, ten) {
  const ra = [];
  for (const m of ma.matchAll(new RegExp('<' + ten + '(?![A-Za-z0-9_])', 'g'))) {
    const i = cuoiTheMo(ma, m.index + m[0].length);
    ra.push([ma.slice(0, m.index).split('\n').length, ma.slice(m.index, i + 1)]);
  }
  return ra;
}

/** Vị trí dấu `>` đóng một thẻ mở, đi từ ngay sau tên thẻ. Dùng chung cho T9 và T10. */
export function cuoiTheMo(ma, batDau) {
  let i = batDau;
  let nhon = 0;
  let nhay = null;
  for (; i < ma.length; i++) {
    const c = ma[i];
    if (nhay) {
      if (c === '\\') i += 1;
      else if (c === nhay) nhay = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { nhay = c; continue; }
    if (c === '{') nhon += 1;
    else if (c === '}') nhon -= 1;
    else if (c === '>' && nhon === 0 && ma[i - 1] !== '=') break;
  }
  return i;
}

export function quetDo(ma) {
  const loi = [];
  /* T9a — chỉ hai primitive nút; một `<div variant>` không tồn tại trong app này. */
  for (const ten of ['Button', 'IconButton']) {
    for (const [dong, khoi] of khoiProp(ma, ten)) {
      if (!/variant=(['"])danger\1/.test(khoi)) continue;
      /* `(?![\w:-])` chốt hai đầu: loại `disabled:opacity-50` (một class Tailwind, không phải
         một prop) mà vẫn ăn `disabled`, `disabled=` và `disabled>`. */
      if (!/(?<![\w-])disabled(?![\w:-])/.test(khoi)) continue;
      loi.push([dong, `<${ten} variant="danger" … disabled>`,
        'T9a đỏ mà khoá — màu nói «sắp phá huỷ», trạng thái nói «không làm gì được»; ' +
        "cho màu đi theo việc: variant={coViec ? 'danger' : 'secondary'}"]);
    }
  }
  /* T9b — ternary trong className mà cả hai nhánh cùng đỏ ở trạng thái nghỉ. */
  for (const m of ma.matchAll(/\?\s*(['"])([^'"\n]*)\1\s*:\s*(['"])([^'"\n]*)\3/g)) {
    if (!DO_NGHI.test(m[2]) || !DO_NGHI.test(m[4])) continue;
    loi.push([ma.slice(0, m.index).split('\n').length, m[0].slice(0, 60) + '…',
      'T9b hai nhánh đều đỏ ở trạng thái nghỉ ⇒ đỏ KHÔNG phải một trạng thái, nó là lớp sơn; ' +
      'trạng thái nghỉ thôi đỏ, hoặc đưa đỏ về `hover:`']);
  }
  return loi;
}

/**
 * MIỄN TRỪ CÓ HẠN CỦA T9b — MỘT DÒNG, CÓ NGÀY, VÀ TỰ HẾT HẠN.
 *
 * `cut/components/CutHeaderActions.tsx` mang đúng lỗi T9b (nút thùng rác đỏ thường trực) và
 * mũi C ngày 29/08 KHÔNG được sửa nó: hai mũi khác đang giữ `cut/components` cùng lúc, và hai
 * tiến trình cùng ghi một file thì một bên mất bài. Ghi nợ vào ĐÂY chứ không vào một cuốn sổ:
 * một món nợ nằm trong gate thì không quên được.
 *
 * VÀ NÓ TỰ ĐÒI ĐƯỢC GỠ: nếu chỗ ấy đã sửa (không còn phạm T9b), gate ĐỎ và bảo xoá dòng này.
 * Một danh sách miễn trừ không biết mình đã hết hạn chính là chỗ để lỗi trốn.
 */
/* RỖNG TỪ 29/08 (mũi RÁP) — VÀ ĐỂ RỖNG LÀ CÓ CHỦ Ý, KHÔNG PHẢI QUÊN XOÁ CẢ HẰNG SỐ.
   Dòng duy nhất từng nằm đây là `cut/components/CutHeaderActions.tsx` (nút thùng rác «Xoá dự
   án» đỏ ở trạng thái nghỉ). Mũi C mở nó vì lúc ấy hai mũi khác đang giữ `cut/components` —
   một món nợ CÓ HẠN, ghi ra thay vì lặng lẽ nới luật. Mũi RÁP trả nợ cùng ngày; và cách phát
   hiện «đã trả» chính là phép kiểm ngay dưới đây: gate đỏ với câu «miễn trừ HẾT HẠN» ngay khi
   chỗ được tha thôi phạm. Đó là lượt phá thử thứ năm của đợt này, và nó đỏ đúng một lần.

   Bảng ở lại rỗng để lần sau ai cần một món nợ có hạn thì thêm vào ĐÂY, cạnh phép kiểm biết
   đòi lại — chứ không phải nới điều kiện của luật T9b ở chỗ khác. */
const NO_T9B = {};

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   T10 · CAPS-NATIVE TOKEN ON A LOWERCASE STRING
   ═══════════════════════════════════════════════════════════════════════════════════════════
   Group and secondary labels are written in sentence case. `text-label` and `text-label-xs` carry
   positive tracking (0.04 / 0.06em) because they exist for UPPERCASE text; on «Trạng thái» they
   spread lowercase letters apart (typography rules: §1 of `docs/LUAT-GIAO-DIEN.md`). T7 cannot see
   this: no `tracking-caps` is involved, the wrong TOKEN was chosen.

   HÌNH DẠNG MÁY ĐỌC ĐƯỢC: một thẻ mở mà `className` (chuỗi thẳng hay các chuỗi trong `cn()`) mang
   `text-label`/`text-label-xs`, KHÔNG mang `uppercase`, và con đầu tiên ngay sau `>` là một
   `{t('…')}` / `{tr('…')}` với literal KHÔNG PHẢI chữ hoa (≥ 2 chữ cái, so bằng locale `vi`,
   cùng phép thử với `laChuHoa` ở capsTracking.ts). Cách chữa đúng: `text-label-lc`, hoặc
   `nhanTheoChu()`, hoặc `<SectionLabel>` — thứ tự chọn token lúc chạy theo chính chuỗi.

   Quét trên mã CÒN CHUỖI t() (chỉ bóc chú thích), vì literal ấy chính là bằng chứng; các luật
   khác quét bản đã bóc `t()` — xem vòng CHẠY. Chuỗi HOA («STATUS») và `children` không phải
   literal (một biến, một node) thì luật này im lặng — không đoán.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
const TOKEN_CAPS_NHAN = /(?<![\w-])text-(label-xs|label)(?![\w-])/;

/** Gom giá trị `className` của một khối prop: chuỗi thẳng, hay mọi chuỗi nháy trong `{…}`. */
export function layClassName(khoi) {
  const m = /className=(?:"([^"]*)"|'([^']*)'|\{)/.exec(khoi);
  if (!m) return null;
  if (m[1] !== undefined || m[2] !== undefined) return m[1] ?? m[2];
  let i = m.index + m[0].length;
  let nhon = 1;
  let nhay = null;
  const bat = i;
  for (; i < khoi.length && nhon > 0; i++) {
    const c = khoi[i];
    if (nhay) {
      if (c === '\\') i += 1;
      else if (c === nhay) nhay = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { nhay = c; continue; }
    if (c === '{') nhon += 1;
    else if (c === '}') nhon -= 1;
  }
  return [...khoi.slice(bat, i - 1).matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`\n]*)`/g)]
    .map((q) => q[1] ?? q[2] ?? q[3] ?? '')
    .join(' ');
}

/** Cùng phép thử với `laChuHoa` (capsTracking.ts); `null` = không đủ chữ để kết luận. */
export function chuHoa(chuoi) {
  /* Bỏ `{ten}` trước khi soi: chỗ trống được thay bằng GIÁ TRỊ lúc chạy (tên file, con số), không
     phải chữ của nhãn — `t('SAVE {name}')` là một nhãn HOA, và bản đầu của luật này mắng oan 7 chỗ. */
  const chuCai = chuoi.replace(/\{[^}]*\}/g, '').replace(/[^\p{L}]/gu, '');
  if (chuCai.length < 2) return null;
  return chuCai === chuCai.toLocaleUpperCase('vi') && chuCai !== chuCai.toLocaleLowerCase('vi');
}

export function quetNhanThuong(ma) {
  const loi = [];
  for (const m of ma.matchAll(/<([A-Za-z][\w.]*)(?=[\s/>])/g)) {
    const cuoi = cuoiTheMo(ma, m.index + m[0].length);
    const khoi = ma.slice(m.index, cuoi + 1);
    if (khoi.endsWith('/>')) continue; // tự đóng: không có con
    const cls = layClassName(khoi);
    if (cls === null || !TOKEN_CAPS_NHAN.test(cls) || /(?<![\w:-])uppercase(?![\w-])/.test(cls)) continue;
    const con = /^\s*\{\s*(?:t|tr)\(\s*(['"])((?:\\.|(?!\1)[^\\\n])*)\1/.exec(ma.slice(cuoi + 1));
    if (!con || chuHoa(con[2]) !== false) continue;
    loi.push([ma.slice(0, m.index).split('\n').length,
      `${TOKEN_CAPS_NHAN.exec(cls)[0]} + t('${con[2].slice(0, 32)}')`,
      'T10 token caps-native trên chuỗi VIẾT THƯỜNG — giãn chữ thường; dùng text-label-lc / nhanTheoChu() / <SectionLabel>']);
  }
  return loi;
}

/**
 * MIỄN TRỪ CÓ HẠN CỦA T10 — cùng cơ chế với `NO_T9B`: ghi theo FILE, có ngày, và TỰ HẾT HẠN (gate
 * đỏ đòi xoá dòng ngay khi file thôi phạm). 04/09 luật ra đời và bắt 13 chỗ trong 10 file mà mũi
 * NỀN không được đụng (các mũi khác đang giữ, hoặc chưa mũi nào nhận). Nợ ghi ở đây, cạnh phép
 * kiểm biết đòi — không nới điều kiện của T10. Trả nợ = đổi sang `text-label-lc` / `nhanTheoChu()`
 * / `<SectionLabel>` rồi XOÁ dòng tương ứng.
 *
 * ĐÃ TRẢ: `NewDocumentDialog` và `CollageSetupDialog` (05/09, mũi thu gọn hai hộp «tạo mới» —
 * «Size»/«Layout»/«Background» nay đi qua `<SectionLabel size="xs">`). Hai dòng của chúng đã xoá
 * khỏi bảng dưới; chính gate này đòi việc đó ngay khi hai file thôi phạm.
 */
const NO_T10 = {
  'components/BuoiChupBar.tsx': '04/09 «Recent shoots»',
  'components/HealOverlay.tsx': '04/09 hai câu hướng dẫn cọ',
  'components/album/AlbumScreen.tsx': '04/09 «Page layout», «Photos»',
  'cut/components/VideoPlayer.tsx': '04/09 «No source loaded»',
};

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   T11 · POP-UP KHÔNG LÀM MỜ APP (04/09 — lệnh Đại ca sau khi xem bản 2.0)
   ───────────────────────────────────────────────────────────────────────────────────────────
   Nguyên văn: «tôi không muốn bị mờ app khi hiện pop-up; tất cả các pop-up có trong app khi được
   bật lên không được làm mờ app». Full-screen overlays carried `backdrop-blur-md` (DialogShell,
   ShortcutsOverlay, CSVImporterModal; ControlCenter had already dropped it). Lý do nó là một
   LUẬT chứ không phải một lần sửa: hộp thoại là thứ hay được chép khuôn nhất trong app này (bảy
   hộp Retouch chép nguyên nhau), và `backdrop-blur-md` là một class trông «đẹp» — người sau sẽ
   thêm lại. Scrim đúng là `bg-ink/30` không blur; thứ làm hộp nổi là `shadow-raised` của tấm.

   LUẬT VỀ CHỖ, như T8: chỉ áp cho LỚP PHỦ TOÀN MÀN — file trong danh sách dưới, HOẶC bất kỳ file
   nào có class `fixed inset-0` (một lớp phủ phủ kín cửa sổ). Chip kính mờ TRONG khung xem
   (Viewer, RegionXrayOverlay, CollageCanvas, VideoPlayer, kính Filmstrip/GridView) không phải
   pop-up và không bị đụng — chúng không có `fixed inset-0`. Đối chứng hai chiều ở cuối file. */
const HOP_TOAN_MAN = new Set([
  'components/ui/DialogShell.tsx',
  'components/ShortcutsOverlay.tsx',
  'components/ControlCenter.tsx',
  'components/NewDocumentDialog.tsx',
  'components/CollageSetupDialog.tsx',
  'components/ExportDialog.tsx',
  'components/CopyEditsDialog.tsx',
  'components/BuoiChupDialog.tsx',
  'components/NapLuaChonDialog.tsx',
  'components/KhuonXuatDialog.tsx',
  'components/GalleryDialog.tsx',
  'components/album/AlbumSetupDialog.tsx',
  'components/album/AlbumExportDialog.tsx',
  'components/model/ConfirmDownloadDialog.tsx',
  'cut/components/CSVImporterModal.tsx',
  'cut/components/ShortcutsDialog.tsx',
  'cut/components/BulkRenderModal.tsx',
]);
const PHU_TOAN_MAN = /(?<![\w-])fixed inset-0(?![\w-])/;
const MO_NEN = /(?<![\w-])backdrop-blur(?:-[a-z0-9]+)?(?![\w-])/g;
export function quetMoPhu(ma, duong) {
  if (!HOP_TOAN_MAN.has(duong) && !PHU_TOAN_MAN.test(ma)) return [];
  const loi = [];
  for (const [i, dong] of ma.split('\n').entries()) {
    for (const m of dong.matchAll(MO_NEN)) {
      loi.push([i + 1, m[0],
        'T11 pop-up không làm mờ app — lớp phủ toàn màn không backdrop-blur; scrim bg-ink/30 + shadow-raised của tấm là đủ']);
    }
  }
  return loi;
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   T12 · TRẠNG THÁI CHỌN CHỈ ĐƯỢC SINH TRONG `components/ui/`
   ═══════════════════════════════════════════════════════════════════════════════════════════
   Hai hằng `LOP_MAU_CHON`/`LOP_MAU_NGHI` (`ui/PresetCard.tsx`) là viền + nền + mực của ô ĐANG
   CHỌN / ĐANG NGHỈ cho CẢ HỌ ô mẫu — khổ giấy, bố cục ghép, phạm vi lô, khuôn xuất, mẫu album.
   Một file NGOÀI `components/ui/` chạm tới chúng nghĩa là nó đang dựng một ô mẫu TẠI CHỖ bằng
   đúng màu của ô thật: nhìn thì giống hệt, nên không mắt nào bắt được, mà từ đó trở đi hệ có hai
   khuôn cho cùng một việc và mọi lượt sửa sau phải sửa hai nơi.

   This happened once: `ThePhamVi` in `ExportDialog` was a hand-built `<button role="radio">`
   borrowing both constants through the barrel (`LUAT-GIAO-DIEN.md` §Q12 ⑤).
   Cách chữa đúng là THÊM DÁNG vào `PresetCard` (nay có `size="photo"`), không phải chép trạng
   thái ra ngoài. Barrel `ui/index.ts` đã ngừng xuất hai hằng — luật này là hàng rào thứ hai, cho
   cả đường `import … from './ui/PresetCard'` mà trình biên dịch vẫn cho qua.

   Luật về CHỖ nên nhận `duong` và đứng ngoài `MAY_QUET`, giống T8 và T11. Quét bản ĐÃ BÓC CHÚ
   THÍCH: nhiều file đang KỂ LẠI hai cái tên ấy trong lời văn (chính khối chú thích của
   `ExportDialog` và `ui/DialogParts.tsx`), và kể lại thì không phải là dùng. */
const HANG_TRANG_THAI = /\b(LOP_MAU_CHON|LOP_MAU_NGHI)\b/g;
export function quetTrangThaiChon(ma, duong) {
  if (duong.startsWith('components/ui/')) return [];
  const loi = [];
  for (const [i, dong] of ma.split('\n').entries()) {
    for (const m of dong.matchAll(HANG_TRANG_THAI)) {
      loi.push([i + 1, m[0],
        'T12 trạng thái chọn chỉ sinh trong components/ui/ — thiếu dáng thì THÊM DÁNG vào PresetCard (§Q12 ⑤), đừng chép màu ra ngoài']);
    }
  }
  return loi;
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   T13 · `truncate` MÀ CẤM CO THÌ KHÔNG BAO GIỜ CẮT (13/09 — Boss chụp nhóm Formats bên Download)
   ═══════════════════════════════════════════════════════════════════════════════════════════
   `truncate` chỉ cắt «…» khi phần tử HẸP HƠN chữ của nó. Trong một hàng flex, `shrink-0` (hay
   `flex-none`) nói «đừng bao giờ hẹp hơn nội dung» — nên cặp ấy là một lời tự mâu thuẫn: chữ ngắn thì
   không sao, chữ DÀI (tên video, tên file, bản dịch tiếng Việt) thì phần tử phình theo chữ, ép anh em
   về rộng 0 và chạy ra ngoài thẻ. Đo trên Browser pane 13/09, nhóm Formats: `<h3>` **0 px**, tên video
   **406 px** trong hàng 292 px, tràn **132 px**. Soát chéo tìm thêm hai chỗ cùng khuôn đang sống
   (thanh quét Highlight: nút Huỷ ra ngoài hàng 216 px; thẻ clip có LUT: menu bị xén 68 px).
   HỢP LỆ khi phần tử có BỀ NGANG RIÊNG — `w-*`, `max-w-*`, `basis-*`, `size-*`: khi ấy `truncate` cắt
   trong chính bề ngang đó (vd. chip `max-w-56 shrink-0 truncate` của MiniMax). Quét từng CHUỖI class
   (một literal), không quét cả dòng — hai chuỗi của hai phần tử cạnh nhau không được ghép thành lỗi. */
const CHUOI_LOP = /(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
export function quetCatMaCamCo(ma) {
  const loi = [];
  for (const [i, dong] of ma.split('\n').entries()) {
    for (const m of dong.matchAll(CHUOI_LOP)) {
      const lop = m[2].split(/\s+/);
      if (!lop.includes('truncate')) continue;
      if (!lop.includes('shrink-0') && !lop.includes('flex-none')) continue;
      if (lop.some((c) => /^(?:max-w-|w-|basis-|size-)/.test(c))) continue;
      loi.push([i + 1, 'truncate + shrink-0',
        'T13 `truncate` trên phần tử cấm co — không bao giờ cắt «…», chữ dài phình ra ngoài hàng; bỏ `shrink-0` (thêm `flex-1` nếu cần giữ chỗ) hoặc cho nó một bề ngang riêng']);
    }
  }
  return loi;
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   T14 · `{...rest}` ĐỨNG SAU `className` MÀ `className` CÒN NẰM TRONG `rest` (§C-49, 23/09)
   ═══════════════════════════════════════════════════════════════════════════════════════════
   JSX lấy thuộc tính SAU đè thuộc tính trước: `<button className="flex …" {...rest}>` mà chỗ gọi
   truyền `className` thì bộ lớp nền bị XOÁ SẠCH — lỗi Boss báo 09/09 (dòng «Xoá» của menu dải audio
   xuống hàng, chỉ mình nó vì chỉ nó truyền màu). Luật: thẻ nào mang `className=` rồi `{...rest}`
   thì mẫu destructure sinh ra `rest` gần nhất phía trên phải rút `className` ra (rồi gộp bằng
   `cn`). Quét bản đã bóc chú thích — chính các khối chú thích đang KỂ LẠI câu `{...rest}`. */
export function quetRestDeLop(ma) {
  const loi = [];
  for (const m of ma.matchAll(/\{\.\.\.rest\}/g)) {
    const truoc = ma.slice(0, m.index);
    const moThe = Math.max(...[...truoc.matchAll(/<[A-Za-z][\w.]*/g)].map((x) => x.index), -1);
    if (moThe < 0 || !/\bclassName=/.test(truoc.slice(moThe))) continue;
    const iRest = truoc.lastIndexOf('...rest');
    const mau = iRest < 0 ? '' : truoc.slice(truoc.lastIndexOf('{', iRest), iRest);
    if (/\bclassName\b/.test(mau)) continue;
    loi.push([truoc.split('\n').length, 'className + {...rest}',
      'T14 `{...rest}` sau `className` mà `className` còn trong `rest` — chỗ gọi truyền lớp là xoá sạch lớp nền (§C-49); rút `className` khỏi props rồi gộp bằng `cn`']);
  }
  return loi;
}

const MAY_QUET = [quetChu, quetLuoi, quetGoc, quetBong, quetBay, quetCapsNative, quetDo, quetCatMaCamCo, quetRestDeLop];

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   CHẠY
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

function moiFileTsx(dir, ra = []) {
  for (const ten of readdirSync(dir)) {
    const p = join(dir, ten);
    if (statSync(p).isDirectory()) moiFileTsx(p, ra);
    else if (p.endsWith('.tsx')) ra.push(p);
  }
  return ra;
}

const loi = [];
/** Món nợ T9b nào đã được TRẢ — dùng để bắt một dòng miễn trừ hết hạn (xem `NO_T9B`). */
const noDaTra = new Set(Object.keys(NO_T9B));
const noT10DaTra = new Set(Object.keys(NO_T10));
for (const f of moiFileTsx(SRC)) {
  const duong = relative(SRC, f);
  const maCoChu = bocChuThich(readFileSync(f, 'utf8'));
  const ma = bocChuNguoiDoc(maCoChu);
  for (const quet of MAY_QUET) {
    for (const [dong, lop, vi] of quet(ma)) {
      /* T9b có một danh sách nợ CÓ HẠN — xem `NO_T9B`. Miễn trừ ghi theo FILE và chỉ cho luật
         T9b; T9a và mọi luật khác vẫn đỏ ở chính file ấy. */
      if (vi.startsWith('T9b') && duong in NO_T9B) { noDaTra.delete(duong); continue; }
      loi.push(`${duong}:${dong}  ${lop}  — ${vi}`);
    }
  }
  /* T8 cần biết ĐƯỜNG DẪN (luật của nó là một câu về CHỖ), nên nó không nằm trong MAY_QUET. */
  for (const [dong, lop, vi] of quetCapsPrimitive(ma, duong)) {
    loi.push(`${duong}:${dong}  ${lop}  — ${vi}`);
  }
  /* T11 cũng là luật về CHỖ (lớp phủ toàn màn) — cần đường dẫn, và quét bản đã bóc chú thích vì
     nhiều file đang KỂ LẠI class `backdrop-blur-md` mà chúng vừa bỏ. */
  for (const [dong, lop, vi] of quetMoPhu(ma, duong)) {
    loi.push(`${duong}:${dong}  ${lop}  — ${vi}`);
  }
  /* T12 cũng là luật về CHỖ, và cũng quét bản đã bóc chú thích (xem khối T12). */
  for (const [dong, lop, vi] of quetTrangThaiChon(ma, duong)) {
    loi.push(`${duong}:${dong}  ${lop}  — ${vi}`);
  }
  /* T10 cần CHUỖI t() còn nguyên (bằng chứng của nó), nên quét bản chỉ bóc chú thích. */
  for (const [dong, lop, vi] of quetNhanThuong(maCoChu)) {
    if (duong in NO_T10) { noT10DaTra.delete(duong); continue; }
    loi.push(`${duong}:${dong}  ${lop}  — ${vi}`);
  }
}
for (const duong of noT10DaTra) {
  loi.push(`scripts/check-tokens.mjs  NO_T10['${duong}']  — miễn trừ HẾT HẠN: chỗ này đã hết ` +
    'phạm T10, xoá dòng miễn trừ đi');
}
/* MỘT DÒNG MIỄN TRỪ ĐÃ HẾT HẠN CŨNG LÀ MỘT LỖI. Nếu chỗ được tha nay đã sạch thì dòng tha ấy
   là một cái bẫy im lặng: nó sẽ tha luôn lần TÁI PHÁT sau. Gate đòi xoá nó. */
for (const duong of noDaTra) {
  loi.push(`scripts/check-tokens.mjs  NO_T9B['${duong}']  — miễn trừ HẾT HẠN: chỗ này đã hết ` +
    'phạm T9b, xoá dòng miễn trừ đi (một danh sách tha không biết mình hết hạn là chỗ để lỗi trốn)');
}

/* ── ĐỐI CHỨNG ÂM — mỗi máy quét phải BẮT ĐƯỢC một mẫu phạm luật, và phải THA một mẫu hợp lệ ── */
const doiChung = [
  ['T1 token ma', quetChu, 'className="text-body-sm"', 'className="text-body"'],
  ['T2 cỡ gõ tay', quetChu, 'className="text-[9px]"', 'className="text-label-xs"'],
  ['T2 thang Tailwind', quetChu, 'className="text-xl"', 'className="text-glyph"'],
  ['T3 khoảng cách lẻ', quetLuoi, 'className="pr-7"', 'className="pr-6"'],
  ['T3 khe 1px', quetLuoi, 'className="gap-y-px"', 'className="gap-y-0.5"'],
  ['T3 gõ tay', quetLuoi, 'className="p-[13px]"', 'className="p-3"'],
  ['T4 bán kính gõ tay', quetGoc, 'className="rounded-[5px]"', 'className="rounded-tick"'],
  ['T4 rounded trần', quetGoc, 'className="rounded border"', 'className="rounded-nub border"'],
  ['T4 ngoài ramp', quetGoc, 'className="rounded-lg"', 'className="rounded-card"'],
  ['T5 bóng gõ tay', quetBong, 'className="shadow-[0_4px_9px_red]"', 'className="shadow-[0_0_0_1px_red]"'],
  ['T5 ngoài ba tầng', quetBong, 'className="shadow-md"', 'className="shadow-resting"'],
  ['T6 font-*', quetBay, 'className="text-caption font-medium"', 'className="text-caption"'],
  ['T6 leading-*', quetBay, 'className="text-body leading-4"', 'className="text-body"'],
  ['T6 tracking-*', quetBay, 'className="text-title tracking-wider"', 'className="text-title tracking-caps"'],
  ['T7 caps-native', quetCapsNative, `className="text-label-xs tracking-caps"`, `className="text-caption tracking-caps"`],
  ['T7 caps-native', quetCapsNative, `className="truncate text-label tracking-caps text-ink"`, `className="truncate text-label text-ink"`],
  /* Chiều NGƯỢC, mở 29/08: modifier caps trên một token nhãn viết-thường. */
  ['T7 caps ngược', quetCapsNative, `className="text-label-lc tracking-caps"`, `className="text-label-lc text-ink"`],
  /* `cn()` NHIỀU DÒNG — đúng chỗ mà bản quét-theo-dòng mù suốt từ 17/08. Mẫu hợp lệ bên phải
     phải là một `cn()` thật, không phải một chuỗi trơn: nếu không thì «tha» chỉ chứng minh máy
     quét không đọc `cn()` chứ không chứng minh nó đọc đúng. */
  ['T7 qua cn() nhiều dòng', quetCapsNative,
    "cn('min-w-0 truncate tracking-caps',\n  x ? 'text-caption' : 'text-label text-ink')",
    "cn('min-w-0 truncate tracking-caps',\n  x ? 'text-caption' : 'text-title text-ink')"],
  /* T8 — luật về CHỖ, nên đối chứng phải chuyền đường dẫn. */
  ['T8 primitive gõ cứng caps', (m) => quetCapsPrimitive(m, 'components/ui/StatRow.tsx'),
    `className="text-caption tracking-caps"`, `className={cn('text-caption', trackingChoCaps(label))}`],
  ['T8 ngoài ui/ thì tha', (m) => quetCapsPrimitive(m, 'components/Header.tsx'),
    // KHÔNG có mẫu xấu ở đây: luật này cố ý IM LẶNG ngoài `components/ui/`. Đối chứng đảo vai —
    // xem `doiChungCamLang` bên dưới.
    null, `className="text-title tracking-caps"`],
  /* T9a — đỏ mà khoá. Mẫu hợp lệ là chính cách chữa: màu đi theo việc. */
  ['T9a đỏ mà khoá', quetDo,
    `<Button variant="danger" disabled={!canStop} onClick={() => stopAll()}>X</Button>`,
    `<Button variant={canStop ? 'danger' : 'secondary'} disabled={!canStop}>X</Button>`],
  ['T9a mũi tên trong prop không cắt nhầm khối', quetDo,
    `<IconButton onClick={() => hoi(a > b)} variant="danger" disabled>X</IconButton>`,
    `<IconButton onClick={() => hoi(a > b)} variant="danger">X</IconButton>`],
  /* T9b — hai nhánh cùng đỏ. Mẫu hợp lệ: đỏ chỉ còn ở `hover:`. */
  ['T9b hai nhánh đều đỏ', quetDo,
    `className={mo ? 'border-danger-line bg-danger-tint text-danger' : 'border-danger-line text-danger'}`,
    `className={mo ? 'border-danger-line bg-danger-tint text-danger' : 'hover:border-danger-line hover:text-danger'}`],
  /* T10 — token caps-native trên chuỗi viết thường. Mẫu hợp lệ là chính cách chữa: token `-lc`. */
  ['T10 nhãn thường', quetNhanThuong,
    `<span className="text-label text-ink-soft">{t('Trạng thái')}</span>`,
    `<span className="text-label-lc text-ink-soft">{t('Trạng thái')}</span>`],
  ['T10 label-xs', quetNhanThuong,
    `<span className="text-label-xs">{tr('Kiểu vùng')}</span>`,
    `<span className="text-label-xs-lc">{tr('Kiểu vùng')}</span>`],
  /* Chuỗi HOA thì token caps-native ĐÚNG; `uppercase` là lời khai «màn hình sẽ hoa» nên cũng tha. */
  ['T10 tha chuỗi HOA', quetNhanThuong,
    `<p className="text-label">{t('Version')}</p>`,
    `<p className="text-label">{t('STATUS')}</p>`],
  ['T10 tha uppercase', quetNhanThuong,
    `<p className={cn('text-label', x && 'text-ink')}>{t('Kiểu vùng')}</p>`,
    `<p className={cn('text-label uppercase', x && 'text-ink')}>{t('Kiểu vùng')}</p>`],
  /* T12 — luật về CHỖ, nên đối chứng phải chuyền đường dẫn. Mẫu hợp lệ là chính cách chữa:
     một lời gọi hệ có dáng, không một chuỗi màu chép tay. */
  ['T12 trạng thái chọn ra ngoài ui/', (m) => quetTrangThaiChon(m, 'components/ExportDialog.tsx'),
    `className={cn(selected ? LOP_MAU_CHON : LOP_MAU_NGHI)}`,
    `<PresetCard size="photo" selected={selected} label={l} />`],
  ['T12 trong ui/ thì tha', (m) => quetTrangThaiChon(m, 'components/ui/PresetCard.tsx'),
    // KHÔNG có mẫu xấu ở đây: luật này cố ý IM LẶNG bên trong `components/ui/` — nơi hai hằng
    // được SINH ra và dùng. Đối chứng đảo vai ở dưới.
    null, `selected ? LOP_MAU_CHON : LOP_MAU_NGHI,`],
  /* T13 — mẫu xấu là NGUYÊN VĂN dòng Boss chụp; mẫu tốt là chính bản vá. */
  ['T13 truncate mà cấm co', quetCatMaCamCo,
    `<span className="ml-auto min-w-0 shrink-0 truncate text-caption text-ink-mute">{meta}</span>`,
    `<span className="ml-auto min-w-0 flex-1 truncate text-right text-caption text-ink-mute">{meta}</span>`],
  ['T13 có bề ngang riêng thì tha', quetCatMaCamCo,
    `const LOP = 'flex-none truncate text-caption';`,
    `className={cn('h-6 max-w-56 shrink-0 truncate rounded-chip')}`],
  ['T13 hai chuỗi cạnh nhau không ghép thành lỗi', quetCatMaCamCo,
    'className={cn(`inline-flex shrink-0 truncate ${x}`)}',
    `<span className="shrink-0" /><span className="min-w-0 truncate">{a}</span>`],
  /* T14 — mẫu xấu là đúng hình ContextMenuItem trước 09/09; mẫu tốt là chính bản vá. */
  ['T14 rest đè className', quetRestDeLop,
    'function A({ children, ...rest }) { return <button className="flex gap-2" {...rest}>{children}</button>; }',
    'function A({ children, className, ...rest }) { return <button className={cn("flex gap-2", className)} {...rest}>{children}</button>; }'],
  ['T14 rest không kèm className thì tha', quetRestDeLop,
    'function A({ x, ...rest }) { return <div className="flex" {...rest} />; }',
    'function A({ x, ...rest }) { return <div {...rest} />; }'],
  /* Không literal (biến, node) thì im lặng — không đoán; và khối prop có mũi tên `=>` không cắt nhầm. */
  ['T10 không đoán khi không có literal', quetNhanThuong,
    `<span onClick={() => a > b} className="text-label">{t('Ngưỡng dò')}</span>`,
    `<span onClick={() => a > b} className="text-label">{label}</span>`],
];
const camGate = [];
for (const [ten, quet, xau, tot] of doiChung) {
  if (xau !== null && quet(xau).length === 0) camGate.push(`${ten}: máy quét KHÔNG bắt được «${xau}»`);
  if (quet(tot).length !== 0) camGate.push(`${ten}: máy quét bắt NHẦM mẫu hợp lệ «${tot}»`);
}
/* ĐỐI CHỨNG ĐẢO VAI cho T8: nó phải IM LẶNG ngoài `components/ui/` và PHẢI SỦA bên trong — nếu
   chỉ kiểm một chiều thì một hàm `return []` thẳng tay cũng qua được. */
{
  const mau = `className="text-caption tracking-caps"`;
  if (quetCapsPrimitive(mau, 'components/Header.tsx').length !== 0) {
    camGate.push('T8: mắng cả bên NGOÀI components/ui/ — luật này chỉ nói về primitive');
  }
  if (quetCapsPrimitive(mau, 'components/ui/StatRow.tsx').length === 0) {
    camGate.push('T8: câm bên TRONG components/ui/');
  }
  if (quetCapsPrimitive(mau, 'components/ui/capsTracking.ts').length !== 0) {
    camGate.push('T8: mắng chính capsTracking.ts — nơi chuỗi ấy được SINH ra');
  }
}
/* ĐỐI CHỨNG ĐẢO VAI cho T11: phải SỦA ở lớp phủ toàn màn (theo danh sách VÀ theo `fixed inset-0`),
   phải IM ở chip kính mờ trong khung xem, và phải THA đúng scrim chuẩn. */
{
  if (quetMoPhu('className="absolute inset-0 bg-ink/40 backdrop-blur-md"', 'components/ui/DialogShell.tsx').length === 0) {
    camGate.push('T11: câm ở DialogShell — file trong danh sách hộp toàn màn');
  }
  if (quetMoPhu('className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm"', 'components/HopMoi.tsx').length === 0) {
    camGate.push('T11: câm ở một lớp phủ `fixed inset-0` chưa có tên trong danh sách');
  }
  if (quetMoPhu('className="absolute left-4 rounded-control bg-surface/85 backdrop-blur-sm"', 'components/Viewer.tsx').length !== 0) {
    camGate.push('T11: mắng cả chip kính mờ TRONG khung xem — không phải pop-up');
  }
  if (quetMoPhu('className="fixed inset-0 z-50 bg-ink/30 p-4"', 'components/ui/DialogShell.tsx').length !== 0) {
    camGate.push('T11: mắng nhầm scrim chuẩn bg-ink/30 không blur');
  }
}
/* ĐỐI CHỨNG ĐẢO VAI cho T12: phải SỦA ở một file ngoài `components/ui/` và phải IM ở chính
   `ui/PresetCard.tsx` — nơi hai hằng SINH RA. Thiếu một chiều thì một hàm `return []` thẳng tay
   cũng qua được; thiếu chiều kia thì luật giết luôn nhà của mình. */
{
  const mau = `className={cn(selected ? LOP_MAU_CHON : LOP_MAU_NGHI)}`;
  if (quetTrangThaiChon(mau, 'components/ExportDialog.tsx').length === 0) {
    camGate.push('T12: câm ở một file NGOÀI components/ui/ — đúng chỗ luật này phải sủa');
  }
  if (quetTrangThaiChon(mau, 'components/ui/PresetCard.tsx').length !== 0) {
    camGate.push('T12: mắng chính PresetCard.tsx — nơi hai hằng ấy được SINH ra');
  }
  if (quetTrangThaiChon(mau, 'components/ui/DialogParts.tsx').length !== 0) {
    camGate.push('T12: mắng cả anh em trong components/ui/ — luật này chỉ nói về NGOÀI ui/');
  }
  /* Và phải bắt cả ĐƯỜNG VÒNG: barrel `ui/index.ts` đã ngừng xuất hai hằng, nhưng nhập THẲNG từ
     file gốc thì trình biên dịch vẫn cho qua — đó đúng là lỗ mà luật này bịt. */
  if (quetTrangThaiChon(`import { LOP_MAU_CHON } from './ui/PresetCard';`, 'components/Header.tsx').length === 0) {
    camGate.push('T12: câm với đường vòng `import … from \'./ui/PresetCard\'` — lỗ mà barrel không bịt được');
  }
  if (quetTrangThaiChon('const MAU_CHON = 1;', 'components/Header.tsx').length !== 0) {
    camGate.push('T12: mắng cả một dòng KHÔNG hề nhắc tới hai hằng ấy (bắt theo chuỗi con, không theo từ trọn)');
  }
}
/* Và `goiCn` phải cắt ĐÚNG thân lời gọi, kể cả khi trong thân còn ngoặc của chính nó. */
{
  const [[, than]] = goiCn("cn('a', b && x(1), 'text-label')");
  if (!than.includes('text-label')) {
    camGate.push('goiCn: dừng ở dấu đóng ngoặc ĐẦU TIÊN — mất phần đuôi của lời gọi');
  }
}
/* Và bản thân `bocChuThich` cũng phải có đối chứng: một chuỗi bị cấm nằm trong lời kể phải sống. */
{
  const keChuyen = '/* bản cũ mang `text-[11px] font-semibold rounded-[5px]` */\nconst a = 1;';
  if (quetChu(bocChuThich(keChuyen)).length !== 0 || quetBay(bocChuThich(keChuyen)).length !== 0) {
    camGate.push('bocChuThich: một chuỗi bị cấm ĐANG ĐƯỢC TRÍCH DẪN trong chú thích vẫn làm gate đỏ');
  }
  if (quetChu('className="text-[11px]"').length === 0) {
    camGate.push('bocChuThich: bóc quá tay — mã thật cũng bị nuốt');
  }
}

if (camGate.length) {
  console.error(`✗ GATE CÂM — ${camGate.length} máy quét không làm việc:`);
  for (const c of camGate) console.error('  ' + c);
  process.exit(1);
}
if (loi.length) {
  console.error(`✗ ${loi.length} chỗ lệch khuôn (cỡ chữ / lưới 4px / bán kính / bóng / bẫy --tw-* / modifier caps / pop-up làm mờ app / trạng thái chọn ra ngoài ui/ / truncate cấm co / rest đè className):`);
  for (const b of loi) console.error('  ' + b);
  console.error('\n  Bảng token: src/index.css · Luật: docs/LUAT-GIAO-DIEN.md');
  console.error('  Thiếu bậc thì THÊM BẬC vào hệ thống rồi dùng — đừng gõ số lẻ tại chỗ.');
  process.exit(1);
}
console.log(
  `✓ khuôn: 14 luật × ${moiFileTsx(SRC).length} file .tsx — cỡ chữ, lưới 4px, bán kính, bóng, ` +
  `bẫy --tw-*, modifier caps (hai chiều, kể cả qua cn() nhiều dòng), primitive không gõ cứng ` +
  `caps, luật màu ĐỎ §Đ, token caps-native trên chuỗi thường (T10), pop-up không làm mờ app (T11), ` +
  `trạng thái chọn chỉ sinh trong ui/ (T12), truncate không đi cùng shrink-0 (T13), ` +
  `\`{...rest}\` không đè className (T14) ` +
  `— đều trong bảng token (${doiChung.length} đối chứng âm + 13 đối chứng đảo vai đều sủa).`,
);
