/**
 * DATA TYPES OF THE MINIMAX WORKSPACE — no React, no I/O, no `invoke`.
 *
 * This file is the ONLY place that declares MiniMax data shapes. Every other layer (store,
 * components, mock adapter, host.ts, and Rust through serde) reads from here, so a renamed field
 * turns `tsc` red instead of failing silently at run time — the same reason as
 * `download/core/types.ts`.
 *
 * The union members below are wire values (serde, the bridge, stored history): never change a
 * letter of them without changing every reader, and `WS-MINIMAX.md` where it names them.
 */

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CHẾ ĐỘ SINH VIDEO — V1 chỉ có ba
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * `t2v` = chỉ prompt · `i2v` = prompt + frame đầu (và frame cuối TUỲ CHỌN) · `reference` =
 * prompt + danh sách tham chiếu CÓ THỨ TỰ.
 *
 * VÌ SAO không có mode `startEnd` riêng: với engine, First+Last chỉ là `i2v` có thêm
 * `last_frame`; tách mode là hai đường state cho một đường engine — UI phân biệt bằng công tắc
 * «thêm khung cuối», không phải bằng union này.
 *
 * ĐỔI TÊN 28/08 (phản hồi Đại ca điểm 3): trên UI mode `i2v` nay mang tên **F2V** và BAO CẢ hai
 * ca (có/không khung cuối) trong MỘT tab. Union này KHÔNG đổi một chữ nào — tên hiển thị là
 * chuyện của mắt người, `i2v` là chữ đi qua serde xuống bridge; đổi nó là gãy bridge.
 */
export type MiniMaxMode = 't2v' | 'i2v' | 'reference';

/**
 * MỨC PHÓNG của mode Upscale (28/08, phản hồi Đại ca điểm 5).
 *
 * Sống ở đây chứ KHÔNG ở `MiniMaxMode`, và lý do không đổi kể cả sau khi mode này đã nối được
 * đường thật (mũi UPSCALE 28/08): `MiniMaxMode` là union ĐI QUA SERDE xuống h3-metal, mà
 * h3-metal KHÔNG có một cờ super-resolution nào (`h3 --help`: chỉ `--width/--height` khổ xuất
 * và `--render-width/--render-height` — render nội bộ NHỎ hơn rồi xuất khổ lớn, tức tham số
 * SINH video mới, không nhận video có sẵn). Nhét `'upscale'` vào `MiniMaxMode` vẫn là hứa với
 * bridge một mode nó không có.
 *
 * Đường thật của mode này đi lối khác hẳn: `minimax_upscale_*` → ffmpeg đóng kèm (lanczos +
 * unsharp nhẹ). Đó là PHÓNG TO BẰNG THUẬT TOÁN ẢNH, không dựng thêm chi tiết — và UI có bổn
 * phận nói đúng câu đó (xem `UpscalePanel.tsx`).
 */
export type MiniMaxUpscaleFactor = 2 | 4;

/**
 * BỘ PHÓNG của một lượt (HM-AI-30, 24/09). Chữ trên dây khớp `BoPhong` bên Rust (`phongto.rs`).
 *   `lanczos` — ffmpeg Lanczos + unsharp nhẹ, KHÔNG phải AI (mặc định, đường cũ nguyên vẹn);
 *   `ai`      — Real-ESRGAN compact `realesr-general-x4v3` trên từng khung (engine Python).
 * Bản ghi cũ không có trường này = `lanczos` — đúng sự thật: trước 24/09 chỉ có một bộ.
 */
export type MiniMaxUpscaleEngine = 'lanczos' | 'ai';

/**
 * Một file trong Thư viện ra đời bằng đường nào.
 *
 * Hai đường ấy KHÔNG cùng loại và không được trộn thành một bản ghi: một bên là lượt SINH của
 * H3 (có prompt · seed · preset · mode engine, tái lập được), một bên là lượt PHÓNG TO bằng
 * ffmpeg (có video nguồn · mức phóng, không có prompt lẫn seed). Nhồi lượt phóng to vào khuôn
 * `MiniMaxHistoryItem` thì phải bịa năm trường — mode nào? seed nào? preset nào? — và mỗi
 * trường bịa là một chỗ «Use again» sẽ dựng lại một lượt chạy chưa từng xảy ra.
 */
export type MiniMaxOutputKind = 'generate' | 'upscale';

/** Ba mức chất lượng V1 — hằng số kỹ thuật của từng mức nằm ở `presets.ts`, KHÔNG rải nơi khác. */
export type MiniMaxPreset = 'draft' | 'balanced' | 'high';

/** The two RAM modes. `fast` keeps the model in RAM; `lowMemory` streams BF16 from the SSD. */
export type MiniMaxMemoryMode = 'fast' | 'lowMemory';

/** Reference kinds of the `reference` mode — needs Ref2VA. */
export type MiniMaxReferenceKind = 'image' | 'video' | 'audio' | 'videoAudio';

/**
 * One reference in the tray — ORDER IN THE ARRAY IS MEANING (`<Picture 1>`, `<Picture 2>`…), so
 * references live in the store's array, not in a Set/Map.
 */
export interface MiniMaxReference {
  id: string;
  kind: MiniMaxReferenceKind;
  /** Tên hiện trên thẻ — thường là tên file. Đây là DỮ LIỆU người dùng, không qua t(). */
  displayName: string;
  /** Đường dẫn tuyệt đối trên máy. Phase mock có thể để rỗng cho thẻ demo. */
  path: string;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHUNG HÌNH — tỉ lệ, gói model, trạng thái
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** The five aspect ratios. The real size of each lives in `presets.ts` — one place. */
export type MiniMaxAspect = '16:9' | '9:16' | '1:1' | '4:3' | '3:4';

/** The two model packs — there is NO «full 498 GB» pack. */
export type MiniMaxPackageId = 'fl2va' | 'ref2va';

/** State of one model pack on disk — exactly the seven card states. */
export type MiniMaxPackageState =
  | 'notInstalled'
  | 'checking'
  | 'downloading'
  | 'paused'
  | 'verifying'
  | 'ready'
  | 'error';

/** Engine h3-metal có mặt trên máy chưa. `unknown` = chưa hỏi xong — UI không được bịa «hỏng». */
export type MiniMaxEngineStatus = 'unknown' | 'ready' | 'missing';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   VÒNG ĐỜI MỘT LƯỢT GENERATE
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * `cancelling` is its OWN state, not a side flag: cancel has three tiers, and between pressing
 * Cancel and the bridge confirming there is a real gap — the UI must say «cancelling», not freeze
 * on «running» or lie «cancelled».
 */
export type MiniMaxGenerationStatus =
  | 'idle'
  | 'generating'
  | 'cancelling'
  | 'cancelled'
  | 'completed'
  | 'error';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HISTORY & LIBRARY
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * History record — including `fps: 24` as a literal: H3 only outputs 24 fps, and widening it to
 * `number` would let a record lie. Raw reference media is never persisted in the record — only
 * kind + displayName; the two anchors also keep only the DISPLAY NAME (`firstFrameName`), never the
 * full path: this record is written to disk, and the privacy rule forbids private paths leaving
 * the store.
 */
export interface MiniMaxHistoryItem {
  id: string;
  createdAt: string;
  mode: MiniMaxMode;
  prompt: string;
  outputPath: string;
  width: number;
  height: number;
  frames: number;
  fps: 24;
  seed: string;
  preset: MiniMaxPreset;
  /** Fast/Low Memory of the run — «Use again» rebuilds the full context. */
  memoryMode: MiniMaxMemoryMode;
  /** Tên file frame đầu/cuối (i2v) — CHỈ tên hiển thị, không path. */
  firstFrameName?: string;
  lastFrameName?: string;
  references: Array<{ kind: MiniMaxReferenceKind; displayName: string }>;
}

/**
 * ẢNH CHỤP CỦA MỘT LƯỢT SINH — đóng băng lúc BẤM TẠO, tan lúc lượt có kết cục.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ (lỗi DỮ LIỆU săn được 12/09): bản ghi lịch sử chụp STATE SỐNG lúc XONG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Request thật đã đóng băng từ lúc bấm (generateService gửi `width/height/frames` xuống Rust
 * rồi), nhưng cụm Create KHÔNG khoá trong lúc chạy — và đó là hành vi ĐÚNG (Resolve/Premiere
 * cũng cho soạn cảnh kế trong lúc render nền). Cái sai là `completeGenerate` đọc lại state
 * SỐNG để dựng bản ghi: đổi tỉ lệ/độ dài/preset/prompt giữa một lượt 15 phút là ghi VĨNH VIỄN
 * xuống `sessions/minimax-history.json` một bản ghi tả một lượt chạy CHƯA BAO GIỜ xảy ra —
 * thẻ vẽ khung dọc cho một video ngang, và «Dùng lại» dựng lại một cấu hình chưa từng chạy.
 * Đường PHÓNG TO đã làm đúng việc này từ 28/08 bằng `anhChupLuot` (upscaleService); đây là
 * cùng một khuôn, đặt trong store vì nhánh sinh có tới ba cửa gọi (service · mock · gate).
 *
 * MỘT VẬT MANG MỘT SỰ THẬT: ảnh chụp này là nơi DUY NHẤT tính `width/height/frames` của lượt —
 * `generateService` dựng request TỪ ĐÂY chứ không gọi lại `ASPECT_SIZES`/`frameCountForSeconds`,
 * nên request gửi engine và bản ghi ghi xuống đĩa không có cửa nào để lệch nhau.
 *
 * NO paths: display NAMES only, the same privacy rule as `MiniMaxHistoryItem` — this snapshot
 * flows straight into the record, so it must be clean from birth.
 */
export interface MiniMaxGenSnapshot {
  mode: MiniMaxMode;
  prompt: string;
  width: number;
  height: number;
  frames: number;
  preset: MiniMaxPreset;
  memoryMode: MiniMaxMemoryMode;
  firstFrameName: string | null;
  lastFrameName: string | null;
  references: Array<{ kind: MiniMaxReferenceKind; displayName: string }>;
}

/**
 * MỘT LƯỢT PHÓNG TO ĐÃ XONG (mũi UPSCALE 28/08) — bản ghi song song với `MiniMaxHistoryItem`,
 * KHÔNG phải một biến thể của nó (xem `MiniMaxOutputKind`).
 *
 * THE SAME PRIVACY RULE: only `sourceName` — the source file NAME — never its path.
 * Video nguồn là file riêng của người dùng ở một chỗ bất kỳ trên máy; `outputPath` thì được
 * giữ vì đó là địa chỉ chính chủ của file do app tự ghi ra, y như bản ghi generate.
 */
export interface MiniMaxUpscaleItem {
  id: string;
  createdAt: string;
  outputPath: string;
  /** TÊN file nguồn (không path) — đủ để người dùng nhận ra «đây là bản phóng của cái nào». */
  sourceName: string;
  factor: MiniMaxUpscaleFactor;
  /** Khổ RA thật (đã kẹp trần, đã làm chẵn) — Rust trả về, UI không tự nhân. */
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  /** Thời lượng thật (giây) — phóng to KHÔNG đổi thời lượng, nên đây cũng là của bản gốc. */
  seconds: number;
  /** Bộ đã phóng. Vắng (bản ghi trước 24/09) = `lanczos`. Thẻ Library đọc nó để nói đúng «AI» hay «không phải AI». */
  engine?: MiniMaxUpscaleEngine;
}

/**
 * Một thẻ trong Library — V1 chỉ cần đủ vẽ thẻ: preview đến sau qua đường file.
 *
 * TỪ 28/08 (mũi UPSCALE) THƯ VIỆN CHỞ HAI LOẠI FILE, nên thẻ phải nói được nó là loại nào:
 * một video H3 sinh ra thì «Use again» dựng lại được cả lượt chạy, một bản phóng to thì không
 * có lượt chạy nào để dựng. `kind` là thứ quyết định điều đó, và `frames`/`factor` là hai
 * trường CHỈ có nghĩa ở đúng một loại — khai optional thay vì nhét số 0 cho loại kia.
 */
export interface MiniMaxLibraryItem {
  id: string;
  kind: MiniMaxOutputKind;
  fileName: string;
  outputPath: string;
  createdAt: string;
  width: number;
  height: number;
  /** Thời lượng thật (giây): bản generate suy từ frames/fps, bản phóng to đo bằng ffprobe. */
  seconds: number;
  /** CHỈ bản generate. */
  frames?: number;
  /** CHỈ bản phóng to. */
  factor?: MiniMaxUpscaleFactor;
  /** CHỈ bản phóng to — bộ đã phóng (xem `MiniMaxUpscaleItem.engine`). */
  engine?: MiniMaxUpscaleEngine;
}

/**
 * Vòng đời MỘT lượt phóng to. Là union RIÊNG chứ không dùng lại `MiniMaxGenerationStatus`:
 * hai máy trạng thái này chạy trên hai đường khác nhau (ffmpeg vs bridge h3) và phải dừng
 * được độc lập — dùng chung một trường là bấm Cancel ở tab này giết lượt render ở tab kia.
 */
export type MiniMaxUpscaleStatus =
  | 'idle'
  | 'running'
  | 'cancelling'
  | 'cancelled'
  | 'completed'
  | 'error';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẢN NHÁP REQUEST — đầu vào của validation
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Flat snapshot of what the user chose, so `validation.ts` checks it BEFORE any IPC happens (block
 * in the frontend, never wait for an engine error). The store builds this from its state; gates
 * build each case by hand.
 */
export interface MiniMaxRequestDraft {
  mode: MiniMaxMode;
  prompt: string;
  firstFramePath: string | null;
  lastFramePath: string | null;
  references: MiniMaxReference[];
  width: number;
  height: number;
  durationSec: number;
  seed: string;
}
