#!/usr/bin/env python3
"""
TẠO BỘ ẢNH THỬ QUẢN LÝ MÀU — cùng MỘT nội dung, bốn hồ sơ màu khác nhau.

Bốn file sinh ra trong thư mục này:

    goc_khong_icc.png    không nhúng hồ sơ nào      — đường "coi như sRGB" phải TRÙNG BIT
    goc_srgb.png         nhúng sRGB IEC61966-2.1    — cũng phải trùng bit (sRGB = giả định gốc)
    goc_adobergb.png     nhúng Adobe RGB (1998)     — pixel ĐÃ chuyển sang hệ Adobe RGB
    goc_p3.png           nhúng Display P3           — pixel ĐÃ chuyển sang hệ P3

Nội dung: các ô màu bão hoà (đỏ/lục/lam/da cam) + hai tông da + dải chuyển bão hoà. Màu định
nghĩa trong sRGB rồi CHUYỂN THẬT sang Adobe RGB / P3 bằng ImageCms (relative colorimetric —
màu sRGB nằm lọt trong cả hai gamut nên phép chuyển là 1-1, chỉ lệch làm tròn 8-bit). Nghĩa là
bốn file mô tả CÙNG một màu vật lý; phần mềm nào đọc đúng ICC sẽ thấy bốn ảnh gần trùng nhau,
phần mềm nào vứt ICC sẽ thấy bản Adobe RGB "nhạt" và bản P3 "cháy" ở màu bão hoà — đúng triệu
chứng người dùng gặp khi engine bỏ rơi hồ sơ màu.

Hồ sơ Adobe RGB / P3 lấy từ ColorSync của macOS (máy dev của repo). Chạy:

    engine/.venv/bin/python bench/icc/tao_bo_anh.py
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageCms

HERE = Path(__file__).resolve().parent

#: Hồ sơ hệ thống macOS — nguồn Adobe RGB (1998) và Display P3 chuẩn, khỏi chép file vào repo.
ADOBE_ICC = Path("/System/Library/ColorSync/Profiles/AdobeRGB1998.icc")
P3_ICC = Path("/System/Library/ColorSync/Profiles/Display P3.icc")


def _noi_dung_srgb() -> Image.Image:
    """Ảnh gốc 480×320, giá trị là sRGB 8-bit."""
    w, h = 480, 320
    a = np.zeros((h, w, 3), np.uint8)
    # Hàng 1: bốn ô bão hoà — chỗ lệch to nhất giữa các gamut.
    o = [(255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 128, 0)]
    for i, c in enumerate(o):
        a[0:120, i * 120:(i + 1) * 120] = c
    # Hàng 2: hai tông da + xám trung + trắng ấm — vùng "màu người", lệch nhỏ nhưng thấy được.
    o2 = [(224, 172, 105), (141, 85, 36), (128, 128, 128), (250, 240, 222)]
    for i, c in enumerate(o2):
        a[120:220, i * 120:(i + 1) * 120] = c
    # Hàng 3: dải chuyển từ đỏ bão hoà về xám — bắt lỗi ở mọi mức bão hoà, không chỉ 100%.
    t = np.linspace(0.0, 1.0, w, dtype=np.float32)
    a[220:320, :, 0] = np.round(255 * (1 - t * 0.5)).astype(np.uint8)[None, :]
    a[220:320, :, 1] = np.round(128 * t).astype(np.uint8)[None, :]
    a[220:320, :, 2] = np.round(128 * t).astype(np.uint8)[None, :]
    return Image.fromarray(a)


def main() -> int:
    im = _noi_dung_srgb()
    srgb = ImageCms.createProfile("sRGB")
    srgb_bytes = ImageCms.ImageCmsProfile(srgb).tobytes()

    im.save(HERE / "goc_khong_icc.png")
    im.save(HERE / "goc_srgb.png", icc_profile=srgb_bytes)

    for icc_path, ten in ((ADOBE_ICC, "goc_adobergb.png"), (P3_ICC, "goc_p3.png")):
        if not icc_path.is_file():
            print(f"BỎ QUA {ten}: không thấy hồ sơ {icc_path}")
            continue
        dst_prof = ImageCms.getOpenProfile(str(icc_path))
        # Relative colorimetric: giữ đúng toạ độ màu — bốn file phải là CÙNG một màu vật lý.
        cv = ImageCms.profileToProfile(
            im, ImageCms.ImageCmsProfile(srgb), dst_prof, outputMode="RGB",
            renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC)
        cv.save(HERE / ten, icc_profile=icc_path.read_bytes())
    for f in sorted(HERE.glob("goc_*.png")):
        print(f"  {f.name:22s} {f.stat().st_size:7d} B")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
