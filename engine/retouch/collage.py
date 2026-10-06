"""
COLLAGE EXPORT — N photos in, ONE file out (behaviour per Boss's collage decisions).

=================================================================================================
VÌ SAO FILE NÀY CHỈ LÀM HÌNH HỌC VÀ GHÉP, KHÔNG LÀM PIXEL
=================================================================================================
The pixels of EACH TILE go through `pipeline._render_full` — the same single door as single-photo
export and the 1:1 loupe. That is not convenience but the condition for the invariant "what I
approve is what I get" at tile level: the user edits a photo in a collage with the SAME nine tabs
(a tile keeps only `photoId`, never a copy of params), so the exported tile must match that photo's
own single export. Copying the `apply(...)` chain here would be a time bomb for the "change one
argument, forget the other function" bug class that has already struck twice (see the
`_render_full` docstring).

File này chỉ giữ phần KHÔNG có ở đường ảnh đơn: dựng nền canvas, tính hộp ô, mặt nạ hình,
dán và viền. Mọi công thức hình học PHẢI khớp từng phép tính với `app/src/lib/collage.ts`
(`cellRect` / `tileImageRect` / `shapeClipPath`) — đó là nguồn chuẩn, vì preview người dùng
duyệt được vẽ bằng đúng các hàm ấy. Lệch một công thức là preview nói dối ở mức bố cục.

=================================================================================================
TWO QUALITY × RESOURCE DECISIONS (Boss decisions)
=================================================================================================
`quality == "canvas"` (DEFAULT — "Photoshop style"): each tile renders AT TILE SIZE. A 1/9-frame
tile loads only ~600 px instead of 8192 px — requesting a large size for a small tile hits the
measured 67× cliff (§B-4 of `docs/BAY-RETOUCH.md`, "LRU cliff"), and export has no reason to climb
that cliff either: pixels beyond the tile size are downscaled to tile size when pasted anyway.
`quality == "full"`: render at ORIGINAL size and then downscale — for people who will enlarge tiles
later, paid for with the single-photo export time times the number of tiles.

RAM đi TỪNG Ô MỘT: render → dán → `del` ngay. Chín ô khổ gốc float32 sống cùng lúc là ~5 GB
chưa kể canvas — máy 8 GB chết trước khi kịp ghi file.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from . import background
from . import geometry
from .params import RetouchParams

__all__ = ["render_collage"]


# ── MÀU ─────────────────────────────────────────────────────────────────────────────────────────


def _hex_bgr(raw: Any, fallback: tuple[float, float, float]) -> tuple[float, float, float]:
    """
    `#rrggbb`/`#rgb` (kiểu CSS app gửi sang) → BGR float 0..1 — thứ tự kênh của toàn engine.

    Hỏng thì trả `fallback` chứ KHÔNG ném: một mã màu sai chính tả trong payload không được phép
    giết cả lô xuất; nền trắng sai màu là lỗi thấy được và sửa được, job "failed" giữa chừng thì
    người dùng mất trắng thời gian chờ.
    """
    s = str(raw or "").strip().lstrip("#")
    if len(s) == 3:
        s = "".join(ch * 2 for ch in s)
    if len(s) != 6:
        return fallback
    try:
        r, g, b = (int(s[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    except ValueError:
        return fallback
    return (b, g, r)


def _canvas_for(bg: dict[str, Any], h: int, w: int) -> tuple[np.ndarray, np.ndarray | None]:
    """
    Canvas background float32 BGR 0..1 + alpha float32 (0..1), or `None` for a solid background.

    Chuyển sắc DÙNG LẠI `background._gradient_plate` chứ không chế bản thứ hai — cùng lý do đã
    ghi ở chính file đó khi nó dùng lại `_dither`: hai bộ dựng dốc là hai chỗ để lệch, và tấm
    của `_gradient_plate` đã mang sẵn dither chống banding mà một bản `np.linspace` tay không có.

    QUY ĐỔI GÓC: app ghi góc theo CSS `linear-gradient` (0° = `to` ở MÉP TRÊN, quay theo chiều
    kim đồng hồ), còn `_gradient_t` của engine đo theo trục ảnh (θ=90° cho dốc trên→dưới, `from`
    ở trên). Đối chiếu hai quy ước trên các góc 0/90/180: θ_engine = θ_css − 90. Không quy đổi
    thì mọi dốc lệch đúng một phần tư vòng — preview một hướng, file một hướng.
    """
    kind = str(bg.get("type") or "color").lower()
    if kind == "transparent":
        # Nền đen + alpha 0: pixel màu dưới alpha-0 không hiện ở đâu, nhưng đen là lựa chọn
        # an toàn cho phần mềm đọc PNG bỏ alpha (đen lộ ra dễ thấy hơn trắng lẫn vào nền giấy).
        return np.zeros((h, w, 3), dtype=np.float32), np.zeros((h, w), dtype=np.float32)
    if kind == "gradient":
        spec = ("linear",
                _hex_bgr(bg.get("from"), (1.0, 1.0, 1.0)),
                _hex_bgr(bg.get("to"), (0.45, 0.45, 0.45)),
                float(bg.get("angle") or 0.0) - 90.0,   # CSS → engine, xem docstring
                0.5, 0.5, background.GRADIENT_SCALE_REF)
        return background._gradient_plate(spec, h, w), None
    c = _hex_bgr(bg.get("color"), (1.0, 1.0, 1.0))
    return np.full((h, w, 3), np.asarray(c, dtype=np.float32), dtype=np.float32), None


# ── HÌNH HỌC — PHẢI KHỚP TỪNG PHÉP TÍNH VỚI app/src/lib/collage.ts ─────────────────────────────


def _cell_box(rect: dict[str, Any], W: int, H: int,
              gutter_pct: float, shape: str | None = None) -> tuple[float, float, float, float]:
    """
    `cellRect` bản Python: hộp px của ô từ `rect` chuẩn hoá 0..1, ĐÃ trừ gutter.

    Gutter trừ MỌI phía nửa khe (`g/2`) — hai ô liền nhau cách nhau đúng `g`, mép canvas cũng
    có lề `g/2` để bản in bị xén không mất một dải ảnh. Tính theo cạnh NGẮN canvas, kẹp w/h ≥ 1
    — y nguyên từng chữ công thức TS, vì hộp này quyết định preview và file có cùng bố cục không.

    MỘT CÔNG THỨC CHO MỌI HÌNH, KỂ CẢ NHÁT XIÊN (sửa 03/08 tối, cùng nhịp với `cellRect` TS):
    bản đầu cho `slant-*` đi tắt không trừ gì, vì lúc đó `_cell_mask` chưa biết gutter. Nay khe
    ở đường chung đã nằm trong mặt nạ, ngoại lệ ấy chỉ còn để lại đúng một hậu quả — bố cục xiên
    là bố cục duy nhất không có lề ngoài, ảnh dính sát bốn mép giấy dù Khe hở kéo hết cỡ. Hai ô
    xiên có CÙNG một `rect` nên cùng hụt `g/2` như nhau, mép chung không xê dịch.

    `shape` vì thế không còn đổi kết quả — giữ tham số để chữ ký không gãy ở chỗ gọi và để lần
    sau có hình cần ngoại lệ thì đã có sẵn chỗ đứng.
    """
    _ = shape                               # xem docstring: mọi hình nay chung một phép trừ
    g = min(W, H) * float(gutter_pct or 0.0) / 100.0
    half = g / 2.0
    return (float(rect.get("x") or 0.0) * W + half,
            float(rect.get("y") or 0.0) * H + half,
            max(1.0, float(rect.get("w") or 0.0) * W - g),
            max(1.0, float(rect.get("h") or 0.0) * H - g))


def _image_rect(box_w: float, box_h: float, src_w: float, src_h: float, fit: str,
                zoom: float, off_x: float, off_y: float) -> tuple[float, float, float, float]:
    """`tileImageRect` bản Python: khung ảnh TRONG ô (px, gốc toạ độ là góc hộp ô)."""
    scale = (max if fit != "contain" else min)(box_w / src_w, box_h / src_h) * zoom
    w, h = src_w * scale, src_h * scale
    return ((box_w - w) / 2.0 + off_x * box_w,
            (box_h - h) / 2.0 + off_y * box_h, w, h)


#: Hệ số siêu lấy mẫu khi vẽ mặt nạ. 2 là đủ: nét vẽ đã đi LINE_AA, thu INTER_AREA về 1× trộn
#: thêm 4 mẫu phủ mỗi pixel — biên mượt tương đương vẽ 4× mà mặt nạ tạm chỉ ăn 4 lần RAM ô
#: thay vì 16 lần (ô chiếm trọn canvas A4 ở 4× là 139 MB, ở 2× còn 35 MB).
_SS = 2


#: Độ nghiêng nhát xiên — % chiều cao ô. PHẢI khớp `SLANT_TILT` bên `app/src/lib/collage.ts`:
#: lệch một số là hình trên màn hình và hình trong file xuất cắt ở hai chỗ khác nhau.
_SLANT_TILT = 5.0


def _cell_mask(w: int, h: int, radius_px: float, shape: str, gutter_pct: float = 0.0) -> np.ndarray:
    """
    Mặt nạ float32 (h, w) 0..1 của một ô = rounded-rect ∩ shape, biên đã làm mềm.

    `shapeClipPath` bản raster: circle = ellipse NỘI TIẾP hộp, tri-* = tam giác 3 đỉnh hộp,
    diamond = thoi 4 trung điểm, slant-* = nhát xiên nghiêng `_SLANT_TILT`% chiều cao (cặp
    trên/dưới khớp nhau).

    `gutter_pct` — % CHIỀU CAO Ô — CHỈ có nghĩa với `slant-*`, và chỉ cho ĐƯỜNG CHUNG của cặp:
    lề ngoài bốn mép đã do `_cell_box` trừ như mọi hình khác, nhưng hai ô xiên có cùng một hộp
    nên mép chung của chúng không hề nhúc nhích theo phép trừ đó — khe ở đó phải do chính mặt nạ
    lùi mỗi ô nửa khe. Bo góc áp cho MỌI shape bằng phép GIAO hai mặt nạ — đúng hợp đồng với
    app: một tam giác với radius > 0 bị «gọt» ba đỉnh chứ không phải bỏ qua radius.

    Vẽ ở 2× với LINE_AA rồi thu INTER_AREA (xem `_SS`) — đường rẻ nhất cho biên mềm ~1px mà
    không đụng GaussianBlur (blur làm mềm cả biên THẲNG đứng/ngang vốn không cần, và ở khe
    gutter hẹp hai ô kề nhau sẽ «nhoè chạm» vào nhau).
    """
    W2, H2 = w * _SS, h * _SS
    # Rounded-rect: hai chữ nhật chữ thập + bốn góc tròn — biên thẳng nằm trên lưới pixel nên
    # không cần AA, chỉ bốn cung tròn đi LINE_AA. Bán kính kẹp ở nửa cạnh ngắn: radius 50% là
    # đã tròn hết mức, số to hơn từ client không được phép làm bốn cung chồng lấn ngược nhau.
    r2 = max(0, min(int(round(radius_px * _SS)), min(W2, H2) // 2))
    rr = np.zeros((H2, W2), dtype=np.uint8)
    if r2 <= 0:
        rr[:] = 255
    else:
        cv2.rectangle(rr, (r2, 0), (W2 - 1 - r2, H2 - 1), 255, -1)
        cv2.rectangle(rr, (0, r2), (W2 - 1, H2 - 1 - r2), 255, -1)
        for cx, cy in ((r2, r2), (W2 - 1 - r2, r2), (r2, H2 - 1 - r2),
                       (W2 - 1 - r2, H2 - 1 - r2)):
            cv2.circle(rr, (cx, cy), r2, 255, -1, cv2.LINE_AA)

    shp = str(shape or "rect").lower()
    if shp != "rect":
        sm = np.zeros((H2, W2), dtype=np.uint8)
        x1, y1 = W2 - 1, H2 - 1
        cx, cy = x1 // 2, y1 // 2
        if shp == "circle":
            cv2.ellipse(sm, (cx, cy), (x1 // 2, y1 // 2), 0, 0, 360, 255, -1, cv2.LINE_AA)
        elif shp in ("tri-tl", "tri-tr", "tri-bl", "tri-br"):
            pts = {"tri-tl": [(0, 0), (x1, 0), (0, y1)],
                   "tri-tr": [(0, 0), (x1, 0), (x1, y1)],
                   "tri-bl": [(0, 0), (0, y1), (x1, y1)],
                   "tri-br": [(x1, 0), (x1, y1), (0, y1)]}[shp]
            cv2.fillConvexPoly(sm, np.asarray(pts, dtype=np.int32), 255, cv2.LINE_AA)
        elif shp == "diamond":
            pts = [(cx, 0), (x1, cy), (cx, y1), (0, cy)]
            cv2.fillConvexPoly(sm, np.asarray(pts, dtype=np.int32), 255, cv2.LINE_AA)
        elif shp in ("slant-t", "slant-b", "slant-t2", "slant-b2"):
            # Cùng công thức với `shapeClipPath`: mép chung đi từ (0, 50∓T) tới (x1, 50±T),
            # mỗi ô lùi nửa khe. Chia 100 vì T và gutter đều là PHẦN TRĂM chiều cao ô.
            t = _SLANT_TILT / 100.0 * y1
            g = max(0.0, gutter_pct) / 200.0 * y1
            mid = y1 / 2.0
            if shp == "slant-t":
                pts = [(0, 0), (x1, 0), (x1, mid + t - g), (0, mid - t - g)]
            elif shp == "slant-b":
                pts = [(0, mid - t + g), (x1, mid + t + g), (x1, y1), (0, y1)]
            elif shp == "slant-t2":
                pts = [(0, 0), (x1, 0), (x1, mid - t - g), (0, mid + t - g)]
            else:
                pts = [(0, mid + t + g), (x1, mid - t + g), (x1, y1), (0, y1)]
            cv2.fillConvexPoly(sm, np.asarray(pts, dtype=np.int32), 255, cv2.LINE_AA)
        else:
            sm[:] = 255                      # shape lạ từ client mới hơn: coi như rect, không nổ
        cv2.min(rr, sm, dst=rr)
        del sm
    m = cv2.resize(rr, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    m *= np.float32(1.0 / 255.0)
    del rr
    return m


# (Đã bỏ `_stroke_mask` 27/08 — nét viền distance-transform chỉ nhìn thấy pixel 0 TRONG mảng
# mặt nạ nên bỏ trắng mọi mép thẳng của ô chữ nhật; dải viền nay là NGOÀI − TRONG trong
# `render_collage`, đúng mô hình hai lớp DOM của CollageCanvas. Bản cũ tra ở git trước mốc này.)


# ── LOAD SIZE FOR ONE TILE (the two quality × resource decisions above) ─────────────────────────


def _src_size(path: Path) -> tuple[int, int] | None:
    """
    (w, h) của ảnh nguồn SAU EXIF orientation, đọc từ header — không decode cả ảnh.

    Cần cho `_load_size_for_cell`: khổ ảnh-trong-ô theo cover/zoom phụ thuộc TỈ LỆ khung ảnh,
    mà tỉ lệ thì nằm ngay trong header. Decode 45 MP chỉ để biết nó 3:4 là trả 1,8 giây cho một
    con số miễn phí. Orientation 5-8 XOAY DỌC↔NGANG nên phải tráo w/h — `_load` của pipeline
    trả ảnh đã xoay, quên tráo ở đây là mọi ảnh chân dung bị ước khổ theo chiều nằm.
    """
    try:
        from PIL import Image
        with Image.open(path) as im:
            w, h = im.size
            if im.getexif().get(274, 1) in (5, 6, 7, 8):
                w, h = h, w
        return int(w), int(h)
    except Exception:                                              # noqa: BLE001
        return None


def _load_size_for_cell(cell: dict[str, Any], box_w: float, box_h: float,
                        params: dict[str, Any]) -> int | None:
    """
    Khổ nạp cho MỘT ô ở `quality == "canvas"` — `None` = khổ gốc (không ước được thì thà đắt
    chứ không được ra ảnh mờ).

    Cạnh dài của ẢNH TRONG Ô sau cover/zoom (chính `max(w, h)` của `tileImageRect`) × 1.05 dự
    phòng làm tròn, kẹp ≤ khổ gốc — nạp bằng gốc trở lên thì `None` cho `_load` đi đường nguyên
    bản, khỏi resize một lần vô ích.

    BẪY CROP chép NGUYÊN từ `pipeline._load_size_for` (chịu chung một bẫy thì chung một thuốc):
    geometry CẮT ảnh nhỏ đi sau apply, nên có crop phải nạp DƯ theo khung cắt — chia cho cạnh
    NHỎ của rect, thêm 20% khi có xoay vì hình chữ nhật nội tiếp co lại.
    """
    src = _src_size(Path(str(cell.get("path"))))
    if src is None:
        return None
    sw, sh = src
    fit = str(cell.get("fit") or "cover").lower()
    zoom = float(cell.get("zoom") or 1.0)
    _ix, _iy, iw, ih = _image_rect(box_w, box_h, sw, sh, fit, zoom, 0.0, 0.0)
    load = int(math.ceil(max(iw, ih) * 1.05))
    crop_raw = (params or {}).get("crop") or {}
    rect = crop_raw.get("rect")
    if isinstance(rect, (list, tuple)) and len(rect) == 4:
        frac = float(min(max(rect[2], 1e-3), 1.0, max(rect[3], 1e-3)))
        if frac < 1.0:
            load = int(math.ceil(load / frac))
    if float(crop_raw.get("angle") or 0.0) != 0.0:
        load = int(math.ceil(load * 1.2))
    return load if load < max(sw, sh) else None


# ── GHÉP ────────────────────────────────────────────────────────────────────────────────────────


def render_collage(spec: dict[str, Any],
                   settings: dict[str, Any]) -> tuple[np.ndarray, np.ndarray | None]:
    """
    Dựng MỘT canvas collage: (canvas float32 BGR 0..1, alpha_u8 | None).

    `alpha_u8` chỉ khác `None` khi nền `transparent` — người chọn nền trong suốt là chọn MỘT
    KẾT QUẢ: file có kênh alpha (cùng lập luận với nhánh forced_png của ảnh đơn). Ô không có
    `path` bị BỎ QUA cho nền lộ ra — bố cục 6 ô mới rót 4 ảnh là ca thường, không phải lỗi.

    Đi TỪNG Ô: render (qua `pipeline._render_full` — một cửa pixel với ảnh đơn, xem đầu file),
    thu về khổ ảnh-trong-ô, cắt phần lòi ra ngoài hộp (cover), dán theo mặt nạ, viền, rồi `del`
    ngay — đỉnh RAM là canvas + MỘT ô, không phải canvas + N ô.
    """
    # Nạp trễ để tránh vòng import: pipeline (mở cửa `render_file`) → collage → pipeline.
    from . import pipeline as _pipe

    W = max(16, int(spec.get("w") or 0))
    H = max(16, int(spec.get("h") or 0))
    gutter = float(spec.get("gutter") or 0.0)
    radius_pct = float(spec.get("radius") or 0.0)
    quality = str(spec.get("quality") or "canvas").lower()
    border = spec.get("border") or None
    canvas, alpha_f = _canvas_for(dict(spec.get("background") or {}), H, W)
    # Viền: % cạnh NGẮN của CANVAS (hợp đồng payload) — cùng thước với gutter và cỡ logo tab
    # Thiết kế, để «viền 1» dày như nhau ở mọi ô bất kể ô to nhỏ.
    border_px = (min(W, H) * float(border.get("width") or 0.0) / 100.0
                 if isinstance(border, dict) else 0.0)
    border_bgr = (np.asarray(_hex_bgr(border.get("color"), (1.0, 1.0, 1.0)), dtype=np.float32)
                  if isinstance(border, dict) else None)
    tuning = _pipe._tuning()

    for cell in list(spec.get("cells") or []):
        if not isinstance(cell, dict) or not str(cell.get("path") or "").strip():
            continue                        # ô rỗng: nền lộ ra, KHÔNG lỗi (hợp đồng payload)
        rect = cell.get("rect")
        if not isinstance(rect, dict):
            continue                        # thiếu hộp bao thì không có chỗ nào để dán
        bx, by, bw, bh = _cell_box(rect, W, H, gutter, cell.get("shape"))
        # Hộp ô về LƯỚI PIXEL một lần ở đây; mọi thứ sau (mặt nạ, khung ảnh) tính trên khổ đã
        # làm tròn để mặt nạ và ảnh không lệch nhau nửa pixel ở hai phép làm tròn khác nhau.
        x0, y0 = int(round(bx)), int(round(by))
        x1, y1 = min(W, int(round(bx + bw))), min(H, int(round(by + bh)))
        x0, y0 = max(0, x0), max(0, y0)
        cw, ch = x1 - x0, y1 - y0
        if cw < 1 or ch < 1:
            continue                        # ô nằm trọn ngoài canvas — payload méo, bỏ qua

        params = dict(cell.get("params") or {})
        load_size = (None if quality == "full"
                     else _load_size_for_cell(cell, float(cw), float(ch), params))
        # MỘT CỬA PIXEL — xem đầu file. Render xong là có ảnh ĐÃ qua đủ chuỗi retouch + crop
        # của chính ảnh đó, trùng đường xuất ảnh đơn ở mức ô.
        p_cell = RetouchParams.from_dict(params)
        duong_o = Path(str(cell["path"]))
        r = _pipe._render_full(duong_o, p_cell, tuning, load_size)
        img = r.out
        # ── ALPHA NGUỒN CỦA Ô (audit 20/08) ─────────────────────────────────────────────
        # PNG cutout đặt vào ô mà dán RGB trần là lộ nguyên màu rác nằm dưới vùng trong suốt
        # — đúng triệu chứng «app tự chế nền» mà 19/08 vừa chữa cho ảnh đơn, chỉ khác chỗ
        # đứng: preview collage của app vẽ bằng canvas HTML (drawImage TÔN TRỌNG alpha) nên
        # trông đúng, còn file xuất thì sai. Cùng cổng với ảnh đơn: đổi nền THẬT thì thôi
        # (nền mới của Ô phủ kín ảnh trong ô); còn lại alpha nguồn nhân vào mặt nạ dán để
        # nền Ô lộ ra đúng chỗ nguồn thủng. Ảnh không alpha → `doc_alpha_nguon` trả None và
        # toàn bộ nhánh này là không-làm-gì — đối chứng trùng bit giữ ở test_png_alpha_nguon.
        #
        # Alpha đi qua CHÍNH `geometry.apply` với CHÍNH crop + anchor của ô (một kênh — trùng
        # bit kênh 0 của bản 3 kênh, xem khối alpha export trong `pipeline.render_file`),
        # tính TRƯỚC `del r` vì cần khổ `r.bgr` và `r.anchor`.
        a_cell = None
        mode_o = str(getattr(p_cell.background, "mode", "")).lower()
        if mode_o == "transparent" or not background.replaces(p_cell.background):
            a_goc = _pipe.doc_alpha_nguon(duong_o, r.bgr.shape[:2])
            if a_goc is not None:
                a_cell = np.clip(geometry.apply(a_goc,
                                                _pipe._crop_for_render(p_cell.crop, False),
                                                r.anchor), 0.0, 1.0)
                if a_cell.shape[:2] != img.shape[:2]:
                    a_cell = cv2.resize(a_cell, (img.shape[1], img.shape[0]),
                                        interpolation=cv2.INTER_LINEAR)
        del r                               # thả faces/subject/bgr nguồn NGAY — bgr là phần nặng

        sh, sw = img.shape[:2]
        fit = str(cell.get("fit") or "cover").lower()
        zoom = float(cell.get("zoom") or 1.0)
        off = dict(cell.get("offset") or {})
        # ── VIỀN LÙI ẢNH VÀO TRONG — THEO PREVIEW, KHÔNG PHẢI NGƯỢC LẠI (mũi R, 27/08) ──────
        # Hai bản viền (app và engine) sinh cùng lúc với hai nghĩa
        # khác nhau: CollageCanvas đặt ảnh trong HỘP NỘI DUNG đã lùi viền (rect − 2·borderPx,
        # viền là nền lộ ra quanh hộp), còn engine cover TRỌN hộp ô rồi kẻ nét ĐÈ lên ảnh.
        # Đo 27/08 (bàn đo nháp của mũi R, không còn trong kho; ca (c) của test_collage_export canh
        # lại đúng hợp đồng này): ô 970×720, viền 2% → ảnh trong file PHÓNG TO hơn màn hình 6,6%
        # — vuông chuẩn 227,5px thành 242px, lệch 0,725% cạnh dài, gấp rưỡi ngưỡng nghiệm thu 0,5%.
        # Preview là thứ Đại ca duyệt (§A-2 of `docs/BAY-RETOUCH.md`: «ảnh xem trước phải khớp ảnh
        # xuất ra») nên engine theo preview:
        # khung ảnh tính trên hộp nội dung (cw−2b, ch−2b) rồi tịnh tiến b — viền không còn ăn
        # vào ảnh. Kẹp b ≤ min(cw,ch)/4 là CHÍNH phép kẹp của CollageCanvas (viền không nuốt
        # quá 1/4 ô bé) — thiếu nó thì viền dày trên ô nhỏ lại lệch tiếp ở đúng chỗ vừa chữa.
        # border_px = 0 ⇒ b_cell = 0 ⇒ mọi con số y hệt bản cũ (đối chứng trùng-bit: ca (a)
        # của test_collage_export không viền vẫn phải ra từng pixel như trước).
        b_cell = min(border_px, min(cw, ch) / 4.0) if border_px >= 0.5 else 0.0
        # Khung ảnh trong ô tính trên khổ THẬT của bản render (sau crop/xoay của params) — đó
        # cũng là khổ mà preview của app đo được từ ảnh nó đang vẽ, nên cover/zoom hai bên khớp.
        ix, iy, iw, ih = _image_rect(float(cw) - 2.0 * b_cell, float(ch) - 2.0 * b_cell,
                                     float(sw), float(sh), fit, zoom,
                                     float(off.get("x") or 0.0), float(off.get("y") or 0.0))
        ix += b_cell
        iy += b_cell
        tw, th = max(1, int(round(iw))), max(1, int(round(ih)))
        if (tw, th) != (sw, sh):
            # Thu là INTER_AREA (phép trung bình đúng khi thu — xem `_fit_export`), phóng nhẹ
            # là INTER_LINEAR: ca phóng chỉ xảy ra khi ước khổ nạp hụt vài phần trăm (crop tay
            # đổi tỉ lệ) hoặc ảnh gốc bé hơn ô — đằng nào cũng không có thêm chi tiết mà giữ.
            interp = cv2.INTER_AREA if (tw < sw or th < sh) else cv2.INTER_LINEAR
            img = cv2.resize(img, (tw, th), interpolation=interp)
            if a_cell is not None:
                # Alpha co CÙNG phép lấy mẫu với ảnh của nó — hai mảng lệch kiểu nội suy là
                # biên trong suốt trượt nửa pixel so với màu, cùng bài học INTER_AREA của
                # `doc_alpha_nguon`.
                a_cell = cv2.resize(a_cell, (tw, th), interpolation=interp)
        ix0, iy0 = int(round(ix)), int(round(iy))

        # Giao khung ảnh với hộp ô: phần lòi ra (cover/zoom/offset) bị cắt, không dán tràn ô.
        dx0, dy0 = max(0, ix0), max(0, iy0)
        dx1, dy1 = min(cw, ix0 + tw), min(ch, iy0 + th)
        # Gutter vào mặt nạ quy về % CHIỀU CAO Ô (bên TS `shapeClipPath` nhận cùng đơn vị): gutter
        # gốc là % cạnh NGẮN CANVAS, nên đổi hệ tại đây chứ không đổi ở hai nơi rồi lệch.
        gut_cell = (min(W, H) * gutter / 100.0) / max(1.0, float(ch)) * 100.0
        radius_px = min(cw, ch) * radius_pct / 100.0
        mask = _cell_mask(cw, ch, radius_px, cell.get("shape"), gut_cell)
        # ── MẶT NẠ DÁN ẢNH = LỚP TRONG CỦA PREVIEW (mũi R, 27/08) ────────────────────────────
        # CollageCanvas dựng viền bằng HAI LỚP DOM: lớp ngoài (shape, radius r) mang màu viền
        # làm nền, hộp nội dung lùi vào b với CÙNG clipPath và radius r−b — ảnh bị cắt theo
        # LỚP TRONG. Bản cũ dán ảnh theo mặt nạ NGOÀI rồi kẻ nét bằng `_stroke_mask`, và nét đó
        # đo khoảng cách tới pixel 0 CỦA CHÍNH MẢNG mặt nạ: ô chữ nhật radius 0 có mặt nạ toàn
        # 1 — không một pixel 0 nào để đo — nên VIỀN KHÔNG ĐƯỢC VẼ ở mọi mép thẳng, chỉ hiện
        # quanh cung tròn/cạnh chéo (nơi mặt nạ có vùng 0). Preview vẽ đủ bốn mép. Từ nay engine
        # theo đúng mô hình hai lớp: ảnh dán theo mặt nạ TRONG (đã lùi b, radius r−b), dải viền
        # = NGOÀI − TRONG, phủ trọn khoảng lùi ở mọi hình. b_cell = 0 ⇒ mask_dan là chính mask
        # ⇒ ô không viền trùng bit với bản cũ.
        if b_cell >= 0.5:
            bi = int(round(b_cell))
            cw2, ch2 = max(1, cw - 2 * bi), max(1, ch - 2 * bi)
            trong = _cell_mask(cw2, ch2, max(0.0, radius_px - b_cell),
                               cell.get("shape"), gut_cell)
            mask_dan = np.zeros_like(mask)
            mask_dan[bi:bi + ch2, bi:bi + cw2] = trong
            del trong
        else:
            mask_dan = mask
        if dx1 > dx0 and dy1 > dy0:
            sub = img[dy0 - iy0:dy1 - iy0, dx0 - ix0:dx1 - ix0]
            m3 = mask_dan[dy0:dy1, dx0:dx1, None]
            if a_cell is not None:
                # Độ phủ hiệu dụng = mặt nạ hình Ô × alpha nguồn — PHÉP NHÂN hai lớp, đúng
                # phép GIAO của khối alpha ảnh đơn. Nhân vào m3 một lần là cả màu (dưới) lẫn
                # kênh alpha canvas (nhánh `alpha_f`, đọc m3[..., 0]) cùng nhận một con số.
                m3 = m3 * a_cell[dy0 - iy0:dy1 - iy0, dx0 - ix0:dx1 - ix0, None]
            region = canvas[y0 + dy0:y0 + dy1, x0 + dx0:x0 + dx1]
            # Trộn TẠI CHỖ trên lát canvas — không dựng bản sao (canvas A4 float32 là 100 MB,
            # mỗi bản sao thừa là một bậc thang nữa lên đỉnh RAM).
            region *= (1.0 - m3)
            region += sub * m3
            if alpha_f is not None:
                a = alpha_f[y0 + dy0:y0 + dy1, x0 + dx0:x0 + dx1]
                m2 = m3[..., 0]
                a *= (1.0 - m2)
                a += m2
            del sub, m3
        del img, a_cell

        # Viền vẽ SAU ảnh, cùng mặt nạ hình nên ôm đúng biên đã bo/đã gọt. Từ 27/08 ảnh đã LÙI
        # vào trong đúng bề dày viền (xem khối b_cell ở trên) nên nét này phủ dải NỀN lộ ra
        # quanh hộp nội dung — trùng hình với preview (nền lớp clip mang màu viền) — chứ không
        # còn đè lên ảnh. Bề dày dùng b_cell ĐÃ KẸP: nét và khoảng lùi phải là MỘT con số, lệch
        # nhau là hở một khe nền canvas ngay trong ô. Ô rỗng không tới được đây — không có
        # khung viền treo trên nền trống.
        if border_bgr is not None and b_cell >= 0.5:
            # Dải viền = mặt nạ NGOÀI − mặt nạ TRONG (mô hình hai lớp của preview, xem khối
            # mask_dan ở trên) — phủ trọn khoảng lùi quanh hộp nội dung ở MỌI hình, kể cả bốn
            # mép thẳng của ô chữ nhật mà `_stroke_mask` cũ không nhìn thấy.
            s = np.clip(mask - mask_dan, 0.0, 1.0)
            s3 = s[..., None]
            region = canvas[y0:y1, x0:x1]
            region *= (1.0 - s3)
            region += border_bgr * s3
            if alpha_f is not None:
                a = alpha_f[y0:y1, x0:x1]
                a *= (1.0 - s)
                a += s
            del s, s3
        if mask_dan is not mask:
            del mask_dan
        del mask

    if alpha_f is None:
        return canvas, None
    alpha_u8 = np.clip(alpha_f * 255.0 + 0.5, 0, 255).astype(np.uint8)
    del alpha_f
    return canvas, alpha_u8
