# UI Rules per workspace — Fast Cut, Retouch, Config Hub

> **Last updated:** 2026-09-27.
>
> **Scope:** UI rules and exceptions for one workspace screen: Fast Cut inspector, dialogs and timeline (C1); Retouch
> Shoot & Album, dialogs, Design and Colour tabs (C2); the Config Hub drawer of all four workspaces (C3).
> **Read it** before changing one of these screens, after the shared rules in `LUAT-GIAO-DIEN.md`.
> **Not here:** shared scale, colour, states, primitives and dialog rules (`LUAT-GIAO-DIEN.md`); workspace behaviour
> and data flow (`WS-*.md`); Download and MiniMax screens (`WS-DOWNLOAD.md`, `WS-MINIMAX.md`).

Section IDs (`§Q9`, `§Q10` …) are cited by code: reword titles, never IDs, and cite this file by name.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/LUAT-GIAO-DIEN-WS.md`

- C1 · Fast Cut
  - Q9 · Inspector layout (Fast Cut right column)
  - Dialogs and bars in Fast Cut
  - Q11 · Timeline layers and controls
- C2 · Retouch
  - Q14 · Shoot & Album — header, list screen, editor, back path
  - Export photos and New document dialogs
  - Design tab — Photoshop-style Layers panel
  - Colour tab and engine-dependent controls
- C3 · Config Hub
  - Q10 · Config Hub — one architecture for all four workspaces
<!-- /muc-luc -->

## C1 · Fast Cut

### Q9 · Inspector layout (Fast Cut right column)

- **The inspector holds only what the timeline cannot do:** rename · source in/out · keep/drop · audio · colour ·
  stabilisation · past-the-end warning. Select, drag, cut and delete belong to the timeline.
- **Clip panel** (`BangThuocTinhClip.tsx`, `Card padding="sm"`): the title is the clip name and its rename field
  (`<Input size="sm">` in place; Enter/blur saves, Esc restores, empty is not saved); one `text-caption` subline («#n»
  as on the lane card); `actions` = `InfoDot`. Body: metric strip, then ten `LOP_NHOM` groups (`data-clip-nhom`) in
  filter-chain order `clip` · `tieng` · `tocdo` · `giukhung` · `biendoi` · `matna` · `hinh` · `da` · `hieuung` · `mau`;
  captions live on the next card. Colour is last because it grows (its «?» dot says the export applies effects after
  the LUT). A new group goes at its chain position and updates the order test of `check:cut:sidebar`.
- `LOP_NHOM` = `flex flex-col gap-2 rounded-card bg-sunken p-3`: repeat that exact string, never a new tier. Group
  titles are `text-body-md text-ink` + a 14px glyph via `SectionLabel`; field labels keep the primitive's token.
- **Effects** (`NhomHieuUngClip.tsx`, `Wand2`) come from the registry `cut/hieuUng/`; an empty registry means no group.
  One block per effect with a «?» dot; shaping knobs stay disabled until the gate knob (`numMoCong`) leaves its default;
  «Đặt lại hiệu ứng» ends the group. The body `NhomHieuUng.tsx` is shared with adjustment layers.
- **Image group** starts with «Dải màu nguồn» (`HangMauNguonClip.tsx`): what the file declares (HDR, tv/pc range) + a
  `SegmentedControl` «Theo cờ file · Hẹp · Đủ» for every clip of that source, one undo step. HDR has no switch. The «?»
  dot says the viewer still plays by the file flag; only export and the colour sample change.
- **Skin group:** «Mịn» · «Đều màu» · «Trắng da» follow the nine colour sliders: `<Slider>`, sentence-case labels from
  `i18n.cut.ts`, `data-clip-da="min|deu|trang"`, built by one `map`, the group keeps its «?» dot. No extra group, no
  `Disclosure`, no state-dependent colours.
- **Mask:** eight 16px glyphs in one `SegmentedControl` (none · ellipse · rectangle · rounded · split · freehand ·
  person · object), labels in `title`/`aria-label`. «Người» and «Vật» have status lines (`TrangThaiTachNguoi.tsx` ·
  `TrangThaiBamVat.tsx`: progress + Stop · reason + Retry · how-to). «Vật» is dimmed without its capability, reason and
  fix in `title`; nothing downloads by itself; a clip already using it stays selected. The point layer
  `ChamDiemVat.tsx` is DOM only: `crosshair`, positive `bg-brand`, negative `bg-danger`.
- **Transitions:** `<optgroup>` in three groups + the preview tile `OMauChuyenCanh.tsx` (the viewer draws only dips to
  black/white); the tile stops while the viewer plays.
- **Scope:** a `Radar` button ends the viewing tools; the panel is a column right of the stage with a same-width spacer
  under it so PLAY stays centred. Use the shared `components/scope/Scopes.tsx`.
- **Speed curve:** «Tuỳ chỉnh» opens `SuaDuongTocDo.tsx`, drawn in `ink`/`ink-soft`, never brand. Dragging draws a
  local draft; release writes once; a store refusal restores the old curve and says why.
- **«Giữ màu 10-bit (HEVC Main10)»** is locked with a reason unless HEVC runs on VideoToolbox (`muoiBitHieuLuc`); Config
  Hub › Fast Cut has the same field.
- **Audio lane «+»** opens a menu (Tệp âm thanh… · Giọng đọc AI…). No fourth button in the 160px label column: three
  28px buttons already squeeze «Âm thanh» to 0px.
- **Overlay «Hoà trộn»** (`OverlayInspector.tsx`, `data-overlay-hoa-tron`): under Opacity, image/B-roll only
  (`coHoaTron`); Photoshop English names, no `t()`; Normal writes `undefined`; only the eight modes ffmpeg matches, in
  `<optgroup>`s Darken · Lighten · Contrast.
- **Colour group:** LUT → Strength → nine sliders → Original/Graded sample → «Đặt lại màu»; no `Disclosure`. The status
  label reads values: «Chưa cân màu» only when knobs and LUT are empty, else «N núm đã chỉnh» or the LUT name. `<video>`
  needs `crossOrigin="anonymous"` (else `texImage2D` throws `SecurityError` and colour never draws); the preview asks
  `exportableSegmentAt`.
- **Overlay and Music panels:** the header chip is the type (Text / Image / Music). The title is `OverlayItem.name`,
  else «Ảnh n» or the text, renamed in place like a clip; the UUID file name goes to Content with a `title`. Text colour:
  `<Field label>` + `<ColorPickerPopover compact>` full width, a `<ColorSwatch>` strip below. Selecting only calls
  `scrollIntoView` (`timelineFlash` is a separate ring fired by the step 3/4 chips).
- **Slider drag preview:** `onChange` keeps local state and feeds the viewer through `cut/components/xemThuTay.ts`
  (`keoNum()`, once per animation frame, outside the store; `VideoPlayer` applies `apNumDangKeo` before
  `thongSoXemThu`); `onCommit` (`nhaNum()`) writes. Export, fingerprint and session file never see a drag.
- **Shared selection frame and handles** (Design canvas `components/design/tayCam.ts` and timeline
  `cut/components/Timeline/khungChon.ts`, both reading tokens at run time): frame `--color-brand` 1px (2px dragging;
  secondary 70%, hover 40%); marquee `border-brand bg-brand/15`; round 12px handles on `--color-surface`, brand border,
  ≈ `shadow-flat`; rotate handle at −30px with a connector, snapping 15°/3°; crop handles 24×4 + 14px `rounded-nub`
  corners, 2px border; thirds grid brand 40% while dragging; guides and pills are DOM `bg-brand`/`text-label`; cursors
  move/grabbing/nwse/nesw/ew/ns follow rotation; 40px canvas margin. Never copy a library's colours or sizes.
- **The overlay transform frame shows only on an active selection.** Adding ≠ selecting: the frame reads
  `khungOverlayHien`, set only by a click on stage, lane or list or an edit double-click; an add's one-shot mark
  `overlayVuaThemId` is consumed without showing it. Deselect ⇒ frame gone, layer unchanged. No white ring (it reads as
  a text stroke). The frame is DOM, never exported; no `strokeRect` in the canvas loop.
- **Clip volume:** write, apply and export are three paths, each tested; apply reads `amLuongCuaClip` like fingerprint
  and argv (`WS-FAST-CUT-TIENG.md` §1.6).
- **Pointer-capturing overlays:** a `<svg>` surface needs a full-size `<rect fill="transparent">` (WebKit sizes it by
  painted area, so empty = 0×0); a DOM layer beside a library-mounted sibling declares `zIndex` (`Z_LOP_DOM = 1`). Test
  with `document.elementFromPoint`, which jsdom cannot (`BAY-VA-BAT-BIEN.md` §L-12).
- Width `w-shell-panel` / `w-shell-panel-fluid`, as the Retouch panel; groups stay put with nothing selected
  (`BAY-VA-BAT-BIEN.md` §I rule 10).
- Never: a repeated identity · a separate Name field · collapsed primary controls · a narrow colour-picker cell.

**Gates.** `check:cut:sidebar` · `check:cut:xemtruoc` · `check:cut:stage` (block W) · `check:cut:tachtieng` §13 +
`check:cut:amluong` §3 · `check:cut:lut` · `check:uxui` · `check:chu` · `check:design:cove:that` · `check:design:cove:app`
(installed app; exempt from `check:tatca`, run by hand when closing a DMG — `PHAT-HANH.md`) · `check:cut:hoatron` ·
`check:cut:hieuung` block F.

### Dialogs and bars in Fast Cut

- **`isDialogOpen()` matches `[aria-modal="true"], [role="dialog"]`**, so a non-modal dialog also pauses the timeline
  keys. Intended: V/Delete/Q/W must not hit the timeline during the header's delete confirmation.
- **Export video** (`BulkRenderModal.tsx`, Q12 family of `LUAT-GIAO-DIEN.md`): `width="wide"`, settings 2/5 · files
  3/5, each column scrolling. «Thư mục ra» comes first and the four output fields (codec · quality · container ·
  parallelism) stay visible. Clip tiles are portrait 64×80 at a fixed width so clip names align; list cards use
  `items-start` + `max-h-full` so they do not stretch to the settings column. Filename preview: source name at level 5,
  output name at level 4 (`text-mono ink`) taking the remaining space. Selected batch clip: chip `blue` +
  `ring-2 ring-brand`.
- **Bar labels:** something named on the timeline (watermark, highlight) is labelled by its clip name cut to 14
  characters + «…» (`CHU_TOI_DA` in `WatermarkBar.tsx`), full name in `title`; never the source file name.
- **«Tìm lại file bị thiếu»** (relinking sources): shown only when opening a project or restoring a session finds
  missing files; otherwise no dialog and one IPC call. Relinking is a load step, so no ⌘Z entry.
  - `DialogShell width="lg"`, subtitle «<tên dự án> — N file không còn ở chỗ cũ»; footer «Tìm thấy k/n file · c clip dùng
    chúng» + «Bỏ qua» + «Nối lại k file» (disabled at k = 0 or while scanning).
  - Scanning ⇒ `closeDisabled` (×, «Bỏ qua», Escape locked); «Dừng» is the only exit; indeterminate progress.
  - One `ListRow` per file (role icon · name · old/new mono path · «N clip») with one chip: green «Tìm thấy»/«Đã chọn» ·
    blue «Theo tên» (no size to compare) · amber «Chọn một»/«Khác dung lượng» · neutral «Chưa tìm»/«Không thấy».
  - Several candidates ⇒ a `Select` in the row; the machine never chooses.

**Gates.** `check:cut:hoprender` · `check:cut:watermark:ui` · `check:cut:relink:ui` · `check:cut:relink`.

### Q11 · Timeline layers and controls

- **Lane geometry** (`laneMetrics.ts`): ruler `RULER_H` 32 → Overlay `rows × 44 + 4` (`OVERLAY_ROW_PX`) → Clip → Audio
  `rows × 60 + 4` (`AUDIO_CLIP_PX` 56 + `AUDIO_ROW_GAP_PX` 4); an empty 32px lane is still a drop target.
  `timelineMinPx` counts real rows, or the bottom row is clipped.
- **Overlay rows:** one row per layer; row 0 (top) = top layer = last element of `overlays`. Array order is the z-order
  for preview and export; never add a z field. Vertical movement during a drag reorders (`doiThuTuOverlay`, 44px per
  row, `hypot` threshold). Render in id order so React never moves a node mid-drag (that drops pointer capture).
- **Link badge** `hienHuyHieuLink(state, linkageOn)`: `owned` never, `moved` only with LINKAGE on, `orphan` always.
  Overlays burn by intersection; `overlayIds` is only a drag-along link. LINKAGE defaults OFF unless saved.
- **Clip card** (`SegmentCard`): `rounded-control` · rest `border border-hairline bg-surface shadow-flat
  hover:border-brand-line` · selected `border border-brand bg-brand-tint shadow-flat` (colour, not elevation) · dragging
  `shadow-raised z-50` · merged groups dashed · micro chips `KEEP`, `GROUP`, `ENC` · never `bg-sunken`.
- **REC:** `w-0.5 bg-brand`, `w-1 ring-2 ring-brand/30` when the blade snaps to it; badge `h-control-micro rounded-full
  bg-brand px-1.5 text-label-xs text-white shadow-flat`, centred with `left-1/2 -translate-x-1/2`, never `-left-N`.
- **Z tiers:** card hover 40 · volume keyframe 41 · blade preview 44 · REC 45 · snap line 46 · marquee 47 · dragged card 50.
- **One ceiling:** ruler, REC, scroll, End, `setCurrentTime` and the add-in park ceiling all read `mocAddInXaNhat()`
  (`WS-FAST-CUT-TIMELINE.md`); never a second ceiling. Past the picture: `quyetDinhHetHinh` → the tail machine in
  `VideoPlayer`, black frame `data-phat-duoi`. `rulerDuration` triggers auto-fit; range changes must not move it.
- **Lines:** lane borders are ruled paper (`LUAT-GIAO-DIEN.md` §4.4); the toolbar uses `shadow-resting z-10`. The overlay
  `+` menu is `rounded-card` + hairline.
- MAGNET · SNAP · LINKAGE = `<Switch>` inside the caller's button; lane buttons may exceed 28px (`Timeline.tsx`).
- **A locked row shows it.** A music block on a locked row (`data-music-khoa`) is selectable but has no trim/fade
  handles or volume line, a disabled speaker and menu items, and a `Lock` icon `text-warn-ink` (`data-khoa-hang`). The
  Music panel sits in `<fieldset disabled>`; «Hàng» disables locked targets; `BangHang` disables delete with a hint.
  Disabled menu items use the `disabled:` style of `cut/components/ui/ContextMenu`.
- **Marquee** past `DRAG_THRESHOLD_PX` on empty lane space: `border-brand bg-brand/15 z-[47]`, `pointer-events-none`,
  ref + rAF; touch selects, Shift adds, Escape restores; REC stays (a plain click still scrubs). Grabbing a selected
  card moves the block (`beginSegmentDrag(id, memberIds)`; magnet re-packs, else `moveSegments` clamps; one undo).
  Delete removes the selection in one transaction (`deleteSelectedSegments`); ⌘⇧A selects all (⌘A still marks KEEP).
- **Trim readout** (`data-cut-trim-readout`, `paintTrim` writes `textContent`): IN · OUT · duration · Δ, parked on the
  dragged edge (`left-0`/`right-0`), `rounded-control border-hairline bg-surface shadow-raised`.
- **Zoom:** ⌘+scroll scales with distance (`buocZoomTheoLan`: wheel −0.037 units/px, pinch −0.187, clamped ±6, never 0),
  anchored to the pointer inside the frame (`neoConTro`), else REC or centre.
- Never: order rows by `startTime` · clamp REC to `videoDuration` · a divider inside a card · `rounded-card` cards.

**Gates.** `check:cut:stage` (block K) · `check:cut:daorec` (block G) · `check:cut:fcstate` (tier G) · `check:cut:magnet`
· `check:cut:vuakhung` · `check:cut:tachtieng` §12 · `check:cut:settings` · `check:cut:hlnhac` · `check:cut:player`.

## C2 · Retouch

### Q14 · Shoot & Album — header, list screen, editor, back path

- **The shared header is the only bar above Album:** wordmark `RETOUCH::ENGINE` · «Buổi chụp» popover (recent shoots ·
  Giao khách · Nạp lựa chọn · «Album của buổi này…» · Buổi mới · Sửa · Mở lại thư mục · Đóng · Tất cả buổi) · «Album»
  button, `aria-pressed` + `border-brand-line bg-brand-tint text-brand` while open (no third variant). The back arrow
  (`IconButton ghost` `ArrowLeft`, `NutAlbum` in `App.tsx`) sits beside it, only inside Album.
- **Back goes one level; the arrow = Escape:** editor → list (`dongAlbum`, flushing the last write from a snapshot) ·
  list → Retouch (`dongManAlbum`). Escape yields to an open dialog or popover.
- **One primary per screen:** list «Album mới» (first tile) · editor «Xuất album». Editor tools sit on a strip above the
  canvas.
- **Empty screens state the next step:** with photos «{n} ảnh đang mở — album xếp chúng thành những trang in được.»;
  without, «Mở ảnh của buổi chụp trước đã…» + `primary` «Thêm ảnh…» (`pickFiles` + `addPhotos`, the only add door).
- **List:** densities «Lưới 5 · Lưới 6 · Danh sách» (`localStorage` `sky.album.luoi.v1`), `@container` columns. A card
  says «n trang · n ảnh · buổi · sửa lúc»; delete via `ConfirmPopover`. Keep hooks `data-album-{the,trong,them,khay,luu}`.
- **Editor:** Delete/Backspace and `ImageOff` «Bỏ ảnh khỏi ô» clear a cell; page strip add · duplicate · move · delete;
  tray «Thêm ảnh…». Measure the page with a ref callback, never `useRef` + `useLayoutEffect([])` (null at mount ⇒ the
  page never draws). Setup source «Giữ · Đang chọn · Cả buổi · Cả thư viện» with counts (recessed selection,
  `LUAT-GIAO-DIEN.md` §LOM); an empty library ⇒ a `warn` Callout with «Thêm ảnh…».
- **Album dialogs:** «Album mới» (`AlbumSetupDialog`) uses the Q12 family layout: three numbered columns
  (`DialogStep`), a `DialogPreview`, width `tao`. `AlbumSetupDialog` and `AlbumExportDialog` use the family footer
  (`summary` + `actions`).
- **The cursor says what a drag will do:** a cell with a photo shows `grab` (carry the photo to another cell), or `move`
  when selected (reposition inside the slot); an empty cell keeps the default (`AlbumCell.tsx`).
- **A shoot is a label; clicking it leads to its photos** (`moBuoiThat`, `BuoiChupDialog.tsx`): open shoot ⇒ relabel ·
  shoot with `thuMucGoc` ⇒ relabel + reload folder · empty ⇒ relabel + toast. Shoot → Album is one popover item.
- **Autosave says so:** `useAlbumStore.trangThaiLuu` (`chua-co · cho · dang-ghi · da-ghi · loi · khong-ghi-duoc`) +
  `luuLuc`. Every exit (`dongAlbum`, `dongManAlbum`, `moAlbum`, `datAlbum`, app hidden, ⌘Q) calls `chotLuuNgay`, which
  snapshots before writing (`set({album:null})` runs first). The browser build says «Chưa lưu — tự lưu chỉ chạy trên
  bản cài».

**Gates.** `check:album` (geometry, and the flow on the real `<AlbumScreen>` in `check-album-luong.ts`). Reference
shots: `scripts/chup-man.html` at 1440×900 and 1024×700.

### Export photos and New document dialogs

- **Export photos scope picker:** three `role="radio"` cards in a `radiogroup` (`PresetCard size="photo"`, via the thin
  wrapper `ThePhamVi` in `ExportDialog.tsx`). Tiles show real photos from thumbnails the filmstrip already loaded (prop
  `scopeThumbs`; the dialog never reads the store, `App.tsx` does), `object-cover`. No thumb ⇒ sunken area + faint icon
  · 0 photos ⇒ faded, locked, out of the Tab order · broken image ⇒ `onError` fallback.
- **New document:** `lg`, flat; the right column shows an 80px preview at the true ratio and background. The category
  rail is 200px wide (184 truncated «Feed · story · banner»); the middle column shows every group in sequence inside
  `max-h-104`, and a rail click scrolls to its group. Below `@min-[820px]` the rail is horizontal and `note` is off. The
  layout grid has three columns (3 × 3 shows «Cơ bản» without scrolling). Groups use `SectionLabel size="xs"`.
- Never hide settings under Advanced to make a dialog shorter.

### Design tab — Photoshop-style Layers panel

- One Fabric.js `_render` draws screen and file; no second renderer. No left toolbar; tools sit in the right column:
  Properties · «Quản lý lớp» · «Lịch sử».
- **«QUẢN LÝ LỚP»** (`panels/DesignLayers.tsx`): accent-insensitive search → Blend + Opacity → Lock (`PaintbrushVertical`
  · `Move` · `Lock`; on = `variant="primary"` + `aria-pressed`) + Fill → tree → bottom bar (count · Group · Duplicate ·
  Merge down · Export PNG · Delete).
- **Layer row:** eye left · 12px indent per level · thumbnail (+ 24px mask) · double-click rename · `fx` button (scrolls
  to `[data-design-fx]`) · fill when < 100 · clip/lock on hover or when on. No destructive button in the row. Drag the
  row with a 4px threshold. The context menu is the shared `cut/components/ui/ContextMenu`.
- **Blend:** one `BlendOptions` for header and Properties (`layer.blend`); sixteen modes in Photoshop's six groups
  (`BLEND_MODE_GROUPS`), English names (`BLEND_LABELS`, no `t()`).
- **Locks:** pixel/all/locked folder ⇒ Properties `inert`, dimmed, one reason line with «Mở khoá»; a position lock dims
  only Rotate and Free crop.
- **Layer effects** (`panels/DesignLopPro.tsx`): «Viền theo hình · Phủ màu · Bóng trong · Vát nổi» under «Bóng nước»,
  then «Mặt nạ lớp», then «Style của layer» (`ToggleRow` + sunken block). Mask painting shows a brush ring (dashed = hide).
- **Transform** (`panels/DesignBienDoi.tsx`): skew rulers + Skew · Perspective · Reset under Rotate; «Canh theo»
  selection or frame + distribute under Align; «Hít vào» = three independent toggles `Khung · Lớp · Lưới` (on =
  `LOP_DOAN_CHON`). The layout grid is DOM, never exported.
- **«LỊCH SỬ»** (`panels/DesignLichSu.tsx`), collapsed by default (`retouch.designHistoryOpen`), lists image steps too;
  it scrolls its own `scrollTop`, never `scrollIntoView`.
- Shortcuts live only in this tab and never take an owned key (⌘E stays «Xuất ngay», `retouch.xuatNgay`).
- **Merge down** that cannot keep the visible result is disabled in both doors (bottom bar, context menu) with the reason
  from `designCay.lyDoKhongGop` — never click-then-error; while baking, the icon is a spinning `Loader2`.
- **PSD import** (`panels/DesignNhapPsd.tsx`): «Nhập PSD…» with progress on the button, then a `DialogShell` `lg` report
  of layers that differ from Photoshop; a bad file ⇒ a red toast saying what to do in Photoshop.

**Gates.** `check:design:layerpro` · `check:design:undo` block E · `check:design:mask` · `check:design:biendoi` ·
`check:design:psd` (each also `:that` in real Chrome).

### Colour tab and engine-dependent controls

- Newer groups (Tông cục bộ · Chỉnh cục bộ · Đen trắng) start closed (`defaultOpen: false`).
- **Engine-dependent:** a GROUP or slider ROW is hidden without its `/health.features` flag (`toneLocal` · `localAdj` ·
  `nrWavelet`); a tool BUTTON in a fixed row is dimmed with a reason (`wbPick` · `tatPick` · `healVan`). Rule:
  `WS-RETOUCH-AI.md` §6.
- **On-image tools** (white-balance picker; Curves and HSL drag): icon on the group title; on ⇒ a grey recessed bar with
  usage or the value under the pointer; one release = ONE named undo step; Esc, a tab switch or another tool releases.
- A group mode (Curves «Chuẩn · Kiểu phim · Độ sáng») is a `ChoiceField` placed LAST when it covers every channel.
- An indented child row dims via its own `disabledWhen` («Bảo vệ da & đỏ» when Saturation ≤ 0).
- **Match tone** (`panels/KhopTongHang.tsx`): the last Curves row; reference `Select` + «Khớp», disabled with a reason.
- **Soft proof** (`panels/SoftProofHang.tsx`): the last row, hidden without `iccDich`; `IccHoSoChon` is shared with
  album export; the Viewer layer is labelled «Mô phỏng».
- «Cách làm mịn» (Tách tần số · Đa tầng) is hidden without `skinCbdl` (old engines drop unknown keys).
- **Scope** (`components/scope/Scopes.tsx`): `Radar` top-left of the histogram, recessed when open; up to four sample
  points. Closed ⇒ not mounted. Frozen at 40% with «Cập nhật khi buông tay» while a colour group drags. `L a b` use
  `text-label-xs-lc`, never `uppercase`.
- **Levels:** three `Pipette` icons on the title (the dot is the target colour); «Tự động» is a body row of three short
  buttons. Speak only when there is something to say. «Kênh» is session state.
- **Focus peaking:** a `Focus` button next to the scope button, ⇧F (F stays Fit); view-only, never exported.
- **Culling hints:** `ScanEye` top-right of filmstrip/grid cells (bottom-left Keep/Reject, bottom-right client note,
  top-left selection), warning colour on the icon; the «Nên xem lại» filter ends the FILTER group of «Lọc & sắp xếp» and
  appears only after scoring. Nothing sets Reject automatically.

**Gates.** `check:retouch:scope` · `check:retouch:wbpick` · `check:retouch:tat` · `check:retouch:tonglocal:app` ·
`check:retouch:localadj:app` · `check:retouch:heal:van:app` · `check:retouch:levels` · `check:vungnet` · `check:goiyloc`.

## C3 · Config Hub

### Q10 · Config Hub — one architecture for all four workspaces

Rules ①–⑧ keep their numbers because code cites them.

**Drawer and tabs.**

- A panel `max-w-hub` docked right (never a fixed `max-w-md`: it truncates Fast Cut's labels), `rounded-l-card
  bg-canvas p-6 gap-4 shadow-raised`; header `text-title` «Trung tâm cấu hình» + workspace subtitle + wordmark ·
  language · close; light scrim, no blur.
- The tab bar is a `SegmentedControl variant="dieuhuong"` on top (`LUAT-GIAO-DIEN.md` §LOM); a side column would leave
  ~280px.
- Four tabs, same order everywhere (`HubTab`, `lib/hubTab.ts`, labels `NHAN_TAB`): `engine` · `macdinh` · `nangcao` ·
  `hethong`. A workspace without Advanced content drops that tab. Default `engine`; the chosen tab persists.
- Each tab is a column of sections. A section is `HubMuc` (`components/ui/HubMuc.tsx`): a `text-heading` title with a
  20px glyph and a count or status at the right edge, on the tab background, then a body that is one card
  (`khung={false}` when the body is already cards). Rows: `SettingRow` · `StatRow` · `ModelCard` · `PathField` ·
  `Disclosure`. No card in a card; no button in a section heading.
- Engine status is `HubTongQuan` (`components/ui/HubTongQuan.tsx`), a horizontal stat strip: the caller declares 2–4
  columns (`cot`); values wrap, never truncate; buttons only in its footer.
- Workspace slots (`cutSlot` · `downloadSlot` · `minimaxSlot`) split by tab through `HubTabProvider` +
  `useHienOTab(tab)`: one instance, no duplicate IPC; outside a provider it returns `true` (bare gate mounts).
- Buttons `size="sm"`; number grids `@container` + `@sm:grid-cols-2`, never `sm:`. Paths use `PathField`.
- Footer «Khôi phục mặc định» / «Lưu» only on Retouch Advanced; `closeGuard` guards every tab; an empty footer is
  `empty:hidden`. App-level actions (restart engine · open log folder · collect logs · crash-report prompt · check for
  updates) are named `<ListRow>`s in System that keep their `aria-label`/`title` (gates find them by those).
- Never: collapsible card columns (`FoldCard`) · a workspace card · five sections in one column · unlabelled footer
  icons · standing prose beyond the `CONFIG HUB` cap (`LUAT-GIAO-DIEN.md` §Q7).

**① Section shape.** Title (`HubMuc`, `data-hub-muc`) → one-line summary or «?» `info` → control → technical metadata
(closed `Disclosure`). No fifth level; one visual level reads as a wall.

**② Model row.** One store = ONE `ModelCard`:

| line | content | token |
|---|---|---|
| 1 | 32px glyph tile (`size-8 bg-surface rounded-control`) + capability + one status `Chip` | `text-title text-ink` |
| 2 | model name · code · size (`break-words`, never `truncate`) | `text-caption text-ink`; code/size `text-mono text-ink-soft` |
| 3 | what it unlocks + `meta`; no path (⑦); hidden when empty | `text-caption text-ink-soft` |
| 4 | primary actions · `ml-auto` · destructive (④) | `Button size="sm"` |
| 5 | `footer` = one `ChiTietKho` inside the card | `Disclosure` |

`capability` is required, so `tsc` guards call sites (`check:cchub` 5f catches `""`); never restore a model-name
fallback. It leads in all four hubs (whisper «Phụ đề tự động» · FL2VA «Sinh video» · Ref2VA «Sinh theo tham chiếu»).
Never a `SectionLabel` per store, a bare folder `Disclosure` below the card, truncated names, or two backgrounds for
one store.

**③ Status.** One object, one chip, on its own line 1 — never also on the wrapper. Chips come from `ModelCard.CHIP`
(`components/model/ModelCard.tsx`), never a hand-built `<Chip>` in a store block. Eight words, no ninth: `Installed` ·
`Missing` · `Checking…` · `Downloading` · `Paused` · `Verifying…` · `Moving…` · `Error`. Non-status facts (file count,
×2/×4, classes, runtime) go to `soLieu` (⑦); another object's state (sd.cpp Metal binary) is text, never a second chip.
Errors: `errorText` + `errorCode` in `title`; RAM/disk/missing files via `warning` (`text-warn-ink`). Progress:
`ProgressBar` + «{%} · {đã}/{tổng} · {tốc độ} · còn {eta} · file n/m»; the chip never shows a percentage.

**④ Actions.** The primary group sits left on the card's action row — «Tải về» · «Tạm dừng» · «Tiếp tục» · «Huỷ» ·
«Thử lại», one `variant="primary"` at a time. «Xoá…» (always `ghost` + `ConfirmPopover`, locked while busy) and «Dùng
model khác…» (its candidates open right under it) are store maintenance: they sit inside «Thư mục & kỹ thuật»
(`ChiTietKho`, via `HanhDongKhoContext`) with the store-level «Đổi…» · «Dời…» · «Mở thư mục» (`ModelRootRow`); «chưa
có model thay thế» stays on the card. No handler ⇒ no button. A read-only block says why (`hub/ModelKemTheoBlock.tsx`).
`busyReason` names who holds the lock.

**⑤ Technical details.** Only in `ModelCard footer` → `ChiTietKho`, closed. A full path is always retrievable (`title`
+ `PathField`). `Disclosure` holds metadata, never frequently used settings. Three text levels only: capability
`text-title text-ink` → identity `text-caption text-ink` → secondary `text-caption text-ink-soft`.

**A knob the engine does not read is labelled and locked:** a registry spec with `wired=False` shows an amber «CHƯA
NỐI» chip and a locked control, reason in `title` (`ControlCenter.tsx`); a knob that still drags would save a number
with no effect. `wired` defaults to `True` (`engine/retouch/registry.py`); keep the mechanism. Gate: `check:cchub`.

**Registry groups need a real destination.** Advanced ends with `Disclosure` «Chỉnh ở nơi khác · {n}»: one `ListRow`
per group → `diToiMuc()` switches tab, opens the target and scrolls to `[data-hub-nhom]` (table `lib/hubDich.ts`
`{tab, nhom, mo?, nhan, bang}`). A group with no target says «Chưa có chỗ chỉnh — engine này chạy bằng giá trị cố
định.» — never a row that leads nowhere.

**⑥ Empty states.** Route or engine missing ⇒ no row (a 404 control is worse than none) · still asking ⇒
`state='checking'` or text on line 3, no bare spinner · overridden ⇒ control locked + a sentence naming the override
(e.g. `RETOUCH_LOG_LEVEL`) · an empty read-only block ⇒ `null`. Every engine response passes one filter (`locTraLoi()`
in `hub/MucNhatKyRow.tsx`) and odd shapes become "no row": an unexpected shape must never reach JSX, and scattered `?.`
do not replace the filter.

**⑦ A path prints once, never on the main face.** Not on line 3 (`folder` is only the card `title`), not in the
collapsible `summary`; only in `ChiTietKho` › `PathField wrap` (full, `break-all`, selectable, with «Đổi…» · «Dời…» ·
«Mở thư mục»), or as the value of a path setting. `PathField` defaults to `truncate` + `title`; use `wrap` where people
open a block to read the path. A `summary` is a label under 25 characters (`check:chu` counts longer text with a space
as prose). One collapsible per card: `ChiTietKho` slots `thuMuc` → `soLieu` → `them`, all empty ⇒ `null`; technical
metadata has one address, `soLieu`. Blocking facts («thiếu 1/2 file», `warning`, `errorText`) stay on the face.
Delete, do not move, a line that repeats the one above, and a button duplicating a named row in another tab.

**⑧ Four hubs, one language; every tab designed.** Sections (`data-hub-muc`):

| workspace | Engine & model | Defaults | Advanced | System |
|---|---|---|---|---|
| Retouch | `engine` · `ai-models` · bundled models · `unfinished` | `face-overlay` · `export-defaults` · `luat-exif` · `lo-khong-app` · `sdcpp-defaults` | `knobs` + search + `data-hub-dem` | `mau-giao-dien` · `phim-tat` · `maintenance` · `storage` |
| Fast Cut | `engine` · `cut-model` | `cut-folders` · `cut-defaults` | `cut-advanced` · `cut-watermark` · `cut-highlight` | as Retouch |
| Download | `engine` + `ChiTietKho` | `download-links` · `download-cookies` | no tab | as Retouch |
| MiniMax | `engine` · `minimax-packs` + `ChiTietKho` | `minimax-folders` | no tab | as Retouch |

- 14 cells, each with at least one named section; never a tab just to fill the grid. `lo-khong-app` draws only when the
  engine declares `loKhongApp`; `maintenance` includes `logging`.
- Put the anchor where the label is built (`data-hub-muc="engine"` lives in `EngineBlock`); no duplicate `SectionLabel`.
- Model areas show a label and a count of what is shown («Model AI · n», «Gói model · n»), never a typed number.
- No third level (a `SectionLabel size="xs"` over a bare `SegmentedControl`); no `Field` wrapper when the section is the
  row (Fast Cut «Cắt & timeline» has several rows, so its `Field`s stay).
- A job-blocking warning (e.g. «không thấy FFmpeg», TXT-03) never hides behind a chevron.

**Gates.** `check:cchub` (item 4: every control reaches a real setting, command or state; item 5: all 14 cells have
real sections, no path on a card face, one chip per card, non-empty `capability`; each with a negative control) ·
`check:muot` · `check:shell` §3 · `check:chu` · `check:minimax:{model-ui,ui-shell,ui-core}` · `check:engineupdate` ·
`check:uxui` · `check:tokens` T3 · `engine/tests/test_hub_tuning_wiring.py` · `test_logging.py`.
