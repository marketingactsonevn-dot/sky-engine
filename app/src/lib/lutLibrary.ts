/**
 * KHO LUT — DANH MỤC CỦA `vendor/luts/`. KHỐI DANH SÁCH SINH TỰ ĐỘNG, PHẦN CÒN LẠI VIẾT TAY.
 *
 *     python3 app/scripts/gen_lut_library.py        (ghi lại KHỐI SINH — giữa hai dấu «KHỐI SINH TỰ ĐỘNG»)
 *
 * HAI VÙNG, HAI CHỦ (HM-FC-03). `LUT_GROUPS` · `LUT_TOTAL` · `CURATED_LUTS` nằm giữa hai dấu
 * `═══ KHỐI SINH TỰ ĐỘNG ═══` và do script ghi — sửa tay vùng ấy là mất ở lần chạy sau. Mọi thứ NGOÀI
 * hai dấu (gốc kho sống, `napVanBanCube`, `laLutCoThat`…) là mã viết tay và script KHÔNG chạm tới.
 * Trước HM-FC-03 script mang một bản sao đầu/đuôi của file này để ghi đè TOÀN BỘ; bản sao ấy đã cũ từ
 * 19/08 (thiếu gốc kho sống, thiếu hai hàm Fast Cut cần) — chạy lại script lúc ấy là xoá chúng im lặng.
 *
 * ==========================================================================================
 * VÌ SAO DANH SÁCH NẰM TRONG APP CHỨ KHÔNG HỎI ENGINE
 * ==========================================================================================
 * Engine KHÔNG có đường liệt kê LUT. `POST /browse` chỉ trả file ẢNH (nó lọc theo
 * `IMAGE_EXT`), nên `.cube` không bao giờ đi qua đó, và thêm một route mới là việc của
 * engine — đợt này không đụng `engine/`. Còn trình duyệt thì không đọc được thư mục trên đĩa.
 * Nên danh mục đi cùng app.
 *
 * GIÁ PHẢI TRẢ, ĐO THẬT: 13.0 KB mã nguồn cho cả kho. Rẻ như vậy vì ở đây KHÔNG lưu tên
 * hiển thị — chỉ lưu tên file, nhãn thì SUY RA bằng `lutLabel()`. Phép suy đó được đối chiếu
 * với `film_luts.json` (index chính chủ của bộ 296 LUT) mỗi lần chạy script: 296/296 khớp tuyệt đối.
 *
 * ==========================================================================================
 * VÌ SAO ĐƯỜNG KHO LÀ TUYỆT ĐỐI — VÀ VÌ SAO KHÔNG AI ĐƯỢC GÕ NÓ NỮA (31/08)
 * ==========================================================================================
 * `color.lut_path` đi thẳng vào `grading.cube_for(path)` bên Python, tức là một đường dẫn
 * TRÊN ĐĨA CỦA MÁY CHẠY ENGINE. Đường dẫn tương đối sẽ được giải theo thư mục làm việc của
 * tiến trình engine — thứ đổi theo cách khởi động (terminal / sidecar Tauri / launchd), nên
 * nó là cái bẫy im lặng: `cube_for` nuốt `OSError` và trả `None`, `apply_cube` trả lại ảnh
 * y nguyên, và người dùng bấm một LUT rồi không thấy gì xảy ra. Nên: tuyệt đối, luôn luôn.
 *
 * TUYỆT ĐỐI thì bắt buộc. NƯỚNG CỨNG thì không. Tới 30/08 file này còn mang
 *
 *     const DEFAULT_ROOT = '/Users/<một người>/…/App Retouch Engine/vendor/luts';
 *
 * và chú thích cạnh nó TỰ KỂ rằng bản trước của chính chuỗi ấy đã làm **CẢ TAB LUT chết im
 * lặng** khi repo dời chỗ. Lần đó chữa bằng cách gõ lại đường mới — tức là lên cò lại cùng một
 * cái bẫy. Nay không còn chuỗi nào để gõ sai: mỗi đời của app có một nguồn TỰ BIẾT MÌNH Ở ĐÂU.
 *
 * ==========================================================================================
 * BA ĐỜI, BA NGUỒN — AI THẮNG AI
 * ==========================================================================================
 *   lutRoot() → lutRootLive ──(chưa ai gọi setLutRoot)──→ FALLBACK_ROOT
 *                    ▲                                        │
 *                    │ setLutRoot() gọi từ hai chỗ:            └─ VITE_LUT_DIR ?? __LUT_DEFAULT_ROOT__
 *                    │
 *      ┌─────────────┴──────────────────────────────────────────────────────────────┐
 *      │ ① bản .app + dev qua Tauri · `src/lib/khoLut.ts` → lệnh Rust `lut_root`     │
 *      │    (`src-tauri/src/cut.rs`): Resources/luts → <repo>/vendor/luts. KHÔNG cần │
 *      │    Python, nên Fast Cut — vốn không dựng engine — cũng có câu trả lời đúng. │
 *      │ ② phiên Retouch có engine · `/health` khai `lutRoot`                        │
 *      │    (`engine/server/service.py` `_lut_root`), `useStore.checkHealth` nhận.   │
 *      └────────────────────────────────────────────────────────────────────────────┘
 *
 * Hai nguồn ấy KHÔNG cãi nhau: cả hai tính ra cùng một thư mục bằng cùng một luật (bản cài thì
 * `Contents/Resources/luts`, bản dev thì `<repo>/vendor/luts`), chỉ khác tầng hỏi. Ai về sau
 * cũng ghi cùng một giá trị, nên không có đua nào để thua.
 *
 * `FALLBACK_ROOT` giờ chỉ đỡ đúng một khoảnh khắc: từ lúc module này nạp tới lúc ① hoặc ② trả
 * lời — và đỡ trọn đời cho bản WEB thuần (`npm run dev`, không Tauri, không engine), nơi trình
 * duyệt không có cách nào đọc thư mục trên đĩa.
 *
 * `LutPanel` HIỆN đường dẫn này ra dưới đáy panel — một thư viện trỏ sai chỗ phải nhìn thấy
 * được, không được phép chỉ là "bấm mà không có gì đổi".
 */

export interface LutGroup {
  /** Khoá ổn định của nhóm — dùng làm key React và trạng thái gập/mở. */
  id: string;
  /** English label (the app's source language). Translated where it is rendered, via `t()`. */
  title: string;
  /** Thư mục con của `LUT_ROOT`. Cũng là tiền tố của mọi id LUT trong nhóm. */
  dir: string;
  /** Tên file KHÔNG có đuôi `.cube`. Nhãn hiển thị suy ra bằng `lutLabel()`. */
  files: readonly string[];
  /** Câu cần nói trước khi người dùng bấm — chỉ nhóm nào thật sự có mới mang. */
  note?: string;
}

/**
 * `vendor/luts` mà TẦNG BUILD ĐI TÌM ĐƯỢC — `vite.config.ts` gọi `scripts/tim-kho-lut.mjs`, hàm
 * ấy đi ngược lên từ `app/` tới khi thấy một thư mục có thật. Không còn chuỗi nào gõ tay ở đây;
 * lịch sử của cái bẫy nằm ở khối «BA ĐỜI, BA NGUỒN» đầu file.
 *
 * `typeof` CHỨ KHÔNG PHẢI ĐỌC THẲNG, và đây không phải thừa: `define` của vite thay chữ
 * `__LUT_DEFAULT_ROOT__` lúc biên dịch, nên một gate nạp file này qua một cấu hình vite KHÔNG
 * khai define ấy sẽ gặp một định danh không tồn tại. `typeof x` là toán tử DUY NHẤT của JS chạm
 * được vào một định danh chưa khai mà không ném ReferenceError — bỏ nó đi là gate ấy chết ngay
 * dòng import, với một câu lỗi chẳng liên quan gì tới LUT.
 *
 * Đường lùi `'vendor/luts'` là đường TƯƠNG ĐỐI một cách CỐ Ý: nó vô hại (engine mở không được
 * thì panel hiện đúng chữ ấy ra) và nó TRÔNG rõ là chưa ai khai, khác hẳn một đường tuyệt đối
 * trông-như-thật trỏ vào máy người khác. Gate `check:lut:kho` canh chỗ này.
 */
const DEFAULT_ROOT: string =
  typeof __LUT_DEFAULT_ROOT__ === 'string' && __LUT_DEFAULT_ROOT__ ? __LUT_DEFAULT_ROOT__ : 'vendor/luts';

/**
 * Gốc kho LUT trên đĩa. Đè bằng `VITE_LUT_DIR` khi engine nhìn kho ở chỗ khác.
 *
 * Không có dấu `/` ở cuối: `lutFilePath()` tự nối. KHAI SAU `DEFAULT_ROOT` một cách CỐ Ý —
 * thân hàm mũi tên này chạy ngay lúc nạp module, nên đứng trước là chạm vào vùng chết của
 * `const` và cả app ngã ngay ở dòng import.
 */
const FALLBACK_ROOT: string = (() => {
  const fromEnv = import.meta.env?.VITE_LUT_DIR;
  const raw = typeof fromEnv === 'string' && fromEnv ? fromEnv : DEFAULT_ROOT;
  return raw.replace(/\/+$/, '');
})();

/* GỐC KHO LÀ GIÁ TRỊ SỐNG, KHÔNG CÒN LÀ HẰNG (19/08). Đường tuyệt đối của máy dev nướng cứng
   vào bản cài là cả tab LUT chết im lặng trên máy khác — và đọc ~/Documents còn làm macOS hỏi
   quyền truy cập thư mục. Nguồn sự thật đầu tiên là ENGINE: /health khai `lutRoot` (bản cài →
   Contents/Resources/luts, bản dev → <repo>/vendor/luts), store checkHealth() gọi setLutRoot().

   31/08 — NGUỒN THỨ HAI, VÀ NÓ MỚI LÀ CÁI ĐỠ ĐƯỢC FAST CUT: `src/lib/khoLut.ts` hỏi lệnh Rust
   `lut_root` ngay lúc app dậy. Engine Python chỉ dậy cho workspace Retouch; mở thẳng Fast Cut
   thì KHÔNG ai gọi checkHealth, và trên máy khách `lut3d=file=` trỏ vào hư không sẽ giết cả
   clip (ffmpeg đỏ nguyên dòng render — không im lặng như bên Retouch). Vỏ Rust luôn có mặt.
   Cả hai nguồn tính ra cùng một thư mục bằng cùng một luật, nên ai về sau cũng không đổi gì. */
let lutRootLive = FALLBACK_ROOT;

/** `useSyncExternalStore` của LutPanel nghe qua đây — đổi gốc là panel vẽ lại đường Library. */
const rootListeners = new Set<() => void>();

export function setLutRoot(root: string | null | undefined): void {
  const next = (root && root.replace(/\/+$/, '')) || FALLBACK_ROOT;
  if (next === lutRootLive) return;
  lutRootLive = next;
  for (const l of rootListeners) l();
}

export function lutRoot(): string {
  return lutRootLive;
}

export function subscribeLutRoot(listener: () => void): () => void {
  rootListeners.add(listener);
  return () => {
    rootListeners.delete(listener);
  };
}

// ═══ KHỐI SINH TỰ ĐỘNG — `app/scripts/gen_lut_library.py` ghi lại mọi thứ giữa hai dấu này ═══
/**
 * 12 nhóm, 319 file `.cube`. Thứ tự ở đây LÀ thứ tự hiện trong «Show all»:
 * Cưới & Chân dung đứng đầu: tám look SKY tự nướng bằng chuỗi màu engine Retouch cho đúng nghề của
 * app (`gen_look_cuoi.py`). Seoul và Melanin theo sau vì chúng ít mà đắt giá (7 + 8 file, look hiện
 * đại, hợp da châu Á và da nâu).
 * Hai họ Instant xuống cuối vì 122/319 file của kho là các biến thể ± của chúng — để
 * trên đầu thì cuộn ba màn hình mới hết một họ Polaroid.
 */
export const LUT_GROUPS: readonly LutGroup[] = [
  {
    id: 'sky-cuoi',
    title: 'Wedding & Portrait',
    dir: 'sky-cuoi',
    note: 'Eight looks SKY baked with its own colour engine for weddings and portraits. They keep skin within a few degrees of its hue and never clip a white dress.',
    // 8 file
    files: [
      'Clean Korean', 'Cool Mint', 'Golden Hour', 'Ivory Milk', 'Peach Blush', 'Portrait Film',
      'Soft Mono', 'Warm Vintage',
    ],
  },
  {
    id: 'seoul',
    title: 'Seoul',
    dir: 'seoul',
    // 7 file
    files: [
      'After Hours 01', 'Daylight 01', 'Glitchy 01', 'Peach 01', 'Seoulful 01', 'Shoestring 01',
      'Urbanized 01',
    ],
  },
  {
    id: 'melanin',
    title: 'Melanin',
    dir: 'melanin',
    note: 'Built for deep skin tones. Designed on Blackmagic log footage, so on a JPEG they land stronger than their author intended — the strength slider is the fix.',
    // 8 file
    files: [
      'Dark Pecan', 'Dark Pecan II', 'Dark Syrup', 'GB LUT_BlueMahoe', 'GB LUT_Caramel',
      'GB LUT_Cinnamon', 'GB LUT_Hazelnut', 'Tawny',
    ],
  },
  {
    id: 'negative_new',
    title: 'Negative — New',
    dir: 'film-luts/negative_new',
    // 39 file
    files: [
      'fuji_160c', 'fuji_160c_+', 'fuji_160c_++', 'fuji_160c_-', 'fuji_400h', 'fuji_400h_+',
      'fuji_400h_++', 'fuji_400h_-', 'fuji_800z', 'fuji_800z_+', 'fuji_800z_++', 'fuji_800z_-',
      'ilford_hp_5', 'ilford_hp_5_+', 'ilford_hp_5_++', 'ilford_hp_5_-', 'kodak_portra_160',
      'kodak_portra_160_+', 'kodak_portra_160_++', 'kodak_portra_160_-', 'kodak_portra_400',
      'kodak_portra_400_+', 'kodak_portra_400_++', 'kodak_portra_400_-', 'kodak_portra_800',
      'kodak_portra_800_+', 'kodak_portra_800_++', 'kodak_portra_800_-', 'kodak_portra_800_hc',
      'kodak_tmax_3200', 'kodak_tmax_3200_+', 'kodak_tmax_3200_++', 'kodak_tmax_3200_-',
      'kodak_tmax_3200_alt', 'kodak_tri-x_400', 'kodak_tri-x_400_+', 'kodak_tri-x_400_++',
      'kodak_tri-x_400_-', 'kodak_tri-x_400_alt',
    ],
  },
  {
    id: 'negative_old',
    title: 'Negative — Old',
    dir: 'film-luts/negative_old',
    // 44 file
    files: [
      'fuji_neopan_1600', 'fuji_neopan_1600_+', 'fuji_neopan_1600_++', 'fuji_neopan_1600_-',
      'fuji_superia_100', 'fuji_superia_100_+', 'fuji_superia_100_++', 'fuji_superia_100_-',
      'fuji_superia_1600', 'fuji_superia_1600_+', 'fuji_superia_1600_++', 'fuji_superia_1600_-',
      'fuji_superia_400', 'fuji_superia_400_+', 'fuji_superia_400_++', 'fuji_superia_400_-',
      'fuji_superia_800', 'fuji_superia_800_+', 'fuji_superia_800_++', 'fuji_superia_800_-',
      'ilford_delta_3200', 'ilford_delta_3200_+', 'ilford_delta_3200_++', 'ilford_delta_3200_-',
      'kodak_portra_160_nc', 'kodak_portra_160_nc_+', 'kodak_portra_160_nc_++',
      'kodak_portra_160_nc_-', 'kodak_portra_160_vc', 'kodak_portra_160_vc_+',
      'kodak_portra_160_vc_++', 'kodak_portra_160_vc_-', 'kodak_portra_400_nc',
      'kodak_portra_400_nc_+', 'kodak_portra_400_nc_++', 'kodak_portra_400_nc_-',
      'kodak_portra_400_uc', 'kodak_portra_400_uc_+', 'kodak_portra_400_uc_++',
      'kodak_portra_400_uc_-', 'kodak_portra_400_vc', 'kodak_portra_400_vc_+',
      'kodak_portra_400_vc_++', 'kodak_portra_400_vc_-',
    ],
  },
  {
    id: 'negative_color',
    title: 'Negative — Color',
    dir: 'film-luts/negative_color',
    // 13 file
    files: [
      'agfa_ultra_color_100', 'agfa_vista_200', 'fuji_superia_200', 'fuji_superia_hg_1600',
      'fuji_superia_reala_100', 'fuji_superia_x-tra_800', 'kodak_ektar_100',
      'kodak_elite_100_xpro', 'kodak_elite_color_200', 'kodak_elite_color_400',
      'kodak_portra_160_nc', 'kodak_portra_160_vc', 'lomography_redscale_100',
    ],
  },
  {
    id: 'colorslide',
    title: 'Color Slide',
    dir: 'film-luts/colorslide',
    // 26 file
    files: [
      'agfa_precisa_100', 'fuji_astia_100_generic', 'fuji_astia_100f', 'fuji_fp_100c',
      'fuji_provia_100_generic', 'fuji_provia_100f', 'fuji_provia_400f', 'fuji_provia_400x',
      'fuji_sensia_100', 'fuji_superia_200_xpro', 'fuji_velvia_100_generic', 'fuji_velvia_50',
      'kodak_e-100_gx_ektachrome_100', 'kodak_ektachrome_100_vs',
      'kodak_ektachrome_100_vs_generic', 'kodak_elite_chrome_200', 'kodak_elite_chrome_400',
      'kodak_elite_extracolor_100', 'kodak_kodachrome_200', 'kodak_kodachrome_25',
      'kodak_kodachrome_64', 'kodak_kodachrome_64_generic', 'lomography_x-pro_slide_200',
      'polaroid_669', 'polaroid_690', 'polaroid_polachrome',
    ],
  },
  {
    id: 'bw',
    title: 'Black & White',
    dir: 'film-luts/bw',
    // 25 file
    files: [
      'agfa_apx_100', 'agfa_apx_25', 'fuji_neopan_1600', 'fuji_neopan_acros_100',
      'ilford_delta_100', 'ilford_delta_3200', 'ilford_delta_400', 'ilford_fp_4_plus_125',
      'ilford_hp_5_plus_400', 'ilford_hps_800', 'ilford_pan_f_plus_50', 'ilford_xp_2',
      'kodak_bw_400_cn', 'kodak_hie_hs_infra', 'kodak_t-max_100', 'kodak_t-max_3200',
      'kodak_t-max_400', 'kodak_tri-x_400', 'polaroid_664', 'polaroid_667', 'polaroid_672',
      'rollei_ir_400', 'rollei_ortho_25', 'rollei_retro_100_tonal', 'rollei_retro_80s',
    ],
  },
  {
    id: 'fujixtransiii',
    title: 'Fujifilm X-Trans III',
    dir: 'film-luts/fujixtransiii',
    // 15 file
    files: [
      'fuji_xtrans_iii_acros', 'fuji_xtrans_iii_acros+g', 'fuji_xtrans_iii_acros+r',
      'fuji_xtrans_iii_acros+ye', 'fuji_xtrans_iii_astia', 'fuji_xtrans_iii_classic_chrome',
      'fuji_xtrans_iii_mono', 'fuji_xtrans_iii_mono+g', 'fuji_xtrans_iii_mono+r',
      'fuji_xtrans_iii_mono+ye', 'fuji_xtrans_iii_pro_neg_hi', 'fuji_xtrans_iii_pro_neg_std',
      'fuji_xtrans_iii_provia', 'fuji_xtrans_iii_sepia', 'fuji_xtrans_iii_velvia',
    ],
  },
  {
    id: 'print',
    title: 'Print Film',
    dir: 'film-luts/print',
    // 12 file
    files: [
      'fuji_3510_constlclip', 'fuji_3510_constlmap', 'fuji_3510_cuspclip',
      'fuji_3513_constlclip', 'fuji_3513_constlmap', 'fuji_3513_cuspclip',
      'kodak_2383_constlclip', 'kodak_2383_constlmap', 'kodak_2383_cuspclip',
      'kodak_2393_constlclip', 'kodak_2393_constlmap', 'kodak_2393_cuspclip',
    ],
  },
  {
    id: 'instant_pro',
    title: 'Instant — Pro',
    dir: 'film-luts/instant_pro',
    // 68 file
    files: [
      'fuji_fp-100c', 'fuji_fp-100c_+', 'fuji_fp-100c_++', 'fuji_fp-100c_+++',
      'fuji_fp-100c_++_alt', 'fuji_fp-100c_-', 'fuji_fp-100c_--', 'fuji_fp-100c_alt',
      'fuji_fp-100c_cool', 'fuji_fp-100c_cool_+', 'fuji_fp-100c_cool_++', 'fuji_fp-100c_cool_-',
      'fuji_fp-100c_cool_--', 'fuji_fp-100c_negative', 'fuji_fp-100c_negative_+',
      'fuji_fp-100c_negative_++', 'fuji_fp-100c_negative_+++', 'fuji_fp-100c_negative_++_alt',
      'fuji_fp-100c_negative_-', 'fuji_fp-100c_negative_--', 'fuji_fp-3000b', 'fuji_fp-3000b_+',
      'fuji_fp-3000b_++', 'fuji_fp-3000b_+++', 'fuji_fp-3000b_-', 'fuji_fp-3000b_--',
      'fuji_fp-3000b_hc', 'fuji_fp-3000b_negative', 'fuji_fp-3000b_negative_+',
      'fuji_fp-3000b_negative_++', 'fuji_fp-3000b_negative_+++', 'fuji_fp-3000b_negative_-',
      'fuji_fp-3000b_negative_--', 'fuji_fp-3000b_negative_early', 'polaroid_665',
      'polaroid_665_+', 'polaroid_665_++', 'polaroid_665_-', 'polaroid_665_--',
      'polaroid_665_negative', 'polaroid_665_negative_+', 'polaroid_665_negative_-',
      'polaroid_665_negative_hc', 'polaroid_669', 'polaroid_669_+', 'polaroid_669_++',
      'polaroid_669_+++', 'polaroid_669_-', 'polaroid_669_--', 'polaroid_669_cold',
      'polaroid_669_cold_+', 'polaroid_669_cold_-', 'polaroid_669_cold_--', 'polaroid_690',
      'polaroid_690_+', 'polaroid_690_++', 'polaroid_690_-', 'polaroid_690_--',
      'polaroid_690_cold', 'polaroid_690_cold_+', 'polaroid_690_cold_++', 'polaroid_690_cold_-',
      'polaroid_690_cold_--', 'polaroid_690_warm', 'polaroid_690_warm_+', 'polaroid_690_warm_++',
      'polaroid_690_warm_-', 'polaroid_690_warm_--',
    ],
  },
  {
    id: 'instant_consumer',
    title: 'Instant — Consumer',
    dir: 'film-luts/instant_consumer',
    // 54 file
    files: [
      'polaroid_px-100uv+_cold', 'polaroid_px-100uv+_cold_+', 'polaroid_px-100uv+_cold_++',
      'polaroid_px-100uv+_cold_+++', 'polaroid_px-100uv+_cold_-', 'polaroid_px-100uv+_cold_--',
      'polaroid_px-100uv+_warm', 'polaroid_px-100uv+_warm_+', 'polaroid_px-100uv+_warm_++',
      'polaroid_px-100uv+_warm_+++', 'polaroid_px-100uv+_warm_-', 'polaroid_px-100uv+_warm_--',
      'polaroid_px-680', 'polaroid_px-680_+', 'polaroid_px-680_++', 'polaroid_px-680_-',
      'polaroid_px-680_--', 'polaroid_px-680_cold', 'polaroid_px-680_cold_+',
      'polaroid_px-680_cold_++', 'polaroid_px-680_cold_++_alt', 'polaroid_px-680_cold_-',
      'polaroid_px-680_cold_--', 'polaroid_px-680_warm', 'polaroid_px-680_warm_+',
      'polaroid_px-680_warm_++', 'polaroid_px-680_warm_-', 'polaroid_px-680_warm_--',
      'polaroid_px-70', 'polaroid_px-70_+', 'polaroid_px-70_++', 'polaroid_px-70_+++',
      'polaroid_px-70_-', 'polaroid_px-70_--', 'polaroid_px-70_cold', 'polaroid_px-70_cold_+',
      'polaroid_px-70_cold_++', 'polaroid_px-70_cold_-', 'polaroid_px-70_cold_--',
      'polaroid_px-70_warm', 'polaroid_px-70_warm_+', 'polaroid_px-70_warm_++',
      'polaroid_px-70_warm_-', 'polaroid_px-70_warm_--', 'polaroid_time_zero_expired',
      'polaroid_time_zero_expired_+', 'polaroid_time_zero_expired_++',
      'polaroid_time_zero_expired_-', 'polaroid_time_zero_expired_--',
      'polaroid_time_zero_expired_---', 'polaroid_time_zero_expired_cold',
      'polaroid_time_zero_expired_cold_-', 'polaroid_time_zero_expired_cold_--',
      'polaroid_time_zero_expired_cold_---',
    ],
  },
];

/** Tổng số file `.cube` trong kho — đếm từ đĩa lúc sinh file, không gõ tay. */
export const LUT_TOTAL = 319;

/**
 * 50 LUT hiện SẴN, phần còn lại nằm sau nút «Show all» (lệnh Đại ca 31/07).
 *
 * Tiêu chí chọn, theo đúng thứ tự ưu tiên của một app CHÂN DUNG:
 *   0. Tám look «Cưới & Chân dung» SKY tự nướng — gu cưới/beauty, giữ sắc da (đo ở `check:lut:cuoi`).
 *   1. Dòng phim mà nghề chân dung/cưới thật sự đang dùng — Portra, 400H, Superia, Ektar.
 *   2. Mỗi họ MỘT đại diện, không rải biến thể ±: 122/319 file của kho là các nấc
 *      đẩy/kéo sáng của cùng một dòng Polaroid/Fuji instant, và một bảng chọn có 12 dòng
 *      «Polaroid PX-70» chỉ khác nhau dấu cộng là một bảng không chọn được.
 *   3. Có đủ NGÃ RẼ: âm bản dịu · slide gắt · đen trắng · profile máy · print film ·
 *      instant · look Hàn (Seoul) · da nâu (Melanin).
 */
export const CURATED_LUTS: readonly string[] = [
  'sky-cuoi/Clean Korean',
  'sky-cuoi/Ivory Milk',
  'sky-cuoi/Peach Blush',
  'sky-cuoi/Golden Hour',
  'sky-cuoi/Warm Vintage',
  'sky-cuoi/Portrait Film',
  'sky-cuoi/Cool Mint',
  'sky-cuoi/Soft Mono',
  'film-luts/negative_new/kodak_portra_400',
  'film-luts/negative_new/kodak_portra_160',
  'film-luts/negative_new/kodak_portra_800',
  'film-luts/negative_new/fuji_400h',
  'film-luts/negative_new/fuji_160c',
  'film-luts/negative_new/fuji_800z',
  'film-luts/negative_old/kodak_portra_400_nc',
  'film-luts/negative_old/kodak_portra_400_vc',
  'film-luts/negative_old/fuji_superia_400',
  'film-luts/negative_old/fuji_superia_800',
  'film-luts/negative_color/kodak_ektar_100',
  'film-luts/negative_color/fuji_superia_reala_100',
  'film-luts/negative_color/fuji_superia_x-tra_800',
  'film-luts/negative_color/agfa_vista_200',
  'film-luts/negative_color/agfa_ultra_color_100',
  'film-luts/colorslide/fuji_velvia_50',
  'film-luts/colorslide/fuji_provia_100f',
  'film-luts/colorslide/fuji_astia_100f',
  'film-luts/colorslide/kodak_kodachrome_64',
  'film-luts/colorslide/kodak_ektachrome_100_vs',
  'film-luts/bw/ilford_hp_5_plus_400',
  'film-luts/bw/kodak_tri-x_400',
  'film-luts/bw/ilford_delta_100',
  'film-luts/bw/kodak_t-max_400',
  'film-luts/bw/fuji_neopan_acros_100',
  'film-luts/bw/ilford_pan_f_plus_50',
  'film-luts/fujixtransiii/fuji_xtrans_iii_classic_chrome',
  'film-luts/fujixtransiii/fuji_xtrans_iii_astia',
  'film-luts/fujixtransiii/fuji_xtrans_iii_provia',
  'film-luts/fujixtransiii/fuji_xtrans_iii_velvia',
  'film-luts/fujixtransiii/fuji_xtrans_iii_pro_neg_std',
  'film-luts/fujixtransiii/fuji_xtrans_iii_acros',
  'film-luts/print/kodak_2383_constlmap',
  'film-luts/print/fuji_3513_constlmap',
  'film-luts/instant_pro/fuji_fp-100c',
  'film-luts/instant_consumer/polaroid_px-680_warm',
  'seoul/Seoulful 01',
  'seoul/Peach 01',
  'seoul/Daylight 01',
  'seoul/After Hours 01',
  'melanin/GB LUT_Caramel',
  'melanin/GB LUT_Hazelnut',
];
// ═══ HẾT KHỐI SINH TỰ ĐỘNG ═══

/** Viết hoa chữ CÁI đầu tiên của một mẩu — `100c` → `100C`, không phải `100c`. */
function capFirstLetter(token: string): string {
  const i = token.search(/[a-zA-Z]/);
  return i < 0 ? token : token.slice(0, i) + token[i].toUpperCase() + token.slice(i + 1);
}

/**
 * Tên hiển thị suy từ tên file: `kodak_portra_400_vc` → `Kodak Portra 400 Vc`.
 *
 * Gạch dưới thành dấu cách, và mỗi mẩu ngăn bởi `-` hay `+` được viết hoa riêng
 * (`tri-x` → `Tri-X`, `acros+ye` → `Acros+Ye`, `px-100uv+` → `Px-100Uv+`).
 *
 * ĐÂY KHÔNG PHẢI PHỎNG ĐOÁN: script sinh file này đối chiếu kết quả với 296 tên trong
 * `film_luts.json` — index do chính tác giả bộ LUT viết — và 296/296 khớp tuyệt đối. Bảy file Seoul và
 * tám file Melanin vốn đã đặt tên người-đọc-được nên đi qua hàm này gần như nguyên vẹn.
 */
export function lutLabel(id: string): string {
  const stem = id.slice(id.lastIndexOf('/') + 1);
  return stem
    .split('_')
    .filter(Boolean)
    .map((word) => word.replace(/[^-+]+/g, capFirstLetter))
    .join(' ');
}

/** id (`seoul/Peach 01`) → đường dẫn engine đọc được (`…/vendor/luts/seoul/Peach 01.cube`). */
export function lutFilePath(id: string): string {
  return `${lutRootLive}/${id}.cube`;
}

/**
 * Nội dung VĂN BẢN của một `.cube` trong kho, hay `null` khi không đọc được.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO HÀM NÀY Ở ĐÂY CHỨ KHÔNG Ở CHỖ NGƯỜI DÙNG NÓ (`cut/components/xemThuMau.ts`)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Vì luật của gate `check:cut:lut` phép 1: **KHÔNG file nào trong `src/cut/` được nối đường
 * kho.** Luật ấy đúng và phải giữ nguyên — đường kho mang DẤU CÁCH
 * (`vendor/luts/seoul/After Hours 01.cube` có thật), và một đường như thế lọt vào
 * `lut3d=file=` là ffmpeg bỏ CẢ CLIP. Nên đường kho dừng lại ở file này.
 *
 * Cái đi ra khỏi đây là **văn bản**, không phải đường dẫn — nên không có cách nào để nó rơi
 * vào một filtergraph. Và bên trong, đường ấy chỉ đi vào `convertFileSrc` (giao thức `asset:`,
 * nơi dấu cách được mã hoá đúng như mọi URL), cùng đường mà `giaiMaAmThanh` đã đi.
 *
 * Người gọi: lớp xem thử có màu của khung xem lớn Fast Cut, cần bảng LUT dưới dạng số để nạp
 * thành texture 3D. Ngoài Tauri (bản web, gate) thì `fetch` một đường tuyệt đối sẽ hỏng, và
 * `null` là câu trả lời đúng: mất màu ở xem thử, không mất gì ở file ra.
 */
export async function napVanBanCube(id: string): Promise<string | null> {
  try {
    const duong = lutFilePath(id);
    let url = duong;
    if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
      const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
      url = core.convertFileSrc(duong);
    }
    const res = await fetch(url);
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

/**
 * Đường tuyệt đối → id, hoặc `null` nếu file KHÔNG thuộc kho.
 *
 * `null` là một câu trả lời hợp lệ và hay gặp: người dùng vẫn được chọn một `.cube` bất kỳ
 * trên đĩa bằng nút «Choose .cube…». Lúc đó không chip nào trong kho được tô, và panel hiện
 * tên file đó ở hàng Custom — chứ không phải im lặng như thể chưa chọn gì.
 */
export function lutIdFromPath(path: string): string | null {
  // So với CẢ gốc sống lẫn gốc dự phòng: preset lưu từ trước khi đổi máy/đổi gốc vẫn nhận
  // diện được LUT của nó trong panel (file có thể không còn, nhưng nhãn thì phải đúng).
  if (!path.toLowerCase().endsWith('.cube')) return null;
  for (const prefix of [`${lutRootLive}/`, `${FALLBACK_ROOT}/`]) {
    if (path.startsWith(prefix)) return path.slice(prefix.length, -'.cube'.length);
  }
  return null;
}

/**
 * Id này có THẬT trong kho không — hỏi danh mục, không hỏi đĩa.
 *
 * Người gọi đầu tiên là bộ đọc file dự án Fast Cut (`cut/services/projectSchema.ts`, mũi F6): một
 * `lutId` lạ chép nguyên vào clip sẽ thành `lut3d=file=<hư không>` lúc render, và ffmpeg bỏ CẢ
 * CLIP chứ không bỏ cái LUT. Đối chiếu với danh mục là phép kiểm DUY NHẤT làm được ở đây —
 * `projectSchema` là hàm thuần, đồng bộ, chạy cả trong gate ngoài trình duyệt, nên nó không thể
 * hỏi đĩa. Kho có thể thiếu file mà danh mục vẫn khai (bản cài hỏng); ca ấy do lượt dọn sân bắt
 * (`cut::stage_lut_cube` trả `Err` với tên file), và nó bắt được vì nó là chỗ DUY NHẤT chạm đĩa.
 */
export function laLutCoThat(id: string): boolean {
  const group = lutGroupOf(id);
  if (!group) return false;
  return group.files.includes(id.slice(group.dir.length + 1));
}

/** Nhóm chứa một id — để «Show all» tự mở đúng nhóm đang có LUT được chọn. */
export function lutGroupOf(id: string): LutGroup | undefined {
  return LUT_GROUPS.find((group) => id.startsWith(`${group.dir}/`));
}
