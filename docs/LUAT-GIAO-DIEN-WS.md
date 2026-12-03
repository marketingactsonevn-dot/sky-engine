# UI Rules per workspace — Fast Cut, Retouch, Config Hub

Thanh điều hướng trên cùng chuyển giữa ba workspace và mở bảng lệnh, cài đặt, ngôn ngữ, giao diện. Bảng lệnh chỉ cung cấp thao tác hiện dùng được. Header chứa lệnh của workspace hiện tại.

## C1 · Fast Cut

Ngăn Project chứa nguồn, chỉ mục clip và lệnh nhập/dựng/xuất. Chọn clip đặt playhead trên timeline. Thu ngăn Project để mở rộng monitor.

### Q9 · Inspector layout (Fast Cut right column)

Use the Fast Cut inspector for the selected object. Common commands remain reachable with the narrow sidebar. The owner is `app/src/cut/sidebarNguCanh.ts`. UI state is selected by context and cannot discard timeline edits.

### Dialogs and bars in Fast Cut

Use the shared dialog shell, focus handling and contextual menu. The render dialog displays the files that will actually be written and remains cancellable.

### Q11 · Timeline layers and controls

Timeline rows share the geometry in `laneMetrics.ts`. Keep the ruler, playback, snap edges, clip ends and preview on the same time axis. Reserve space for the locked and muted states. Exercise the affected row at narrow width and with several tracks.

## C2 · Retouch

Dải công cụ nằm gọn mép trái, thông số điều chỉnh ở cột phải tách biệt để giữ tối đa diện tích khung ảnh. Filmstrip đi cùng canvas. Nút ở thanh tên ảnh thu/mở cột thông số.

### Q14 · Shoot & Album — header, list screen, editor, back path

The shoot controls live in the Retouch header. On narrow windows retain accessible names as labels collapse. Album opens below the header. Back or Escape exits the current book before the album list. Finish the save before leaving.

### Export photos and New document dialogs

The export dialog reads its scope and thumbnails from `retouch/ExportDialogHost.tsx`. Preserve the selected output folder, preset and count. Use the same create/export dialog primitives for a new document.

### Design tab — Photoshop-style Layers panel

The layer list follows the visual stack. Keep the selected layer, lock and visibility distinct. Rename, reorder and change a layer through the editor history. Timeline and Design share `components/ui/ContextMenu.tsx`.

### Colour tab and engine-dependent controls

Keep image controls unavailable until the actual engine capability is ready. For EXIF, crop and histogram read the active photo. Raw measurements shown to the user must use the same units as the engine.

## C3 · Config Hub

### Q10 · Config Hub — one architecture for all three workspaces

The active workspace supplies its own settings. Retouch exposes image models, tuning and export defaults. Fast Cut exposes render, audio, watermark and video folders. Download exposes links, cookies and output options. System, storage and update settings are shared. `app/src/components/ControlCenter.tsx` owns tab visibility.

Model cards show readiness and a useful action. Keep full filesystem paths in details. Missing prerequisites disable the dependent option and explain what is needed. The active tab must remain valid when switching workspaces. Use `check:cchub` when changing these slots.

## Download

Queue hiển thị tác vụ và tuỳ chọn. Recent downloads hiển thị file đã tải qua các phiên. Network chứa phép đo tốc độ và thống kê đang chạy. Dòng nhập URL truy cập được từ cả ba màn hình.
