"""
Bộ kiểm ĐƯỜNG XUẤT COLLAGE — `retouch/collage.py` + nhánh rẽ trong `pipeline.render_file`.

=================================================================================================
CÁI ĐƯỢC CANH: MỘT PHẦN TỬ JOB KHÔNG CÓ `path` VẪN PHẢI RA ĐÚNG MỘT FILE ĐÚNG KHỔ
=================================================================================================
Collage là phần tử `photos[i]` ĐẦU TIÊN không mang `path` gốc — mọi giả định ngầm «photo nào
cũng là một file ảnh» trong đường xuất sẽ nổ ở đây chứ không nổ ở đâu khác. Bộ kiểm này giữ hai
lời hứa của hợp đồng payload (chốt 03/08):

    (a) lưới ô chữ nhật, nền MÀU: file ra ĐÚNG khổ w×h người dùng gõ (không bị maxLongEdge
        hay khổ ảnh nguồn chen vào), nền lộ ra ở khe gutter;
    (b) ô TRÒN + TAM GIÁC, nền TRONG SUỐT: ép PNG (transparent + jpg là mâu thuẫn phải giải
        về phía ý định rõ hơn — cùng luật với ảnh đơn), file 4 KÊNH, alpha đục trong lòng ô
        và alpha 0 ở góc canvas — bằng chứng mặt nạ hình có thật chứ không phải dán chữ nhật.

Mức KIỂM NHẸ theo đúng sổ tay: chức năng chạy, khổ đúng, kênh đúng, không ném — không đo lệch
pixel từng ô so với ảnh đơn (pixel ô đi qua chính `_render_full`, bất biến đó đã có
test_design_export và họ hàng của nó canh ở đường ảnh đơn).

Chạy:  engine/.venv/bin/python engine/tests/test_collage_export.py
"""
from __future__ import annotations

import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import pipeline                        # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"


def _srcs(n: int) -> list[Path]:
    """`n` ảnh demo đầu tiên theo tên — ảnh THẬT vì `_render_full` chạy face mesh thật."""
    got = sorted([p for p in DEMO.iterdir()
                  if p.suffix.lower() in (".jpg", ".jpeg", ".png")])[:n]
    if len(got) < n:
        raise FileNotFoundError(f"Cần {n} ảnh demo trong {DEMO}, thấy {len(got)}")
    return got


def _run(tag: str, collage: dict[str, Any], settings: dict[str, Any],
         out_name: str) -> dict[str, Any]:
    t0 = time.time()
    r = pipeline.render_file({"collage": collage, "outName": out_name}, settings)
    print(f"  [{tag}] {time.time() - t0:6.2f}s  →  {Path(r['output']).name}  "
          f"{r['width']}×{r['height']}  cells={r.get('cells')}  {r['bytes']:,} byte")
    return r


def main() -> int:
    tmp = Path(tempfile.mkdtemp(prefix="collage-export-"))
    a, b = _srcs(2)
    loi: list[str] = []

    def check(ok: bool, msg: str) -> None:
        print(("  ĐẠT  " if ok else "  HỎNG ") + msg)
        if not ok:
            loi.append(msg)

    # ── (a) LƯỚI 2 Ô DỌC — nền màu, gutter 2, radius 8, JPEG ────────────────────────────────
    print("(a) lưới 2 ô dọc, nền màu #f4e9db, gutter 2, radius 8, quality canvas, jpg")
    ra = _run("a", {
        "w": 1200, "h": 1600,
        "background": {"type": "color", "color": "#f4e9db"},
        "gutter": 2, "radius": 8, "border": None, "quality": "canvas",
        "cells": [
            {"path": str(a), "params": {}, "rect": {"x": 0.0, "y": 0.0, "w": 1.0, "h": 0.5},
             "shape": "rect", "fit": "cover", "offset": {"x": 0.0, "y": 0.0}, "zoom": 1.0},
            {"path": str(b), "params": {}, "rect": {"x": 0.0, "y": 0.5, "w": 1.0, "h": 0.5},
             "shape": "rect", "fit": "cover", "offset": {"x": 0.0, "y": 0.0}, "zoom": 1.0},
        ],
    }, {"outputDir": str(tmp / "a"), "format": "jpg", "quality": 95}, "collage-kiem-a")
    fa = Path(ra["output"])
    img_a = cv2.imread(str(fa), cv2.IMREAD_UNCHANGED)
    check(fa.name == "collage-kiem-a.jpg", f"tên file theo outName: {fa.name}")
    check((ra["width"], ra["height"]) == (1200, 1600), "kết quả báo đúng khổ 1200×1600")
    check(img_a is not None and img_a.shape[:2] == (1600, 1200),
          f"file trên đĩa đúng khổ: {None if img_a is None else img_a.shape}")
    check(img_a is not None and (img_a.ndim == 2 or img_a.shape[2] == 3),
          "JPEG 3 kênh, không alpha")
    check(ra.get("cells") == 2, f"đếm 2 ô có ảnh: {ra.get('cells')}")
    # Góc (0,0) nằm trong lề gutter g/2 = 12 px ⇒ phải là MÀU NỀN (BGR của #f4e9db, dung sai
    # JPEG). Sai ở đây nghĩa là cellRect không trừ lề ngoài — bố cục lệch cả preview lẫn in.
    if img_a is not None:
        goc = img_a[2, 2][:3].astype(int)
        check(int(np.abs(goc - np.array([219, 233, 244])).max()) <= 8,
              f"góc canvas là màu nền (BGR {goc.tolist()} ~ [219,233,244])")

    # ── (b) Ô TRÒN + TAM GIÁC — nền trong suốt, viền trắng, xin jpg → PHẢI ép PNG ───────────
    print("(b) 1 ô tròn + 1 tri-br, nền transparent, viền 0.8, xin jpg → ép PNG 4 kênh")
    rb = _run("b", {
        "w": 1000, "h": 1000,
        "background": {"type": "transparent"},
        "gutter": 2, "radius": 0, "border": {"width": 0.8, "color": "#ffffff"},
        "quality": "canvas",
        "cells": [
            {"path": str(a), "params": {}, "rect": {"x": 0.05, "y": 0.05, "w": 0.9, "h": 0.45},
             "shape": "circle", "fit": "cover", "offset": {"x": 0.0, "y": 0.0}, "zoom": 1.0},
            {"path": str(b), "params": {}, "rect": {"x": 0.05, "y": 0.5, "w": 0.9, "h": 0.45},
             "shape": "tri-br", "fit": "cover", "offset": {"x": 0.0, "y": 0.0}, "zoom": 1.0},
        ],
    }, {"outputDir": str(tmp / "b"), "format": "jpg", "quality": 95}, "collage-kiem-b")
    fb = Path(rb["output"])
    img_b = cv2.imread(str(fb), cv2.IMREAD_UNCHANGED)
    check(fb.suffix == ".png" and rb.get("forced_png") is True,
          f"transparent + jpg ⇒ ép PNG có báo cờ: {fb.name}, forced_png={rb.get('forced_png')}")
    check(img_b is not None and img_b.shape[:2] == (1000, 1000),
          f"đúng khổ 1000×1000: {None if img_b is None else img_b.shape[:2]}")
    check(img_b is not None and img_b.ndim == 3 and img_b.shape[2] == 4,
          f"PNG 4 kênh: {None if img_b is None else img_b.shape}")
    if img_b is not None and img_b.shape[2] == 4:
        alpha = img_b[..., 3]
        # Góc canvas nằm NGOÀI mọi ô ⇒ alpha 0; tâm ô tròn (500, ~275) nằm TRONG ⇒ alpha đặc.
        # Còn góc trên-trái của Ô TRÒN (trong hộp bao nhưng ngoài ellipse) phải trong suốt —
        # đó là bằng chứng mặt nạ HÌNH có chạy, không phải dán cả hộp chữ nhật.
        check(int(alpha[2, 2]) == 0, f"góc canvas alpha 0: {int(alpha[2, 2])}")
        check(int(alpha[275, 500]) >= 250, f"tâm ô tròn alpha đặc: {int(alpha[275, 500])}")
        check(int(alpha[80, 80]) <= 30,
              f"góc hộp ô tròn (ngoài ellipse) gần trong suốt: {int(alpha[80, 80])}")
        # Hộp ô dưới là 60..940 × 510..940 (đã trừ gutter) — 940 là biên NGOÀI (exclusive),
        # nên dò ở (930, 930): chắc chắn trong lòng tam giác br, cách biên đủ xa khỏi dải AA.
        check(int(alpha[930, 930]) >= 200,
              f"vùng đỉnh vuông tri-br có mặt (alpha {int(alpha[930, 930])})")

    # ── (c) THE BORDER INSETS THE IMAGE — the file must match the PREVIEW FORMULA ─────────────
    # Two border implementations once meant different things: CollageCanvas insets the image into
    # the content box (rect − 2·borderPx), while the old engine covered the whole tile and drew the
    # stroke over the image — the file's image was 6.6 % larger than on screen at a 2 % border
    # (0.725 % of the long side, 1.5× the 0.5 % threshold). This check pins the FIXED contract: a
    # 200 px reference square in an 800×600 source covered into a 970×720 tile with a 30 px border
    # must come out at exactly the size the preview's tileImageRect gives —
    # 200 × max(910/800, 660/600) = 227.5 px — not the old 242.5 px. The source is SYNTHETIC (no
    # face), so this case runs in ~1 second.
    print("(c) viền 2% lùi ảnh vào trong: cỡ ảnh trong file = công thức preview")
    nguon_c = tmp / "nguon-vien.png"
    anh_c = np.full((600, 800, 3), 255, np.uint8)
    anh_c[200:400, 300:500] = (0, 0, 255)          # vuông đỏ 200×200 giữa tâm
    cv2.imwrite(str(nguon_c), anh_c)
    rc = _run("c", {
        "w": 2000, "h": 1500,
        "background": {"type": "color", "color": "#101010"},
        "gutter": 2, "radius": 0, "border": {"width": 2.0, "color": "#ffffff"},
        "quality": "canvas",
        "cells": [
            {"path": str(nguon_c), "params": {}, "rect": {"x": 0.0, "y": 0.0, "w": 0.5, "h": 0.5},
             "shape": "rect", "fit": "cover", "offset": {"x": 0.0, "y": 0.0}, "zoom": 1.0},
        ],
    }, {"outputDir": str(tmp / "c"), "format": "png"}, "collage-kiem-c")
    img_c = cv2.imread(str(rc["output"]), cv2.IMREAD_COLOR)
    check(img_c is not None and img_c.shape[:2] == (1500, 2000), "khổ file (c) đúng 2000×1500")
    if img_c is not None:
        kc = np.abs(img_c.astype(np.int32) - np.array((0, 0, 255), np.int32)).sum(axis=2)
        ys, xs = np.nonzero(kc < 40)
        check(len(xs) > 0, "vuông đỏ có mặt trong file")
        if len(xs) > 0:
            do_w = int(xs.max()) - int(xs.min()) + 1
            do_h = int(ys.max()) - int(ys.min()) + 1
            # hộp ô (cellRect): (15,15,970,720); b = 30; nội dung 910×660; cover 800×600 → ×1,1375
            muon = 200.0 * max(910.0 / 800.0, 660.0 / 600.0)
            check(abs(do_w - muon) <= 3 and abs(do_h - muon) <= 3,
                  f"cỡ vuông đỏ {do_w}×{do_h} = preview nói {muon:.1f} (±3px AA) — "
                  f"bản cũ ra 242,5")
            # viền phủ kín dải lùi: điểm giữa mép trái của ô, cách mép 15px (giữa dải viền
            # 30px) phải TRẮNG — nếu hở nền canvas #101010 là nét và khoảng lùi lệch nhau.
            diem = img_c[15 + 360, 15 + 15].astype(int)
            check(int(np.abs(diem - 255).max()) <= 8,
                  f"dải viền đặc màu trắng tại tâm mép (BGR {diem.tolist()})")

    print()
    if loi:
        print(f"HỎNG {len(loi)} mục:")
        for m in loi:
            print("  -", m)
        return 1
    print(f"ĐẠT tất cả. File nằm ở {tmp}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
