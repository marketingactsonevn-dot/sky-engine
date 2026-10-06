#!/usr/bin/env python3
"""
Sinh toàn bộ icon của app từ hình học chính thức của mark ActsOne.

CHẠY LẠI ĐƯỢC. Không sửa tay file PNG nào trong `assets/icons/` — sửa ở đây rồi chạy lại:

    engine/.venv/bin/python assets/build_icons.py

WHY DRAW INSTEAD OF RESIZING THE STUDIO RASTERS.
The studio's PWA icons are fully opaque, white to the corners: right for the web, wrong for macOS,
where `.icns` needs transparent corners or the Dock shows a white square around the rounded plate.
qlmanage also flattens to white, so the icons are drawn directly with PIL.

Geometry comes from `assets/nguon-goc-studio/favicon.svg`; see the asymmetry note in `assets/logo.svg`.
"""

from __future__ import annotations

import math
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
ICONS = ROOT / "icons"

PALE, BRIGHT, YELLOW = "#B5D9F2", "#63C7FA", "#F9EC00"

# Hệ toạ độ gốc của mark: 1000 × 662
MW, MH = 1000, 662
PETAL, PR = 310, 155

# (dx, dy, góc VUÔNG, màu) — ba petal hướng vào tâm, riêng dưới-trái hướng ra ngoài.
PETALS = [
    (8, 2, "br", PALE),
    (345, 2, "bl", BRIGHT),
    (8, 352, "tl", PALE),
    (345, 352, "tl", BRIGHT),
]

TEAR_CX, TEAR_CY, TEAR_R, TEAR_APEX = 845, 155, 155, 390
DOT_CX, DOT_CY, DOT_R = 845, 530, 118

SS = 4  # hệ số siêu lấy mẫu; downsample LANCZOS về kích thước đích


def _bezier(p0, p1, p2, p3, n=64):
    out = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        out.append((
            u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0],
            u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1],
        ))
    return out


def draw_mark(width: int) -> Image.Image:
    """Mark ActsOne, nền trong suốt. `width` là bề ngang; cao theo tỉ lệ 1000:662."""
    s = width * SS / MW
    W, H = round(MW * s), round(MH * s)
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    for dx, dy, corner, colour in PETALS:
        x0, y0 = dx * s, dy * s
        r = PR * s
        cx, cy = x0 + r, y0 + r
        # đĩa tròn
        d.ellipse([x0, y0, x0 + PETAL * s, y0 + PETAL * s], fill=colour)
        # góc vuông = một phần tư hình vuông, chèn thêm vào đĩa
        qx = (cx, x0 + PETAL * s) if corner in ("br", "tr") else (x0, cx)
        qy = (cy, y0 + PETAL * s) if corner in ("br", "bl") else (y0, cy)
        d.rectangle([qx[0], qy[0], qx[1], qy[1]], fill=colour)

    # giọt nước: nửa đĩa trên + hai đường Bézier chụm xuống đỉnh
    apex = (TEAR_CX * s, TEAR_APEX * s)
    left = ((TEAR_CX - TEAR_R) * s, TEAR_CY * s)
    right = ((TEAR_CX + TEAR_R) * s, TEAR_CY * s)
    poly = _bezier(apex, (782 * s, 336 * s), (690 * s, 282 * s), left)
    for i in range(129):  # cung trên, θ đi từ 180° tới 360° (qua đỉnh 270°)
        th = math.radians(180 + 180 * i / 128)
        poly.append((TEAR_CX * s + TEAR_R * s * math.cos(th),
                     TEAR_CY * s + TEAR_R * s * math.sin(th)))
    poly += _bezier(right, (1000 * s, 282 * s), (908 * s, 336 * s), apex)
    d.polygon(poly, fill=PALE)

    d.ellipse([(DOT_CX - DOT_R) * s, (DOT_CY - DOT_R) * s,
               (DOT_CX + DOT_R) * s, (DOT_CY + DOT_R) * s], fill=YELLOW)

    return img.resize((width, round(MH * width / MW)), Image.LANCZOS)


def draw_app_icon(size: int, plate: bool = True) -> Image.Image:
    """
    Icon app: plate bo tròn có gradient, mark đặt giữa, NGOÀI plate trong suốt.

    Tỉ lệ lấy từ favicon.svg trên canvas 1024: plate 824px tại (100,100), bo góc 186,
    mark rộng 560px. Ở đây quy về tỉ lệ nên đúng ở mọi kích thước.
    """
    S = size * SS
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    if plate:
        inset, radius = S * 100 / 1024, S * 186 / 1024
        box = [inset, inset, S - inset, S - inset]

        # gradient dọc #FFFFFF → #EAF4FD, cắt theo mask plate bo tròn
        grad = Image.new("RGBA", (S, S))
        gd = ImageDraw.Draw(grad)
        for y in range(S):
            t = y / max(1, S - 1)
            gd.line([(0, y), (S, y)], fill=(
                round(255 + (234 - 255) * t),
                round(255 + (244 - 255) * t),
                round(255 + (253 - 255) * t),
                255,
            ))
        mask = Image.new("L", (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle(box, radius=radius, fill=255)
        img.paste(grad, (0, 0), mask)

    mark_w = round(S * (560 / 1024)) if plate else round(S * 0.92)
    mark = draw_mark(mark_w)
    img.alpha_composite(mark, ((S - mark.width) // 2, (S - mark.height) // 2))

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)

    # --- icon app ---------------------------------------------------------------------
    master = draw_app_icon(1024)
    master.save(ICONS / "icon.png")

    tauri = {
        "32x32.png": 32, "128x128.png": 128, "128x128@2x.png": 256,
        "Square30x30Logo.png": 30, "Square44x44Logo.png": 44,
        "Square71x71Logo.png": 71, "Square89x89Logo.png": 89,
        "Square107x107Logo.png": 107, "Square142x142Logo.png": 142,
        "Square150x150Logo.png": 150, "Square284x284Logo.png": 284,
        "Square310x310Logo.png": 310, "StoreLogo.png": 50,
    }
    for name, px in tauri.items():
        master.resize((px, px), Image.LANCZOS).save(ICONS / name)

    # --- .ico cho Windows --------------------------------------------------------------
    master.save(ICONS / "icon.ico",
                sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

    # --- .icns cho macOS ---------------------------------------------------------------
    # iconutil cần đúng tên file này; thiếu một cái là nó bỏ cả bộ.
    iconset = ICONS / "icon.iconset"
    if iconset.exists():
        shutil.rmtree(iconset)
    iconset.mkdir()
    for px, names in {
        16: ["icon_16x16.png"], 32: ["icon_16x16@2x.png", "icon_32x32.png"],
        64: ["icon_32x32@2x.png"], 128: ["icon_128x128.png"],
        256: ["icon_128x128@2x.png", "icon_256x256.png"],
        512: ["icon_256x256@2x.png", "icon_512x512.png"],
        1024: ["icon_512x512@2x.png"],
    }.items():
        im = master.resize((px, px), Image.LANCZOS)
        for n in names:
            im.save(iconset / n)
    try:
        subprocess.run(["iconutil", "-c", "icns", str(iconset),
                        "-o", str(ICONS / "icon.icns")], check=True, capture_output=True)
        shutil.rmtree(iconset)
        print("  icon.icns      OK")
    except (subprocess.CalledProcessError, FileNotFoundError) as e:
        print(f"  icon.icns      BỎ QUA ({e}) — .iconset còn đó, chạy iconutil thủ công")

    print(f"\nĐã sinh vào {ICONS}")
    for f in sorted(ICONS.iterdir()):
        print(f"  {f.name:24s} {f.stat().st_size:>8,d} B")

    # --- ĐỒNG BỘ SANG BỘ CÀI ----------------------------------------------------------
    # VÌ SAO BƯỚC NÀY TỒN TẠI (thêm 08/09/2026). `tauri.conf.json` đọc icon từ
    # `app/src-tauri/icons/`, KHÔNG đọc `assets/icons/`. Trước hôm nay script chỉ sinh vào
    # `assets/icons/` rồi ai đó chép tay sang — mười sáu file, chép tay, không cổng nào canh.
    # Đo 08/09: hai thư mục đang TRÙNG BYTE cả 16 file, tức chưa lệch. Nhưng «chưa lệch» là
    # trạng thái, không phải bảo đảm: một lần sửa logo mà quên chép là bản cài mang icon CŨ
    # trong khi mọi thứ khác đã mới — và không có triệu chứng nào ngoài con mắt người dùng.
    # Nay một lệnh làm cả hai. Chép TỪNG FILE thay vì xoá cả thư mục: `src-tauri/icons/` là
    # thư mục Tauri quản, xoá nó là mất cả thứ script này không sinh ra.
    dich = ROOT.parent / "app" / "src-tauri" / "icons"
    if dich.is_dir():
        chep = 0
        for f in sorted(ICONS.iterdir()):
            if f.is_file():
                shutil.copy2(f, dich / f.name)
                chep += 1
        print(f"\nĐã đồng bộ {chep} file sang {dich}")
    else:
        print(f"\n⚠ KHÔNG thấy {dich} — bản cài sẽ mang icon CŨ. Chép tay rồi kiểm lại.")


if __name__ == "__main__":
    main()
