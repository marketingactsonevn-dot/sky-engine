#!/usr/bin/env python3
"""
BENCH XUẤT LÔ — đo đúng đường worker `/jobs` đi: `render_file` từng ảnh, MỘT tiến trình,
TUẦN TỰ (service.py cố ý một luồng: 45 MP ăn ~1 GB lớp trung gian, song song là swap).

    engine/.venv/bin/python bench/xuat_lo.py                # 4 ảnh BCPP × 2 chế độ
    engine/.venv/bin/python bench/xuat_lo.py --photos 2

Hai chế độ:
    gốc     Full quality — câu hỏi «xuất cả buổi chụp 44,8 MP» của đợt 5
    nhanh   maxLongEdge 2560 + fastResize — nút «Xuất nhanh» (Đại ca duyệt 02/08)

In: giây từng ảnh, tổng, và ĐỈNH RAM của tiến trình (ru_maxrss) — thứ chưa bench nào đo.
Trước đây mọi bench đều một-ảnh; bảng này là chỗ điền ô trống «chưa đo ở quy mô thật».
File ghi vào thư mục tạm rồi xoá — bench không để rác trong thư mục ảnh của ai.
"""
from __future__ import annotations

import argparse
import resource
import shutil
import sys
import tempfile
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))

from retouch import pipeline  # noqa: E402

PHOTOS = [
    "BCPP_09072026_L1_12.JPG",
    "BCPP_16062026_L1_11.JPG",
    "BCPP_24062026_L1 - 22.JPG",
    "BCPP_03062026_L3_8.JPG",
]
DIR = ENGINE.parent / "Demo" / "Ảnh Raw demo"

#: Preset «một người chỉnh thật đã kéo» — màu + da + bóp mặt vừa tay. KHÔNG bật đổi nền để
#: BiRefNet (9 s/ảnh, một lần theo đường dẫn) không che mất phần chi phí lặp lại mỗi ảnh.
PARAMS = {
    "color": {"temperature": 8.0, "exposure": 0.15, "contrast": 12.0,
              "highlights": -22.0, "shadows": 18.0, "vibrance": 14.0, "clarity": 8.0},
    "skin": {"freq_sep": 45.0, "texture": 15.0},
    "blemish": {"blemish_amount": 55.0},
    "reshape": {"v_shape_l": 15.0, "v_shape_r": 15.0, "jaw_l": -20.0, "jaw_r": -20.0},
}


def rss_mb() -> float:
    # macOS trả BYTE, Linux trả KB — quy cùng về MB cho người đọc.
    v = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return v / (1024 * 1024) if sys.platform == "darwin" else v / 1024


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--photos", type=int, default=len(PHOTOS))
    ns = ap.parse_args()
    photos = PHOTOS[: ns.photos]

    out_dir = Path(tempfile.mkdtemp(prefix="xuat_lo_"))
    try:
        for ten, settings in (
            ("gốc  (Full quality)", {"outputDir": str(out_dir)}),
            ("nhanh (2560 + fastResize)",
             {"outputDir": str(out_dir), "maxLongEdge": 2560, "fastResize": True}),
        ):
            print(f"\n== {ten} · {len(photos)} ảnh · RAM đỉnh trước lô {rss_mb():.0f} MB ==")
            t_lo = time.perf_counter()
            for name in photos:
                t0 = time.perf_counter()
                r = pipeline.render_file({"path": str(DIR / name), "params": PARAMS}, settings)
                dt = time.perf_counter() - t0
                print(f"  {name[:26]:28s} {dt:6.1f}s  {r.get('width', '?')}x"
                      f"{r.get('height', '?')}  RAM đỉnh {rss_mb():.0f} MB")
            tong = time.perf_counter() - t_lo
            print(f"  TỔNG {tong:.1f}s · trung bình {tong / len(photos):.1f}s/ảnh"
                  f" · ước 400 ảnh ≈ {tong / len(photos) * 400 / 60:.0f} phút")
    finally:
        shutil.rmtree(out_dir, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
