#!/usr/bin/env python3
"""
LUT KHÔNG ĐƯỢC KÉO CẢ ĐOẠN TUYẾN TÍNH CHẠY — nghiệm thu lát E4 27/08 (`color._raw_cham`).

VÌ SAO CÓ FILE NÀY. `color.apply` mở đoạn Camera Raw (linear→…→gamma) bằng `touched(p)`,
mà `touched` cố ý gồm `lut_path` (bản sửa 29/07 — để PIPELINE khỏi bỏ qua cả bước màu khi
preset chỉ nạp LUT). Hệ quả không ai định: preset CHỈ-LUT vẫn trả trọn một vòng linear→gamma
(hai lần `cv2.pow` + ba clip toàn khung ≈ 0,66 s ở ảnh xuất 60,2 MP — đo E4 trên chính ảnh
Đại ca) để mọi bước giữa vòng no-op và trả lại chính ảnh vào. Bản sửa tách cổng: đoạn tuyến
tính chỉ mở khi MỘT trong 14 thanh Camera Raw lệch 0 hoặc Calibration bật (`_raw_cham`).

Ba phép kiểm, chạy trên fixture mặt người thật + LUT production `fuji_160c.cube`:
  1. CHỈ-LUT: đoạn KHÔNG chạy (spy đếm `_doan_qua_memo`) — trên bản trước lát này phép
     kiểm ĐỎ (đoạn chạy 1 lần);
  2. sai số do bỏ vòng pow đi-về đúng cỡ ULP và có phân bố đo được: f32 max ≤ 5e-7 (đo
     27/08: 2,4e-7 = 2 ULP); ở u8 chỉ pixel rơi ĐÚNG ranh làm tròn mới lật 1 nấc — đo
     11/2 286 591 (0,0005 %), trần test 0,01 % và |Δ| ≤ 1 (khuôn «≤1/255 có phân bố + lý
     do» của các lát E);
  3. đối chứng nhạy: kéo TỪNG trường ColorParams (trừ lut_*) lệch 0 → đoạn PHẢI chạy —
     đây là lưới cho bẫy «thêm thanh Camera Raw mới mà quên thêm vào `_raw_cham`».

    engine/.venv/bin/python tests/test_lut_khong_keo_doan.py
"""
from __future__ import annotations

import dataclasses
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from retouch import color, core, grading            # noqa: E402
from retouch.params import ColorParams              # noqa: E402
from retouch.tuning import DEFAULT                  # noqa: E402

LUT = (Path(__file__).resolve().parent.parent.parent
       / "vendor/luts/film-luts/negative_new/fuji_160c.cube")
ANH = Path(__file__).parent / "fixtures" / "mat_pd.jpg"


def _anh() -> np.ndarray:
    a = cv2.imread(str(ANH), cv2.IMREAD_COLOR)
    assert a is not None, f"thiếu fixture {ANH}"
    return core.to_float(a)


class _Spy:
    """Đếm số lần đoạn tuyến tính chạy — bọc `_doan_qua_memo`, trả nguyên kết quả."""

    def __init__(self):
        self.goc = color._doan_qua_memo
        self.n = 0

    def __enter__(self):
        def wrap(*a, **k):
            self.n += 1
            return self.goc(*a, **k)
        color._doan_qua_memo = wrap
        return self

    def __exit__(self, *exc):
        color._doan_qua_memo = self.goc


def _p_lut() -> ColorParams:
    return ColorParams(lut_path=str(LUT), lut_amount=29.0)


def test_chi_lut_khong_chay_doan():
    img = _anh()
    with _Spy() as spy:
        out = color.apply(img, _p_lut(), DEFAULT)
    assert spy.n == 0, f"CHỈ-LUT mà đoạn tuyến tính vẫn chạy {spy.n} lần"
    # LUT vẫn phải ĂN — cổng ngoài (pipeline dùng `touched`) không được vô hiệu bước màu.
    assert float(np.abs(out - img).max()) > 1e-3, "LUT không đổi ảnh — bước màu bị tắt oan"


def test_bo_vong_pow_duoi_luong_tu_hoa():
    img = _anh()
    moi = color.apply(img, _p_lut(), DEFAULT)
    # Đường CŨ dựng lại NGAY TẠI ĐÂY: cổng HEAD là `touched(p)` một-đối-số, mà theo định
    # nghĩa nó khai triển thành `_raw_cham(p) or bool(p.lut_path)` (ba vế tonecurve/grade/
    # calibration đều nhận None ở dạng gọi này). Vá `_raw_cham` bằng đúng khai triển đó —
    # KHÔNG gọi `touched` trực tiếp vì `touched` nay gọi lại `_raw_cham` (đệ quy).
    goc = color._raw_cham
    color._raw_cham = lambda p, _goc=goc: _goc(p) or bool(p.lut_path)
    try:
        with _Spy() as spy:
            cu = color.apply(img, _p_lut(), DEFAULT)
        assert spy.n == 1, "đối chứng hỏng: cổng cũ phải chạy đoạn đúng 1 lần"
    finally:
        color._raw_cham = goc
    d = np.abs(moi.astype(np.float32) - cu.astype(np.float32))
    assert float(d.max()) <= 5e-7, f"lệch f32 quá lề 2 ULP: max {float(d.max()):.3e}"
    # u8: sai ULP chỉ được phép hiện ra ở pixel rơi ĐÚNG ranh làm tròn, lật tối đa 1 nấc,
    # và phải HIẾM. Đo 27/08: 11/2 286 591 = 0,0005 % — trần đặt 0,01 % (lề 20×).
    du8 = np.abs(core.to_u8(moi).astype(np.int16) - core.to_u8(cu).astype(np.int16))
    assert int(du8.max()) <= 1, f"u8 lệch quá 1 nấc: max {int(du8.max())}"
    tile = float((du8 > 0).mean())
    assert tile <= 1e-4, f"u8 lật nấc quá dày: {tile:.6%} pixel (trần 0,01 %)"
    # u16 (TIFF 16-bit) — chép đúng công thức pipeline.to_u16 để khỏi import ngược pipeline
    # (nặng): clip → ×65535 → +0.5 → uint16. Cùng khuôn: |Δ| ≤ 1 nấc, tần suất ≤ 1 %
    # (lưới u16 mịn gấp 257 lần nên ranh làm tròn bị chạm thường hơn u8 chừng ấy lần).
    u16 = lambda x: np.clip(np.asarray(x, np.float32) * 65535.0 + 0.5, 0, 65535).astype(np.uint16)  # noqa: E731
    du16 = np.abs(u16(moi).astype(np.int32) - u16(cu).astype(np.int32))
    assert int(du16.max()) <= 1, f"u16 lệch quá 1 nấc: max {int(du16.max())}"
    assert float((du16 > 0).mean()) <= 1e-2, f"u16 lật nấc quá dày: {float((du16 > 0).mean()):.4%}"


def test_keo_tung_thanh_thi_doan_phai_chay():
    img = _anh()[::4, ::4]                       # đối chứng nhạy — khổ nhỏ cho nhanh
    for f in dataclasses.fields(ColorParams):
        if f.name in color._LUT_FIELDS:          # họ LUT (kể cả `lut_stage`, HM-RT-31) đứng SAU đoạn
            continue
        if f.name in color.TRUONG_PHU:
            # TRƯỜNG PHỤ (HM-RT-06, `color.TRUONG_PHU`): một mình nó KHÔNG mở đoạn (ảnh chưa chỉnh màu vẫn
            # trùng bit, không tốn đoạn tuyến tính); cùng trường chủ thì đoạn chạy như mọi thanh.
            with _Spy() as spy:
                color.apply(img, ColorParams(**{f.name: 7.0}), DEFAULT)
            assert spy.n == 0, f"trường phụ `{f.name}` một mình mà mở đoạn tuyến tính"
            p = ColorParams(**{f.name: 7.0, color.TRUONG_PHU[f.name]: 7.0})
        else:
            p = ColorParams(**{f.name: 7.0})
        with _Spy() as spy:
            color.apply(img, p, DEFAULT)
        assert spy.n == 1, (f"thanh `{f.name}` lệch 0 mà đoạn tuyến tính không chạy — "
                            f"`_raw_cham` thiếu trường này")


if __name__ == "__main__":
    test_chi_lut_khong_chay_doan()
    test_bo_vong_pow_duoi_luong_tu_hoa()
    test_keo_tung_thanh_thi_doan_phai_chay()
    print("ĐẠT HẾT — LUT không kéo đoạn tuyến tính, sai số dưới lượng tử hoá, 14 thanh vẫn mở cổng")
