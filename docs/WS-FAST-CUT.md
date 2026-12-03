# WS-FAST-CUT — Fast Cut workspace (entry file)

## 1 · Fast Cut

Fast Cut turns source footage and optional shoot logs into clips and reels. Desktop renders through FFmpeg. The browser exports scripts.

## 2 · Implementation

Start at `app/src/cut/workspace.ts`. `CutWorkspace.tsx` owns the editor, `store/useStore.ts` the project state, `core/` clip rules, `services/` persistence and export, and `engine/` FFmpeg arguments. Native commands live in `app/src-tauri/src/cut.rs`, subtitles in `phude.rs`, waveform in `waveform.rs`. [Timeline](WS-FAST-CUT-TIMELINE.md) · [playback](WS-FAST-CUT-TIENG.md) · [rendering](WS-FAST-CUT-XUAT.md).

## 3 · Rules for editing Fast Cut

### 3.1 · Four steps; only one writes files

`SOURCE` → `LOG` (CSV, still a plan) or `CUSTOM` (edits) → `RENDER`, **the only step that writes files**; `CONFIRM_LIST`
is exactly what will be written, and CONFIRM is the tick inside the RENDER dialog. `BangTomTatDuAn` shows what was
written.

### 3.2 · Per-clip or per-batch effects

Clip effects live in the clip inspector (fingerprint cells, §4.3); batch settings (`RenderSettings`) live in the RENDER
dialog (§4.5). An effect forces a **re-encode**, and the UI says so (ENC badge, re-encode count with reasons). New
burn-in paths widen `planAddIns`; never add a second function (#B24).

### 3.3 · Deliberately out of scope

One PNG `overlay` per subtitle line (400 lines = 400 inputs, hits the argv limit); `libass` is one filter per reel. Clip
→ PiP does not exist. Agreed contract (deferred ⏸, `TRANG-THAI.md` §6): PiP is an explicit, undoable action that turns a
main clip into an overlay with B-roll semantics on the chosen parent clip(s); only it removes that clip's own output,
and the source is untouched. Importing B-roll never changes a batch's output-file count.

### 3.4 · Tương thích dự án

- Viewer và export dùng thứ tự lớp từ `core/thuTuLop.ts`. Chuyển thời gian qua `core/segmentQueries.ts`, sửa clip qua `apLuat`.
- Trường mới có mặc định tương đương dữ liệu cũ. Khai trường trong `services/projectSchema.ts` để đọc/ghi ổn định, bảo toàn trường lạ của phiên bản mới hơn. Với thay đổi định dạng xem `lib/dinhDangLuu.ts`.
- Đăng ký hiệu ứng tại `hieuUng/`. Viewer, FFmpeg và fingerprint phải cùng hiểu giá trị mặc định. [Thứ tự filter và quy ước âm thanh](WS-FAST-CUT-XUAT.md).

## 4 · Render invalidation

### 4.3 · Fingerprint inputs

`app/src/cut/core/fingerprint.ts` defines the clip fingerprint. `SEGMENT_TRUONG_CON_DAU` classifies each segment field and `RENDER_SETTINGS_DOI_BYTE` lists output-changing settings. An edit that changes output bytes must invalidate the previous render.

### 4.4 · Five rules for adding a cell

1. **Digest content, not ids** — edited text under the same id must change the digest.
2. **Include style or level.** A boolean cell catches the first toggle and misses every later tweak.
3. **Required parameter, no default** — a missed argument fails typecheck at the call (the `addIns` pattern).
4. **Append at the end; unused ⇒ empty string** (`?? ''`, not `String(...)`), so untouched clips keep the exact old
   fingerprint (blocks E–N) and an update never stales old projects.
5. **Declare every `VideoSegment` field in `SEGMENT_TRUONG_CON_DAU`** (`'o'` · `'qua-addin'` · `'qua-nhom'` ·
   `'dinh-danh'` · `'khong-doi-byte'`); missing ⇒ `tsc` fails. Block O tests it: `'o'` must change the fingerprint;
   `'dinh-danh'`/`'khong-doi-byte'` must not.

A render-chain change with the same parameters bumps the version inside the cell (`@v` of cell 11, `@che` of cell 22,
`@v` of the adjustment-layer mask), never a new cell. Two more doors: `addInsDigestOf` covers only the fields it lists;
`conGiDeNung` (`engine/ffmpegArgs.ts`) is a hand list of `ClipAddIns` fields — a missing line breaks merge-group joins
and lets a failed staging clean-up reset `addIns` to `null` (`check:cut:dieuchinh` guards it).

### 4.5 · Batch settings

Include the relevant batch settings in each affected clip fingerprint, including for grouped export.

### 4.7 · Check an edit

`check:cut:condau` checks invalidation and default identity. Pair it with the affected effect test when an edit changes rendered bytes.

## 5 · Checks

From `app/`, `npm run verify -- cut` lists focused entry points.

## 7 · Playback and export pitfalls

Use the specific audio, timeline or export guide linked in §2. Keep the same source-to-timeline conversion in the player and exporter.
