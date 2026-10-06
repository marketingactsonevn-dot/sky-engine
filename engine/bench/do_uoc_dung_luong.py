#!/usr/bin/env python3
"""
BÀN ĐO «MÀN HÌNH KHÔNG ĐƯỢC NÓI DỐI» — dung lượng file xuất THẬT vs con số hộp thoại đoán.

Cách đo duy nhất đáng tin: XUẤT FILE THẬT bằng chính `pipeline.render_file` rồi `stat` nó.
Bàn đo này KHÔNG tự tính lại công thức ước tính — nó chỉ ghi ra bảng JSON (megapixel vào,
định dạng, quality, chroma, hệ số phóng to, BYTE THẬT). Cổng bên TS (`check:uoc:dungluong`)
gọi ĐÚNG hàm `designRender.estimateBytes` mà hộp thoại gọi rồi so với bảng này — một sự thật
một chỗ, không có bản chép tay nào để lệch.

    engine/.venv/bin/python bench/do_uoc_dung_luong.py --anh 6 --ra <đường dẫn json>
    engine/.venv/bin/python bench/do_uoc_dung_luong.py --anh 2 --phachoi   # ĐỐI CHỨNG DƯƠNG

ĐỐI CHỨNG DƯƠNG (`--phachoi`): nhân đôi byte thật trong bảng ra. Bàn đo nào không mù thì
cổng phải ĐỎ ngay với bảng ấy — chứng minh cổng thật sự nhìn vào con số chứ không gật bừa.

File ghi vào thư mục tạm rồi xoá sạch — bàn đo không để rác trong thư mục ảnh của ai.
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
import tempfile
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))

from retouch import pipeline  # noqa: E402

DIR = ENGINE.parent / "Demo" / "Ảnh Raw demo"

#: MƯỜI ảnh KHÁC NHAU, đều 8192×5464 = 44,76 MP (kiểm bằng `sips -g pixelWidth`).
#: Bốn tấm BCPP là bộ chuẩn mọi bench khác đang dùng; sáu tấm demo_train thêm vào cho khác
#: mật độ chi tiết.
#:
#: VÌ SAO LÊN MƯỜI (12/09, mũi R3a): lượt đo 11/09 chạy 6 ảnh × 1 khổ và kết luận «PNG thừa
#: 145…303 %» — một khoảng rộng gấp đôi thì không chỉnh được hằng số nào cả. Sai số của một
#: hằng MB/MP phụ thuộc CẢ nội dung ảnh LẪN khổ ra (ảnh thu nhỏ có mật độ chi tiết trên mỗi
#: pixel cao hơn hẳn ảnh gốc), nên muốn biết «có phải hằng số sai không» hay «có phải công
#: thức sai không» thì phải quét ít nhất 8 ảnh × 3 khổ × 3 định dạng. Dưới ngần ấy, mọi con
#: số hiệu chỉnh rút ra đều là hiệu chỉnh cho đúng MỘT điểm đo.
ANH = [
    "BCPP_09072026_L1_12.JPG",
    "BCPP_16062026_L1_11.JPG",
    "BCPP_24062026_L1 - 22.JPG",
    "BCPP_03062026_L3_8.JPG",
    "demo_train_1.JPG",
    "demo_train_12.JPG",
    "demo_train_2.JPG",
    "demo_train_13.JPG",
    "demo_train_23.JPG",
    "demo_train_31.JPG",
]

#: Preset «một người chỉnh thật đã kéo» — CÙNG bộ tham số của `bench/xuat_lo.py` để hai bàn
#: đo nói về cùng một đường pixel.
PARAMS = {
    "color": {"temperature": 8.0, "exposure": 0.15, "contrast": 12.0,
              "highlights": -22.0, "shadows": 18.0, "vibrance": 14.0, "clarity": 8.0},
    "skin": {"freq_sep": 45.0, "texture": 15.0},
    "blemish": {"blemish_amount": 55.0},
    "reshape": {"v_shape_l": 15.0, "v_shape_r": 15.0, "jaw_l": -20.0, "jaw_r": -20.0},
}

#: Mỗi ca: (tên, settings thêm, cách hộp thoại sẽ mô tả ca đó).
#: `format`/`quality`/`jpegChroma`/`upscale` là ĐÚNG những ô hộp thoại có.
CA = [
    ("jpg q95 (mặc định ⇒ 4:4:4)", {"format": "jpg", "quality": 95}, dict(format="jpg", quality=95, chroma=None)),
    ("jpg q95 ép 4:2:0", {"format": "jpg", "quality": 95, "jpegChroma": "420"}, dict(format="jpg", quality=95, chroma="420")),
    ("jpg q85 (⇒ 4:2:0)", {"format": "jpg", "quality": 85}, dict(format="jpg", quality=85, chroma=None)),
    ("png", {"format": "png"}, dict(format="png", quality=95, chroma=None)),
    ("tif 16-bit", {"format": "tif"}, dict(format="tiff", quality=95, chroma=None)),
]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--anh", type=int, default=len(ANH), help="số ảnh (mặc định 6)")
    ap.add_argument("--canh", type=int, default=0,
                    help="maxLongEdge; 0 = khổ gốc 44,76 MP")
    ap.add_argument("--phongto", type=int, default=0, help="hệ số phóng to AI (2 hoặc 4)")
    ap.add_argument("--ca", type=str, default="",
                    help="lọc ca theo chuỗi con, ngăn bằng dấu phẩy (vd 'jpg q95,png')")
    ap.add_argument("--ra", type=str, default="", help="ghi bảng JSON ra đường dẫn này")
    ap.add_argument("--phachoi", action="store_true",
                    help="ĐỐI CHỨNG DƯƠNG: nhân đôi byte thật ⇒ cổng phải đỏ")
    ns = ap.parse_args()

    anh = ANH[: ns.anh]
    thieu = [t for t in anh if not (DIR / t).exists()]
    if thieu:
        print(f"✗ thiếu ảnh nguồn: {thieu}")
        return 2

    loc = [s.strip() for s in ns.ca.split(",") if s.strip()]
    ca = [c for c in CA if not loc or any(s in c[0] for s in loc)]
    if not ca:
        print(f"✗ không ca nào khớp --ca {ns.ca!r}")
        return 2

    out_dir = Path(tempfile.mkdtemp(prefix="do_uoc_"))
    bang: list[dict] = []
    try:
        for ten_ca, them, mota in ca:
            print(f"\n== {ten_ca} ==")
            for ten in anh:
                settings = {"outputDir": str(out_dir), **them}
                if ns.canh:
                    settings["maxLongEdge"] = ns.canh
                if ns.phongto:
                    settings["upscale"] = ns.phongto
                t0 = time.perf_counter()
                r = pipeline.render_file({"path": str(DIR / ten), "params": PARAMS}, settings)
                dt = time.perf_counter() - t0
                path = Path(r["output"])
                byte_that = path.stat().st_size
                if ns.phachoi:
                    byte_that *= 2
                w, h = int(r.get("width") or 0), int(r.get("height") or 0)
                mp_ra = (w * h) / 1e6 if w and h else None
                bang.append({
                    "anh": ten,
                    "ca": ten_ca,
                    "rong": w, "cao": h,
                    "mpRa": mp_ra,
                    "mpVao": 8192 * 5464 / 1e6,
                    "canhDai": ns.canh or None,
                    "phongTo": ns.phongto or None,
                    "byteThat": byte_that,
                    "giay": round(dt, 2),
                    **mota,
                })
                print(f"  {ten[:28]:30s} {w}×{h}  {byte_that / 1048576:8.2f} MB  {dt:5.1f}s")
                path.unlink(missing_ok=True)
    finally:
        shutil.rmtree(out_dir, ignore_errors=True)

    goi = {
        "ngay": time.strftime("%Y-%m-%d %H:%M"),
        "may": "macOS 18 lõi / 128 GB",
        "phachoi": bool(ns.phachoi),
        "bang": bang,
    }
    if ns.ra:
        Path(ns.ra).write_text(json.dumps(goi, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\n→ bảng JSON: {ns.ra}  ({len(bang)} dòng)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
