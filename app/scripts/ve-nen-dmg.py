#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Nền Finder 700×520 pt, @144 dpi — phong cách Terminal Studio Branding của SKY Engine.

Đồng bộ 100% với token trong `app/src/styles/studio.css` & `console.css`:
  · Nền darkroom `#0e0e0e` + lưới chấm 20 pt, khung bề mặt `#151515`, viền 1 px `#2b2b2b`,
    bo góc kỹ thuật 2 px, thanh nhấn trên `#63c7fa` và thanh trạng thái `SKY` đáy cửa sổ.
  · Mark chính thức `app/src/assets/sky.svg` vẽ vector sắc nét (supersampling 4× → LANCZOS 2×).
  · Bốn item là icon Finder thật: giữ nền trống tại đúng toạ độ khai trong `make-dmg.sh`.
  · Chừa 30 pt đáy an toàn (`408 + 60 = 468 ≤ 490`) cho máy bật Path Bar; tên file do Finder vẽ.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

GOC = Path(__file__).resolve().parent.parent  # app/
RA = GOC / "src-tauri" / "dmg-background.png"

# Số phiên bản đọc từ tauri.conf.json, không bao giờ gõ cứng.
_VER_DAY = json.loads((GOC / "src-tauri" / "tauri.conf.json").read_text("utf-8"))["version"]
VER = ".".join(_VER_DAY.split(".")[:2])

# ── Hình học (điểm/pt — vẽ ở 4× rồi hạ LANCZOS về 2× @144 dpi cho nét vector tuyệt đối) ────
NOI_DUNG_W = 700
NOI_DUNG_H = 520          # vùng NỘI DUNG; cửa sổ cao hơn đúng TITLE_H
TITLE_H = 28              # thanh tiêu đề Finder (700 × 548 pt)

# Tâm ô 4 icon Finder (khớp từng số với make-dmg.sh và kiem-bocuc-dmg.py):
# Hàng trên đối xứng chính giữa x = 350 (185 và 515); hàng dưới đối xứng hai ô [20..350] & [350..680].
ICON_TREN_Y = 224
ICON_DUOI_Y = 408
COT_TRAI_X = 185
COT_PHAI_X = 515
PHU_TRAI_X = 102
PHU_PHAI_X = 432
LE_DAY_AN_TOAN = 30       # 30 pt cuối cho máy bật Path Bar
NHAN_FINDER_DY = 60       # nhãn tên file Finder nằm ~52–60 pt dưới tâm icon 80 pt

S = 4                     # supersample factor (2800 × 2080 → 1400 × 1040 @144 dpi)
W, H = NOI_DUNG_W * S, NOI_DUNG_H * S

# ── Token màu darkroom từ app/src/styles/studio.css ─────────────────────────────────────────
CANVAS = (14, 14, 14, 255)             # --studio-canvas: #0e0e0e
SURFACE = (21, 21, 21, 255)            # --studio-surface: #151515
SURFACE_BAR = (26, 26, 26, 255)        # header bar của card: #1a1a1a
SUNKEN = (16, 16, 16, 255)             # ô bay tối bên trong: #101010
TARGET_BG = (15, 24, 30, 255)          # ô đích Applications hơi ánh xanh SKY
STATUS_BG = (10, 10, 10, 255)          # --studio-status-bg: #0a0a0a
HAIRLINE = (43, 43, 43, 255)           # --studio-hairline: #2b2b2b
RULE_SOFT = (36, 36, 36, 255)          # vạch chia mảnh bên trong
RULE_STRONG = (66, 66, 66, 255)        # --studio-rule-strong: #424242

INK = (244, 242, 237, 255)             # --studio-ink: #f4f2ed
INK_SOFT = (196, 192, 184, 255)        # --studio-ink-soft: #c4c0b8
INK_MUTE = (142, 138, 130, 255)        # --studio-ink-mute: #8e8a82
INK_DIM = (105, 102, 96, 255)          # nhãn phụ trầm hơn

BRAND = (99, 199, 250, 255)            # --studio-brand: #63c7fa
BRAND_LIGHT = (181, 217, 242, 255)     # petal nhạt của sky.svg: #b5d9f2
BRAND_YELLOW = (249, 236, 0, 255)      # chấm vàng của sky.svg: #f9ec00
BRAND_INK = (152, 220, 252, 255)       # --studio-brand-ink: #98dcfc
BRAND_TINT = (22, 42, 54, 255)         # rgba(99, 199, 250, 0.14) trên #151515
BRAND_LINE = (52, 102, 128, 255)       # rgba(99, 199, 250, 0.38) trên #151515
ON_BRAND = (11, 25, 34, 255)           # --studio-on-brand: #0b1922

OK = (93, 212, 150, 255)               # --studio-ok: #5dd496
OK_INK = (132, 224, 175, 255)          # --studio-ok-ink: #84e0af
OK_TINT = (22, 41, 31, 255)            # rgba(69, 201, 126, 0.14) trên #151515
OK_LINE = (45, 96, 68, 255)            # rgba(69, 201, 126, 0.36) trên #151515

# Nền biển tên (nameplate) cho 4 nhãn tên file do macOS Finder vẽ:
# Khi cửa sổ Finder có ảnh nền (backgroundType = 2), macOS luôn vẽ tên file màu ĐEN kể cả Dark Mode.
# Dùng dải biển tên sáng kiểu nhãn thiết bị terminal để tên file đen sắc nét, có chủ đích & dễ đọc 100%.
PLATE_NEUTRAL = (232, 230, 224, 255)   # giấy studio ấm dịu (#e8e6e0)
PLATE_NEUTRAL_EDGE = (190, 187, 179, 255)
PLATE_TARGET = (140, 215, 252, 255)    # xanh SKY sáng (#8cd7fc) đồng điệu nút SKY ở đáy
PLATE_TARGET_EDGE = (184, 232, 254, 255)
PLATE_OK = (218, 236, 226, 255)        # xanh lá dịu (#daece2) cho gói Python 3.12
PLATE_OK_EDGE = (162, 208, 183, 255)

DOT_GRID = (242, 239, 234, 22)         # --studio-grid-dot: rgba(242,239,234,0.085)
DOT_INNER = (242, 239, 234, 13)        # lưới chấm mảnh trong card


def pt(v: float) -> int:
    return int(round(v * S))


def font_sans(size_pt: float, weight: str = "Regular") -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype("/System/Library/Fonts/SFNS.ttf", pt(size_pt))
    try:
        f.set_variation_by_name(weight)
    except Exception:
        pass
    return f


def font_mono(size_pt: float, weight: str = "Regular") -> ImageFont.FreeTypeFont:
    """SF Mono biến thiên — đủ 100% dấu tiếng Việt hoa/thường (`Ả Ế Ầ Ẫ`) và ký hiệu `→`."""
    f = ImageFont.truetype("/System/Library/Fonts/SFNSMono.ttf", pt(size_pt))
    try:
        f.set_variation_by_name(weight)
    except Exception:
        pass
    return f


def draw_text_left(d: ImageDraw.ImageDraw, x_pt: float, cy_pt: float, text: str, f, fill) -> float:
    """Vẽ chữ canh trái, tâm dọc tại `cy_pt`. Trả về toạ độ x kết thúc (pt)."""
    bb = d.textbbox((0, 0), text, font=f)
    h = bb[3] - bb[1]
    d.text((pt(x_pt) - bb[0], pt(cy_pt) - h / 2 - bb[1]), text, font=f, fill=fill)
    return x_pt + (bb[2] - bb[0]) / S


def draw_text_right(d: ImageDraw.ImageDraw, x_right_pt: float, cy_pt: float, text: str, f, fill) -> float:
    """Vẽ chữ canh phải tại `x_right_pt`. Trả về toạ độ x bắt đầu (pt)."""
    bb = d.textbbox((0, 0), text, font=f)
    w, h = bb[2] - bb[0], bb[3] - bb[1]
    d.text((pt(x_right_pt) - w - bb[0], pt(cy_pt) - h / 2 - bb[1]), text, font=f, fill=fill)
    return x_right_pt - w / S


def draw_text_center(d: ImageDraw.ImageDraw, cx_pt: float, cy_pt: float, text: str, f, fill) -> None:
    bb = d.textbbox((0, 0), text, font=f)
    w, h = bb[2] - bb[0], bb[3] - bb[1]
    d.text((pt(cx_pt) - w / 2 - bb[0], pt(cy_pt) - h / 2 - bb[1]), text, font=f, fill=fill)


def draw_pill(d: ImageDraw.ImageDraw, x_pt: float, cy_pt: float, text: str, f,
              fg, bg, border, pad_x: float = 7.0, h_pt: float = 18.0, align: str = "left") -> tuple[float, float]:
    """Vẽ nhãn chip kiểu terminal (bo góc 2 pt, viền 1 pt). Trả về `(x0, x1)` theo pt."""
    bb = d.textbbox((0, 0), text, font=f)
    tw = (bb[2] - bb[0]) / S
    w_pt = tw + pad_x * 2
    if align == "right":
        x0 = x_pt - w_pt
    elif align == "center":
        x0 = x_pt - w_pt / 2
    else:
        x0 = x_pt
    x1 = x0 + w_pt
    y0, y1 = cy_pt - h_pt / 2, cy_pt + h_pt / 2
    d.rounded_rectangle((pt(x0), pt(y0), pt(x1), pt(y1)), radius=pt(2.0), fill=bg, outline=border, width=pt(1.0))
    draw_text_center(d, (x0 + x1) / 2, cy_pt, text, f, fg)
    return x0, x1


def draw_sky_mark(im: Image.Image, x_pt: float, y_pt: float, height_pt: float) -> None:
    """Vẽ chính xác hình học của `app/src/assets/sky.svg` (1000×662) bằng đường cong đa giác mịn ở 4×."""
    scale = (height_pt * S) / 662.0
    ox, oy = x_pt * S, y_pt * S
    d = ImageDraw.Draw(im)

    def petal_pts(tx: float, ty: float, deg: float) -> list[tuple[float, float]]:
        # Hình gốc trong sky.svg: M0 155 A155 155 0 0 1 155 0 H310 V155 A155 155 0 0 1 155 310 A155 155 0 0 1 0 155 Z
        # Góc vuông ở trên-phải (310, 0), ba góc còn lại bo cung bán kính 155 quanh tâm (155, 155).
        raw: list[tuple[float, float]] = [(310.0, 0.0), (310.0, 155.0)]
        # Cung từ 0° đến 270° (theo chiều kim đồng hồ trên trục y hướng xuống: (310,155) → (155,310) → (0,155) → (155,0))
        steps = 48
        for i in range(1, steps + 1):
            ang = math.radians(270.0 * i / steps)
            raw.append((155.0 + 155.0 * math.cos(ang), 155.0 + 155.0 * math.sin(ang)))
        rad = math.radians(deg)
        ca, sa = math.cos(rad), math.sin(rad)
        out = []
        for px, py in raw:
            rx = (px - 155.0) * ca - (py - 155.0) * sa + 155.0 + tx
            ry = (px - 155.0) * sa + (py - 155.0) * ca + 155.0 + ty
            out.append((ox + rx * scale, oy + ry * scale))
        return out

    # Đúng 4 góc xoay của sky.svg: tl=90, tr=180, bl=270, br=270 (KHÔNG đối xứng 4 chiều!)
    d.polygon(petal_pts(8, 2, 90), fill=BRAND_LIGHT)
    d.polygon(petal_pts(345, 2, 180), fill=BRAND)
    d.polygon(petal_pts(8, 352, 270), fill=BRAND_LIGHT)
    d.polygon(petal_pts(345, 352, 270), fill=BRAND)

    # Giọt nước: M845 390 C 782 336 690 282 690 155 A 155 155 0 0 1 1000 155 C 1000 282 908 336 845 390 Z
    def cubic(p0, p1, p2, p3, n=24):
        pts = []
        for i in range(n + 1):
            t = i / n
            mt = 1.0 - t
            x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
            y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
            pts.append((ox + x * scale, oy + y * scale))
        return pts

    drop = cubic((845, 390), (782, 336), (690, 282), (690, 155), 24)
    for i in range(1, 32):
        ang = math.radians(180.0 + 180.0 * i / 32)
        drop.append((ox + (845.0 + 155.0 * math.cos(ang)) * scale,
                     oy + (155.0 + 155.0 * math.sin(ang)) * scale))
    drop += cubic((1000, 155), (1000, 282), (908, 336), (845, 390), 24)
    d.polygon(drop, fill=BRAND_LIGHT)

    # Chấm tròn vàng dưới giọt nước: cx=845, cy=530, r=118
    cx, cy, r = ox + 845.0 * scale, oy + 530.0 * scale, 118.0 * scale
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=BRAND_YELLOW)


def draw_dot_grid(im: Image.Image, box_pt: tuple[float, float, float, float], step_pt: float, color) -> None:
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    x0, y0, x1, y1 = box_pt
    r = max(1, int(round(0.75 * S)))
    y = y0 + step_pt / 2
    while y < y1:
        x = x0 + step_pt / 2
        while x < x1:
            cx, cy = pt(x), pt(y)
            od.ellipse((cx - r, cy - r, cx + r, cy + r), fill=color)
            x += step_pt
        y += step_pt
    im.alpha_composite(overlay)


def draw_dashed_rect(d: ImageDraw.ImageDraw, box_pt: tuple[float, float, float, float],
                     color, dash_pt: float = 5.0, gap_pt: float = 4.0, width_pt: float = 1.0) -> None:
    x0, y0, x1, y1 = box_pt
    w = max(1, pt(width_pt))
    step = dash_pt + gap_pt
    # Trên & dưới
    x = x0
    while x < x1:
        nx = min(x1, x + dash_pt)
        d.line(((pt(x), pt(y0)), (pt(nx), pt(y0))), fill=color, width=w)
        d.line(((pt(x), pt(y1)), (pt(nx), pt(y1))), fill=color, width=w)
        x += step
    # Trái & phải
    y = y0
    while y < y1:
        ny = min(y1, y + dash_pt)
        d.line(((pt(x0), pt(y)), (pt(x0), pt(ny))), fill=color, width=w)
        d.line(((pt(x1), pt(y)), (pt(x1), pt(ny))), fill=color, width=w)
        y += step


def draw_corner_brackets(d: ImageDraw.ImageDraw, box_pt: tuple[float, float, float, float],
                         arm_pt: float, color, width_pt: float = 1.5) -> None:
    x0, y0, x1, y1 = box_pt
    w = max(1, pt(width_pt))
    for cx, dx in ((x0, arm_pt), (x1, -arm_pt)):
        for cy, dy in ((y0, arm_pt), (y1, -arm_pt)):
            d.line(((pt(cx), pt(cy)), (pt(cx + dx), pt(cy))), fill=color, width=w)
            d.line(((pt(cx), pt(cy)), (pt(cx), pt(cy + dy))), fill=color, width=w)


def draw_nameplate(d: ImageDraw.ImageDraw, cx_pt: float, cy_pt: float, w_pt: float,
                   fill, border, accent=None, h_pt: float = 20.0) -> None:
    """Vẽ dải biển tên kiểu thiết bị terminal ngay sau nhãn tên file màu đen của Finder."""
    x0, x1 = cx_pt - w_pt / 2, cx_pt + w_pt / 2
    y0, y1 = cy_pt - h_pt / 2, cy_pt + h_pt / 2
    d.rounded_rectangle((pt(x0), pt(y0), pt(x1), pt(y1)), radius=pt(2.5),
                        fill=fill, outline=border, width=pt(1.0))
    if accent is not None:
        d.rectangle((pt(x0 + 1.0), pt(y0 + 1.0), pt(x0 + 4.0), pt(y1 - 1.0)), fill=accent)


def main() -> None:
    thap_nhat = ICON_DUOI_Y + NHAN_FINDER_DY
    if thap_nhat > NOI_DUNG_H - LE_DAY_AN_TOAN:
        raise SystemExit(
            f"Nhãn tên file hàng dưới ({thap_nhat}pt) vượt lề an toàn {NOI_DUNG_H - LE_DAY_AN_TOAN}pt."
        )

    im = Image.new("RGBA", (W, H), CANVAS)

    # 1. Lưới chấm 20 pt toàn nền (chất darkroom đặc trưng của SKY Engine)
    draw_dot_grid(im, (0, 42, NOI_DUNG_W, 494), 20.0, DOT_GRID)

    d = ImageDraw.Draw(im)

    # 2. TOP TERMINAL CHROME BAR (0..42 pt) — khớp `.studio-topbar`
    d.rectangle((0, 0, W, pt(42)), fill=SURFACE)
    d.rectangle((0, 0, W, pt(2)), fill=BRAND)                     # thanh nhấn 2 pt màu SKY ở mép trên
    d.line(((0, pt(42)), (W, pt(42))), fill=RULE_STRONG, width=pt(1))

    draw_sky_mark(im, 20.0, 12.5, 17.5)
    d = ImageDraw.Draw(im)
    x_cur = draw_text_left(d, 54.0, 21.5, "SKY Engine", font_mono(12.5, "Semibold"), INK)
    x_cur += 14.0
    d.line(((pt(x_cur), pt(14)), (pt(x_cur), pt(29))), fill=HAIRLINE, width=pt(1))
    x_cur += 14.0
    for idx, ws in enumerate(("Fast Cut", "Retouch", "Download")):
        if idx > 0:
            x_cur += 9.0
            d.ellipse((pt(x_cur), pt(20.5), pt(x_cur + 2.2), pt(22.7)), fill=INK_DIM)
            x_cur += 11.2
        x_cur = draw_text_left(d, x_cur, 21.5, ws, font_mono(10.0, "Regular"), INK_MUTE)

    x_left_arm, _ = draw_pill(d, NOI_DUNG_W - 20.0, 21.5, "APPLE SILICON", font_mono(8.5, "Medium"),
                              INK_MUTE, (28, 28, 28, 255), HAIRLINE, pad_x=6.5, h_pt=18.0, align="right")
    draw_pill(d, x_left_arm - 8.0, 21.5, f"v{VER}", font_mono(9.5, "Semibold"),
              BRAND_INK, BRAND_TINT, BRAND_LINE, pad_x=7.5, h_pt=18.0, align="right")

    # 3. DÒNG LỆNH TERMINAL + MÔ TẢ NGẮN (42..100 pt)
    x_cmd = draw_text_left(d, 22.0, 62.0, ">_", font_mono(12.5, "Bold"), BRAND)
    x_cmd = draw_text_left(d, x_cmd + 8.0, 62.0, "~/sky/install", font_mono(12.5, "Semibold"), INK)
    draw_text_left(d, x_cmd + 10.0, 62.0, "--target /Applications --offline", font_mono(10.5, "Regular"), INK_DIM)
    draw_text_left(d, 22.0, 83.0,
                   "Kéo SKY Engine.app thả vào Applications để cài đặt. Mọi xử lý chạy cục bộ trên máy.",
                   font_sans(11.0, "Regular"), INK_MUTE)

    # 4. CARD [01] — KHU CÀI ĐẶT CHÍNH (x: 20..680, y: 104..322)
    c1 = (20.0, 104.0, 680.0, 322.0)
    d.rounded_rectangle((pt(c1[0]), pt(c1[1]), pt(c1[2]), pt(c1[3])), radius=pt(2),
                        fill=SURFACE, outline=HAIRLINE, width=pt(1))
    d.rectangle((pt(c1[0]), pt(c1[1]), pt(c1[2]), pt(c1[1] + 2)), fill=BRAND)
    d.rectangle((pt(c1[0] + 1), pt(c1[1] + 2), pt(c1[2] - 1), pt(130)), fill=SURFACE_BAR)
    d.line(((pt(c1[0]), pt(130)), (pt(c1[2]), pt(130))), fill=RULE_SOFT, width=pt(1))

    x_h1 = draw_text_left(d, 32.0, 117.0, "[01]", font_mono(9.5, "Bold"), BRAND)
    draw_text_left(d, x_h1 + 8.0, 117.0, "CÀI ĐẶT ỨNG DỤNG", font_mono(9.5, "Semibold"), INK_SOFT)
    draw_text_right(d, 668.0, 117.0, "DRAG TO INSTALL", font_mono(8.5, "Medium"), INK_DIM)

    # Lưới chấm siêu mảnh trong vùng bay kéo thả
    draw_dot_grid(im, (22.0, 132.0, 678.0, 320.0), 16.0, DOT_INNER)
    d = ImageDraw.Draw(im)

    # Ô bay trái: SKY Engine.app — tâm icon (185, 224), nhãn Finder đo thực ở cy = 280.5 pt
    bay_l = (113.0, 150.0, 257.0, 304.0)
    d.rounded_rectangle((pt(bay_l[0]), pt(bay_l[1]), pt(bay_l[2]), pt(bay_l[3])), radius=pt(2),
                        fill=SUNKEN, outline=RULE_SOFT, width=pt(1))
    draw_text_left(d, bay_l[0] + 8.0, bay_l[1] + 11.0, "APP", font_mono(8.0, "Semibold"), INK_DIM)
    draw_text_right(d, bay_l[2] - 8.0, bay_l[1] + 11.0, f"v{VER}", font_mono(8.0, "Regular"), INK_DIM)
    draw_nameplate(d, COT_TRAI_X, 280.5, 114.0, PLATE_NEUTRAL, PLATE_NEUTRAL_EDGE, accent=BRAND)

    # Ô đích phải: Applications — tâm icon (515, 224), nhãn Finder đo thực ở cy = 280.5 pt
    bay_r = (443.0, 150.0, 587.0, 304.0)
    d.rectangle((pt(bay_r[0]), pt(bay_r[1]), pt(bay_r[2]), pt(bay_r[3])), fill=TARGET_BG)
    draw_dashed_rect(d, bay_r, BRAND_LINE, dash_pt=5.0, gap_pt=4.0, width_pt=1.0)
    draw_corner_brackets(d, bay_r, 8.0, BRAND, width_pt=1.6)
    draw_text_left(d, bay_r[0] + 8.0, bay_r[1] + 11.0, "TARGET", font_mono(8.0, "Semibold"), BRAND)
    draw_text_right(d, bay_r[2] - 8.0, bay_r[1] + 11.0, "/Applications", font_mono(7.5, "Regular"), INK_DIM)
    draw_nameplate(d, COT_PHAI_X, 280.5, 104.0, PLATE_TARGET, PLATE_TARGET_EDGE)

    # Mũi tên pipeline trung tâm (x: 274..426, y = 224)
    draw_pill(d, 350.0, 193.0, "mv  →  /Applications", font_mono(8.5, "Medium"),
              BRAND_INK, BRAND_TINT, BRAND_LINE, pad_x=8.5, h_pt=18.0, align="center")
    # Ba nhịp vuông kiểu terminal + thân mũi tên + đầu nhọn kỹ thuật
    ay = 224.0
    for i, alpha_k in enumerate((0.35, 0.60, 0.85)):
        bx = 286.0 + i * 11.0
        col = (int(99 * alpha_k + 21 * (1 - alpha_k)),
               int(199 * alpha_k + 21 * (1 - alpha_k)),
               int(250 * alpha_k + 21 * (1 - alpha_k)), 255)
        d.rectangle((pt(bx - 2.2), pt(ay - 2.2), pt(bx + 2.2), pt(ay + 2.2)), fill=col)
    d.line(((pt(320.0), pt(ay)), (pt(412.0), pt(ay))), fill=BRAND, width=pt(2.2))
    d.line(((pt(403.0), pt(ay - 8.5)), (pt(413.0), pt(ay)), (pt(403.0), pt(ay + 8.5))),
           fill=BRAND, width=pt(2.2), joint="curve")
    draw_text_center(d, 350.0, 253.0, "KÉO THẢ SANG PHẢI", font_mono(8.0, "Medium"), INK_DIM)

    # 5. CARD [02] — THIẾT LẬP LẦN ĐẦU & HƯỚNG DẪN (x: 20..680, y: 334..484)
    c2 = (20.0, 334.0, 680.0, 484.0)
    d.rounded_rectangle((pt(c2[0]), pt(c2[1]), pt(c2[2]), pt(c2[3])), radius=pt(2),
                        fill=SURFACE, outline=HAIRLINE, width=pt(1))
    d.rectangle((pt(c2[0] + 1), pt(c2[1] + 1), pt(c2[2] - 1), pt(358)), fill=SURFACE_BAR)
    d.line(((pt(c2[0]), pt(358)), (pt(c2[2]), pt(358))), fill=RULE_SOFT, width=pt(1))
    d.line(((pt(350), pt(358)), (pt(350), pt(c2[3]))), fill=RULE_SOFT, width=pt(1))

    x_h2 = draw_text_left(d, 32.0, 346.0, "[02]", font_mono(9.5, "Bold"), OK)
    draw_text_left(d, x_h2 + 8.0, 346.0, "THIẾT LẬP LẦN ĐẦU & HƯỚNG DẪN", font_mono(9.5, "Semibold"), INK_SOFT)
    draw_text_right(d, 668.0, 346.0, "PYTHON 3.12 · QUICKSTART", font_mono(8.5, "Medium"), INK_DIM)

    # Ô phụ trái: CAI PYTHON 3.12.pkg — tâm icon (102, 408), nhãn Finder cy = 465.0 pt, chữ ở x = 180
    draw_nameplate(d, PHU_TRAI_X, 465.0, 134.0, PLATE_OK, PLATE_OK_EDGE, accent=OK)
    draw_pill(d, 180.0, 384.0, "RETOUCH · 1 LẦN", font_mono(8.0, "Semibold"),
              OK_INK, OK_TINT, OK_LINE, pad_x=6.5, h_pt=16.0, align="left")
    draw_text_left(d, 180.0, 409.0, "Cài Python 3.12", font_sans(12.5, "Semibold"), INK)
    draw_text_left(d, 180.0, 429.0, "Chạy một lần cho Retouch AI.", font_sans(9.5, "Regular"), INK_MUTE)
    draw_text_left(d, 180.0, 444.0, "Fast Cut & Download mở ngay.", font_sans(9.5, "Regular"), INK_DIM)

    # Ô phụ phải: HUONG DAN.rtfd — tâm icon (432, 408), nhãn Finder cy = 465.0 pt, chữ ở x = 508
    draw_nameplate(d, PHU_PHAI_X, 465.0, 114.0, PLATE_NEUTRAL, PLATE_NEUTRAL_EDGE, accent=BRAND)
    draw_pill(d, 508.0, 384.0, "MACOS 13.3+ · DOCS", font_mono(8.0, "Semibold"),
              BRAND_INK, BRAND_TINT, BRAND_LINE, pad_x=6.5, h_pt=16.0, align="left")
    draw_text_left(d, 508.0, 409.0, "Hướng dẫn nhanh", font_sans(12.5, "Semibold"), INK)
    draw_text_left(d, 508.0, 429.0, "Cách mở lần đầu (Open Anyway)", font_sans(9.5, "Regular"), INK_MUTE)
    draw_text_left(d, 508.0, 444.0, "& phím tắt 3 khu làm việc.", font_sans(9.5, "Regular"), INK_DIM)

    # 6. THANH TRẠNG THÁI TERMINAL DƯỚI ĐÁY (494..520 pt) — khớp `.studio-status`
    # Máy bật Path Bar (~24 pt đáy) chỉ che dải này, KHÔNG bao giờ che 4 icon hay nhãn tên file.
    d.rectangle((0, pt(494), W, H), fill=STATUS_BG)
    d.line(((0, pt(494)), (W, pt(494))), fill=HAIRLINE, width=pt(1))
    d.rectangle((0, pt(495), pt(46), H), fill=BRAND)
    draw_text_center(d, 23.0, 507.5, "SKY", font_mono(9.5, "Bold"), ON_BRAND)

    x_st = draw_text_left(d, 58.0, 507.5, ">_", font_mono(9.5, "Bold"), INK_MUTE)
    draw_text_left(d, x_st + 6.0, 507.5, f"~/sky/installer  ·  v{_VER_DAY}  ·  local-first", font_mono(9.5, "Regular"), INK_MUTE)
    draw_text_right(d, NOI_DUNG_W - 14.0, 507.5, "SKY Engine Studio", font_mono(9.0, "Regular"), INK_DIM)

    # Hạ mẫu LANCZOS từ 4× (2800×2080) về 2× (1400×1040 @144 dpi) để mọi nét & chữ sắc tuyệt đối.
    out = im.convert("RGB").resize((NOI_DUNG_W * 2, NOI_DUNG_H * 2), Image.Resampling.LANCZOS)
    out.save(RA, dpi=(144, 144))
    print(f"OK {RA} {out.size} @144dpi · vùng nội dung {NOI_DUNG_W}x{NOI_DUNG_H}pt "
          f"→ bounds cửa sổ phải cao {NOI_DUNG_H + TITLE_H}pt")


if __name__ == "__main__":
    main()
