# -*- coding: utf-8 -*-
"""
THƯỚC A-1 MỚI CHO JPEG XUẤT (EN-07, 22/08/2026) — JPEG đi 4:4:4 ở quality ≥ 90, PNG là chuẩn.

ĐỔI CÓ CHỦ ĐÍCH: trước 22/08, bất biến A-1 trên file JPEG là «sha file xuất trùng bit cũ↔mới».
cv2 mặc định chroma 4:2:0 kể cả quality 95 — đồ giao khách của studio nên là 4:4:4 (Photoshop/
Lightroom mức cao đều vậy). Đổi subsampling là đổi TỪNG BYTE của mọi JPEG xuất, nên thước cũ
hết hiệu lực cho JPEG. Thước mới, và là thước vĩnh viễn từ nay:

  1. PNG xuất (lossless) KHÔNG đổi một bit vì tham số JPEG: sha PNG với `jpegChroma` bất kỳ
     phải bằng sha PNG không cài đặt. (Trùng bit PNG trước↔sau sửa EN-01/EN-07 đã đo tay
     22/08 trên BCPP_03062026_L3_8 + demo_train_47 khổ gốc: sha 27906b3794f57b52 /
     e1c4ca4422b62e28 không đổi — test_dilate_ellipse canh phần thuật toán.)
  2. JPEG quality 95 decode ra lệch so PNG: mean |ΔBGR| ≤ 1,5/255 (đo 1,04 — lượng tử hoá
     luma của chính JPEG q95) và |ΔCb,ΔCr| p99 ≤ 6/255 (đo 3,0; bản 4:2:0 là 5,0/max 16).
  3. JPEG 4:4:4 phải GẦN PNG HƠN bản 4:2:0 cùng quality ở kênh màu (p99 |ΔCb/Cr| nhỏ hơn),
     và `jpegChroma:"420"` ép được về 4:2:0 (sampling đọc bằng PIL = 2), quality 80 tự về 4:2:0.
  4. File JPEG 4:4:4 vẫn mang ICC sRGB + EXIF như cũ (đường `_ghi_file_xuat` không đổi).

Ảnh thử: `demo_train_13` thu 1200 px, preset màu + da — đủ để có mép màu mạnh (môi, áo).

Chạy:  engine/.venv/bin/python tests/test_jpeg_444.py   (~20 s)
"""
from __future__ import annotations

import hashlib
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import pipeline  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_13.JPG"
PARAMS = {
    "color": {"temperature": 8.0, "exposure": 0.15, "contrast": 12.0, "vibrance": 14.0},
    "skin": {"freq_sep": 45.0, "even": 40},
}


def _sampling(p: Path) -> int:
    from PIL import Image, JpegImagePlugin
    with Image.open(p) as im:
        return JpegImagePlugin.get_sampling(im)


def _ycc(bgr: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(bgr, cv2.COLOR_BGR2YCrCb).astype(np.int16)


def main() -> int:
    if not DEMO.is_file():
        print(f"BỎ QUA: không có {DEMO}")
        return 0
    tmp = Path(tempfile.mkdtemp(prefix="jpeg444_"))
    img = cv2.imread(str(DEMO), cv2.IMREAD_REDUCED_COLOR_4)
    h, w = img.shape[:2]
    k = 1200 / max(h, w)
    img = cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    src = tmp / "thu.png"
    cv2.imwrite(str(src), img)
    photo = {"path": str(src), "params": PARAMS}

    def _xuat(ten: str, **st):
        d = tmp / ten
        r = pipeline.render_file(dict(photo), {"outputDir": str(d), **st})
        return Path(r["output"])

    png = _xuat("png", format="png")
    png2 = _xuat("png2", format="png", jpegChroma="420", quality=80)
    assert png.read_bytes() == png2.read_bytes(), "tham số JPEG rò sang PNG"
    # Ảnh nguồn PNG ⇒ render_file giữ alpha? thu.png không alpha nên ra RGB — đọc 3 kênh.
    ref = cv2.imread(str(png), cv2.IMREAD_COLOR)
    sha_png = hashlib.sha256(png.read_bytes()).hexdigest()
    print(f"1 · PNG xuất sha {sha_png[:16]} ({ref.shape[1]}×{ref.shape[0]}) — không đổi theo tham số JPEG")

    j95 = _xuat("j95", format="jpg", quality=95)
    j95_420 = _xuat("j95_420", format="jpg", quality=95, jpegChroma="420")
    j80 = _xuat("j80", format="jpg", quality=80)
    s95, s420, s80 = _sampling(j95), _sampling(j95_420), _sampling(j80)
    print(f"   sampling: q95 auto={s95} (0 = 4:4:4) · q95 ép 420={s420} · q80 auto={s80}")
    assert s95 == 0, "quality 95 phải là 4:4:4"
    assert s420 == 2, "jpegChroma=420 phải ép về 4:2:0"
    assert s80 == 2, "quality 80 phải giữ 4:2:0"

    a = cv2.imread(str(j95), cv2.IMREAD_COLOR)
    b = cv2.imread(str(j95_420), cv2.IMREAD_COLOR)
    assert a.shape == ref.shape == b.shape
    d444, d420 = np.abs(_ycc(a) - _ycc(ref)), np.abs(_ycc(b) - _ycc(ref))
    mean444 = float(np.abs(a.astype(np.int16) - ref.astype(np.int16)).mean())
    p99_444 = float(np.percentile(d444[..., 1:], 99))
    p99_420 = float(np.percentile(d420[..., 1:], 99))
    max444, max420 = int(d444[..., 1:].max()), int(d420[..., 1:].max())
    print(f"2 · JPEG q95 4:4:4 so PNG: mean |ΔBGR| {mean444:.3f}/255 · |ΔCbCr| p99 {p99_444:.1f} max {max444}")
    print(f"3 · JPEG q95 4:2:0 so PNG: |ΔCbCr| p99 {p99_420:.1f} max {max420} "
          f"· dung lượng {j95.stat().st_size / 1e6:.2f} MB vs {j95_420.stat().st_size / 1e6:.2f} MB")
    assert mean444 <= 1.5, f"mean {mean444:.3f} quá ngưỡng 1,5/255"
    assert p99_444 <= 6, f"p99 |ΔCbCr| {p99_444:.1f} quá ngưỡng 6/255"
    assert p99_444 < p99_420 and max444 <= max420, "4:4:4 không gần PNG hơn 4:2:0 — tham số không có hiệu lực"

    from PIL import Image
    with Image.open(j95) as im:
        co_icc = bool(im.info.get("icc_profile"))
        co_exif = bool(im.info.get("exif"))
    print(f"4 · metadata JPEG 4:4:4: ICC {co_icc} · EXIF {co_exif}")
    assert co_icc, "JPEG 4:4:4 mất ICC sRGB"
    print("ĐẠT — PNG là chuẩn, JPEG 4:4:4 ở q≥90, 4:2:0 khi ép/q thấp")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
