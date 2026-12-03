# WS-FAST-CUT-TIMELINE — Fast Cut timeline, clips and layers

## 1 · IMPORT, PROJECTS, SHORTCUTS

### 1.1 · CSV and multiple sources

Shoot logs use RFC 4180 records from row 3, columns A–F. Import merged rows unchecked. Validate out-of-range timecodes on import and render. CSV mode uses one source. A source used by a clip cannot be removed. Use `setPreviewSource` to switch preview without releasing its URL.

### 1.2 · Project format and settings

`services/projectSchema.ts` owns the version ladder and fixtures. Preserve unknown fields on round trip, reject a newer unsupported file and keep the original intact. Rescue writes a separate report and copy. A damaged session may recover from `.prev`. Loading a project replaces its settings.

### 1.3 · Relinking sources

Match missing files by Unicode-normalized name, size and duration. Ask on ambiguity. Rust `noilai.rs` returns candidates and the project loader applies confirmed paths.

### 1.4 · Templates and AI text

Filling a source slot creates a new project. Template import keeps paths relative and never overwrites assets. Confirm local model readiness before offering AI text. The template file remains reusable.

### 1.5 · Shortcuts, copy/paste

`shortcuts/shortcutBindings.ts` owns editor shortcuts. Paste at the playhead is one undo step and preserves merge groups. The shared shortcut sheet consumes the same bindings.

## 2 · TIMELINE AND CLIPS

### 2.1 · Lanes and the one edit door

Use `core/luatCapNhat.ts` to edit a clip. The time mapping and track locks apply to both preview and export. One gesture corresponds to one undo transaction.

### 2.2 · Magnet, blade, REC

Ruler, REC, blade and drag snapping use the shared timeline mapping. Snap in screen pixels converted at the current zoom, then clamp against valid source time.

### 2.3 · Selection

Keep selection separate from the playback cursor. Range and toggle selection operate in visible order.

### 2.4 · Zoom, thumbnails, waveform

Zoom around the pointer. Reuse cached thumbnails for the correct source, trim and scale, and avoid generating off-screen filmstrips.

### 2.5 · Ruler rows (`Track`)

`laneMetrics.ts` owns row geometry. Enforce track locks at store actions and preserve them when moving an item between tracks.

### 2.6 · Beats and cut suggestions

Beat and cut suggestions remain proposals until accepted. Detect cut candidates from the actual source. Check accuracy against hand-cut footage for quality claims.

### 2.7 · Drag performance

Keep high-frequency drag state near the timeline. Commit edits at the transaction boundary so a cancelled gesture preserves redo.

## 3 · SPEED AND FRAME HOLD

### 3.1 · Retime source and data

Retime via the segment helpers. Source time, clip-local time and output time are distinct; move or scale keyframes using their declared clock.

### 3.2 · Export clocks

Export uses the same duration function as the ruler, including a held frame. Apply fades and time-dependent filters on the intended clock.

### 3.3 · Axis conversion

Convert using the shared mapping in `core/segmentQueries.ts`. Include source trim, constant speed or the curve, and the hold at the end.

### 3.4 · Audio strips with speed

An independently separated audio strip carries a constant speed. Refuse unsupported separation on a speed curve and respect Audio row locks.

### 3.5 · Frame hold

Hold only the last valid source frame. Render and preview agree on the hold duration and any output fade.

### 3.6 · Speed ramp

A speed ramp integrates its curve for source/output conversion. Forward and inverse mappings must agree at boundaries. Keep old constant-speed project output identical.

## 4 · TRANSITIONS

### 4.1 · Export and clamping

Transitions apply within a merged group. Clamp to available handles on both clips before building the filter chain.

### 4.2 · Styles and join handles

Preview and export use the same bounded duration, join position and transition style.

## 5 · OVERLAYS

### 5.1 · Stacking order

The overlay array is ordered bottom to top. Moving a layer updates both preview stacking and FFmpeg composition.

### 5.2 · Overlay size generations

Interpret overlay dimensions using the project format that wrote them. Preserve the visible size when reading historical projects.

### 5.3 · B-roll export

B-roll is an overlay on a parent clip. It leaves the original source and the batch file count intact. Include its trim, transform and audio settings in export invalidation.

### 5.4 · B-roll preview

Align the B-roll element to parent time. Dispose source URLs when replaced and keep visible preview geometry consistent with the file.

### 5.5 · Blend modes

Use the same ordering and blend domain on screen and in export. Include alpha, clamp and transparent edges in comparisons.

### 5.6 · Motion presets

Applying a motion preset writes keyframes. The curve remains the single editable source.

### 5.7 · Text boxes and fonts

Preserve title-safe text, font family and weight when rasterizing an overlay. Keep the saved template slot independent of the suggested text.

### 5.8 · Overlay masks

Apply the mask in the overlay’s coordinate space so its edges move with the overlay.

## 6 · ADJUSTMENT LAYERS AND MASKS

### 6.1 · Adjustment layers

Apply adjustment layers below text and image overlays. Identity adjustments must leave output unchanged.

### 6.2 · Preview colour

The preview shader follows export order, colour domain and clamping. Validate using pixels from the same frame.

### 6.3 · Clip mask shapes

Keep mask coordinates normalized in clip space. The preview mask and exported alpha use the same geometry.

### 6.4 · Person mask

Use the configured person model. A missing capability must have a visible reason.

### 6.5 · Tracked object mask

Check engine readiness and SAM weights. Keep the tracked subject identity across frames; reject implausible changes in area or motion rather than silently switching objects.

## 7 · CURVES AND SIZE

### 7.1 · Keyframe rules

Sort timeline keys in the correct local clock and preserve endpoints when clipping a range. Existing projects without keys retain their original output.

### 7.2 · Expressions and bezier

Match preview interpolation in FFmpeg, including Bézier controls and held endpoints.

### 7.3 · ffmpeg time traps

Expressions that use time must run in a filter that supports the intended time variable and origin.

### 7.4 · Animated size

Evaluate size and position at the same output time as the overlay transform.

### 7.5 · Main video transform

Apply the main clip transform before masks and overlays. An identity transform must keep the old FFmpeg arguments and rendered frame.

## 8 · IMAGES, KEN BURNS, RECAP

### 8.1 · Image to clip

Image clips preserve their source assets and declared duration. Generate video using the output dimensions and timebase.

### 8.2 · Face-tracking Ken Burns

Face-aware framing uses the detector identity saved with the result. Retain the fallback when no face can be measured.

### 8.3 · Photo recap

Build recap timing from the selected photos and music. Keep the originals intact and use the same frame plan in preview and render.
