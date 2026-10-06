# WS-RETOUCH-THIETKE — Design tab, Shoot, client gallery and print album

> **Last updated:** 2026-09-27.
> **Open when** editing `components/design/**`, `components/panels/Design*.tsx`, `store/useDesignStore.ts`, `lib/design*.ts`,
> `lib/psd/**`, `lib/buoiChup.ts`, `lib/gallery*.ts`, `components/album/**`, `lib/album*.ts`, `store/useAlbumStore.ts` or
> `engine/retouch/albumpdf.py`. Paths are relative to `app/src/` unless stated.
> **Elsewhere:** code map, gates, limits, pitfalls (B6 Brush in Design) → `WS-RETOUCH.md` §2 · §3 · §4 · §5; smoothing brush →
> `WS-RETOUCH-ANH.md` §7; single and collage export → `WS-RETOUCH-ANH.md` §6; open debt → `TRANG-THAI.md` §4.2 (Design rows).

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/WS-RETOUCH-THIETKE.md`

- 1 · Design tab
- 2 · Shoot
- 3 · Client gallery
- 4 · Print album
  - 4.1 · Book, geometry, photo cells
  - 4.2 · PDF export
  - 4.3 · Face scan — cancel is TWO things
  - 4.4 · Navigation and save path
<!-- /muc-luc -->

---

## 1 · Design tab

**One renderer.** Everything is drawn by Fabric.js 7.4.0 (MIT) through **one `_render` for screen and file**
(`BAY-RETOUCH.md` §C-19). Export (`components/design/xuat.ts`, `designRaster.renderDesignLayerRaster`) rebuilds the same
objects on a `StaticCanvas`, changing only the CTM. Design layers composite after all filters, on the cropped frame (§C-18).
Assets point at original files. New features go through `_render`, never extra DOM/CSS.

**Layer panel (LAYER-PRO)**, «Quản lý lớp»: blend, opacity, locks, fill, nested folders.
- One structure: flat `doc.layers` + `groupId` + `DesignGroup.parentId`, edited via `dungCay → edit → apCay`.
- Visibility = layer eye ∧ all ancestor folder eyes (`hienThat`), for view and export alike.
- **Merge down keeps the look or refuses** with a reason: one decision, `designCay.lyDoKhongGop`. `gopXuongLop` merges as
  vector when pixel-identical, else bakes one Normal image; the merge is one undo step.
- **Generated images get a file before entering the doc** (merge, cutout, PSD, `.retouchdesign`): `/import` first
  (`giuAnhSinh` / `giuAnhCuaDoc`), and a failed write changes nothing (`BAY-RETOUCH.md` §H). A `.retouchdesign` with an
  undecodable image does not open; the error names the layer. Known trade-off, not fixed: files saved by ≤ 2.6 with a
  source-less layer are refused whole.

Gates `check:design:layerpro` · `check:design:layerpro:that` · `check:design:gopben:app` (installed app).

**Undo and variants (HM-KT-15).** Shared Retouch stack: 80 steps (`HISTORY_LIMIT`), 128 MB ceiling (`DESIGN_BYTE_TRAN`).
`HistoryEntry.design` references an immutable doc — never mutate a doc in place. One recorder (`store/designGhiLichSu.ts`),
one gesture = one step, one ⌘Z listener; variants live for the session only. `check:design:undo`.

**Layer masks and effects (HM-RT-29).** `coLopPro(layer)` false ⇒ the old draw path is untouched; effects + mask go through
one `boLopPro` in `_render`; masks are strokes in layer-box coordinates. `check:design:mask` · `check:design:mask:that`.

**Transform (BIEN-DOI).** Skew ±60° and perspective, non-destructive. The whole layer (content, shadow, outline, mask)
transforms through one `veBienDoi` (`lib/designBienDoi.ts`); the hit area is the real quadrilateral. `check:design:biendoi` ·
`check:design:biendoi:that`.

**PSD import (HM-RT-36).** «Nhập PSD…»: 8-bit RGB/grey PSD → Design canvas + a report of every difference from Photoshop
(`CAU_BAO_CAO`). Pure reader `lib/psd/`, opened through `openProject(spec, doc)`; ceiling 30 000 px per side, 100 MP;
PSB/CMYK/16-bit ⇒ a toast saying what to do; layers go through `/import` before the doc opens. `check:design:psd` ·
`check:design:psd:that`.

## 2 · Shoot

**A shoot is a label, not a store** (`lib/buoiChup.ts`): `cull: Record<string, CullFlag>` per shoot, never touching originals.
Entry `components/BuoiChupBar.tsx`; `moBuoiThat` reloads `thuMucGoc` when no photo is open. «Album của buổi này…» uses the same
`moManAlbum` entry.

## 3 · Client gallery

A static folder opened via `file://` so clients pick photos offline; no external library, CDN or web font (`lib/gallery*.ts`).
Measured constraints (`BAY-RETOUCH.md` §C-22): data is `gallery.js` setting `window.__GALLERY__` (`fetch` fails on
`file://`); no `<script type="module">` (CORS); `localStorage` in try/catch (Safari private mode throws).

Keep all three return paths: `.json` download · `SKY1:` short code · clipboard. **Clients return sequence numbers, not
paths** (§C-23); the number → `photoId` table stays in the studio copy. The short code stays under 400 characters (fits a
Zalo message) and tolerates iOS's `–`. `check:gallery`; cancel: `check:xuat:huyhop`.

## 4 · Print album

**One multi-page book per shoot (`AlbumDoc.buoiId`); a cell holds only a `photoId`.** Code `components/album/**`,
`lib/album.ts`, `lib/albumPersist.ts`, `store/useAlbumStore.ts`, `engine/retouch/albumpdf.py`.

### 4.1 · Book, geometry, photo cells

Full-window overlay: pages · open page · layouts · photo tray. Not a Rail tab, not a workspace. Sizes 20×30 / 30×30 / 30×45
and spreads; 3 mm bleed on both edges (20×30 ⇒ 2433×3614 px). Geometry reuses `lib/collage.ts`; editing a photo updates its
pages. Cells change only through the cell functions of `lib/album.ts`:
- Dragging an unselected cell moves the photo to another cell; dragging the selected cell pans inside it.
- One gesture = one undo step (`UNDO_MAX` = 40; wheel grouped by `GOM_LAN_MS` = 600).
- `contain` ignores `offset`/`zoom`; the zoom bar is disabled, not hidden.
- `doKhoAnh(ids)` measures size on drop without face detection; unmeasured cells still honour `zoom`/`offset`.

Cover `MucAlbum.bia` = first filled cell, saved in `index.json`; an optional field forever.

### 4.2 · PDF export

Pages render through the collage `POST /jobs` (bit-identical to single export), then `POST /album/pdf` (flag `albumPdf`)
builds a 300 DPI PDF **in the engine** (`BAY-RETOUCH.md` §C-26: 30 pages of 30×45 exceed the WKWebView canvas ceiling).
`albumpdf.py` appends pages lazily (RAM peak = one page); `quality=95, subsampling=0` is required (§C-27); `dpi=(x, y)` per
axis.

🔴 **sRGB without ICC is the default** (Pillow path, byte-identical) — a decision, not a bug. **Printer profile (HM-RT-35,
flag `iccDich`):** Export › Advanced › «Hồ sơ máy in» converts pages to a chosen `.icc/.icm` and embeds it (`/ICCBased`,
`/OutputIntents` for `prtr` profiles only; not PDF/X). The dialog says it is embedded, not a colour certification. This state
is separate from the Colour tab's soft proof (`WS-RETOUCH-ANH.md` §5.1). Real print-shop acceptance is pending with Boss
(`USER-CAN-KIEM-TRA-BANG-TAY.md` TAY-D13). `check:album:pdf` · `check:retouch:album:icc`.

### 4.3 · Face scan — cancel is TWO things

«Canh mặt» (align faces) calls `/render-size` + `/landmarks` per photo. Cancel = a loop flag **and** an `AbortController`
(`/landmarks` has no timeout). Never write `mat[id] = null` on cancel (`null` means "no face"); `quetMat` ends empty. Each
run carries `luotQuet`; a new run aborts the old, because `dongManAlbum` does not stop the scan. `check:album:huy`.

### 4.4 · Navigation and save path

«‹», breadcrumb and Escape all step back one level; deleting a book uses `ConfirmPopover`.
- `luuAlbum` returns `'ok' | 'loi-album' | 'loi-chi-muc'`; the index failure has its own message.
- `docChiMuc()` separates "no file" (ENOENT via `(os error 2|3)`, locale-independent) from read errors and broken JSON. An
  unreadable index is rebuilt from the store's `danhSach`; **never write `[]` over it**. `napAlbum` reports real read errors.
- All writes go through `xepGhi(a)` (snapshot at queue time) on one `writeChain`, so a late save cannot resurrect a deleted
  book; `luotMo` handles overlapping opens.
- `ENOSPC` arrives at `write()` and lands in `loi-album`.

`check:album` (geometry, the real `<AlbumScreen>`, a fake disk with an error valve).
