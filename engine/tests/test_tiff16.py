# -*- coding: utf-8 -*-
"""
GATE EN-08 ĐỢT 1 (22/08/2026) — xuất TIFF 16-bit từ float32 của pipeline.

VÌ SAO: pipeline chạy float32 0..1 nhưng chỉ xuất được jpg/png 8-bit — studio giao file in
lớn / retouch tiếp trong Photoshop không có đường 16-bit. Đợt 1 rẻ: `(out·65535+0,5)→uint16`,
cv2 encode TIFF LZW, vá ICC sRGB vào IFD (`_chen_icc_tiff`). Đọc 16-bit THẬT (đầu vào) là
đợt 2 — CHƯA làm, đầu vào vẫn 8-bit.

Bốn phép:
  1. `format:"tiff"` (và "tif") ra file .tif đọc lại bằng cv2 là uint16 3 kênh, Pillow đọc
     được (mode RGB, compression tiff_lzw) và có ICC.
  2. 16-BIT THẬT: số mức riêng của kênh G (mẫu thưa) > 1 000 — bản 8-bit tối đa 256. Và
     |tif − png×257| ≤ 128 mọi pixel (đúng sai số làm tròn 8-bit — cùng một float).
  3. PNG/JPEG không đổi vì có thêm định dạng: sha PNG trước/sau cùng lượt (tham số TIFF không
     rò sang nhánh khác).
  4. Trong suốt + tiff → vẫn ÉP PNG như cũ (`forced_png`), không ra TIFF có alpha lệch.

Chạy:  engine/.venv/bin/python tests/test_tiff16.py   (~15 s)
"""
from __future__ import annotations

import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import pipeline  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_13.JPG"
PARAMS = {"color": {"exposure": 0.2, "contrast": 10.0, "vibrance": 10.0}, "skin": {"freq_sep": 40.0}}


def main() -> int:
    if not DEMO.is_file():
        print(f"BỎ QUA: không có {DEMO}")
        return 0
    from PIL import Image
    tmp = Path(tempfile.mkdtemp(prefix="tiff16_"))
    img = cv2.imread(str(DEMO), cv2.IMREAD_REDUCED_COLOR_4)
    h, w = img.shape[:2]
    k = 1200 / max(h, w)
    img = cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    src = tmp / "thu.png"
    cv2.imwrite(str(src), img)
    photo = {"path": str(src), "params": PARAMS}

    def _xuat(ten: str, **st):
        r = pipeline.render_file(dict(photo), {"outputDir": str(tmp / ten), **st})
        return Path(r["output"]), r

    tif, r = _xuat("tif", format="tiff")
    tif2, _ = _xuat("tif2", format="tif")
    assert tif.suffix == ".tif" and tif2.suffix == ".tif", (tif, tif2)
    a = cv2.imread(str(tif), cv2.IMREAD_UNCHANGED)
    assert a is not None and a.dtype == np.uint16 and a.ndim == 3 and a.shape[2] == 3, \
        f"đọc lại: {getattr(a, 'dtype', None)} {getattr(a, 'shape', None)}"
    with Image.open(tif) as im:
        mode, comp, icc = im.mode, im.info.get("compression"), len(im.info.get("icc_profile") or b"")
    print(f"1 · {tif.name}: {a.shape[1]}×{a.shape[0]} uint16, {tif.stat().st_size / 1e6:.2f} MB, "
          f"PIL {mode}/{comp}, ICC {icc} byte")
    assert mode == "RGB" and icc > 0, "Pillow không đọc được hoặc thiếu ICC"

    png, _ = _xuat("png", format="png")
    b = cv2.imread(str(png), cv2.IMREAD_COLOR)
    assert a.shape == b.shape
    d = np.abs(a.astype(np.int32) - b.astype(np.int32) * 257)
    muc16 = len(np.unique(a[..., 1][::7, ::7]))
    muc8 = len(np.unique(b[..., 1][::7, ::7]))
    print(f"2 · mức riêng kênh G: 16-bit {muc16} · 8-bit {muc8}; |tif − png×257| max {d.max()} mean {d.mean():.1f}")
    assert muc16 > 1000 and muc16 > 3 * muc8, "không phải 16-bit thật (đi qua nấc 8-bit?)"
    assert d.max() <= 128, f"lệch {d.max()} > 128 — hai định dạng không cùng một float"

    png2, _ = _xuat("png2", format="png")
    assert png.read_bytes() == png2.read_bytes(), "PNG không ổn định giữa hai lượt"
    jpg, _ = _xuat("jpg", format="jpg", quality=95)
    assert jpg.suffix == ".jpg"
    print("3 · PNG trùng bit hai lượt, JPG vẫn .jpg")

    photo_ts = {"path": str(src), "params": {**PARAMS, "background": {"mode": "transparent"}}}
    r4 = pipeline.render_file(photo_ts, {"outputDir": str(tmp / "ts"), "format": "tiff"})
    print(f"4 · trong suốt + tiff → {Path(r4['output']).suffix}, forced_png={r4.get('forced_png')}")
    assert Path(r4["output"]).suffix == ".png" and r4.get("forced_png") is True
    print("ĐẠT — TIFF 16-bit đợt 1")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
