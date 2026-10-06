# -*- coding: utf-8 -*-
"""
CORE-01 (18/09) — KHUNG PHỤ (`khong_dem=True`: ảnh «trước màu» B′ của LUT kéo, ảnh Before) KHÔNG được đá
công thức After ra khỏi ba ô đệm khung K=1 của phiên.

Bệnh (bản 1.9): B′/Before đi CÙNG phiên `(path, khổ, nét)` với After ⇒ mỗi khung phụ ghi đè `GeomCache`/
`PortraitCache`/memo da; khung After kế (chốt crop, hỏi lại LaMa, quay lại ảnh) dựng lại TRỌN chuỗi.
ĐỐI CHỨNG DƯƠNG nằm NGAY trong test: cùng kịch bản với `khong_dem=False` thì lượt After kế phải TRẬT ô —
bàn đo không thấy bệnh thì chính bàn đo hỏng. Pixel của khung phụ trùng từng bit giữa hai đường.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from retouch import pipeline  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

_ANH = Path(__file__).resolve().parents[2] / 'Demo/Ảnh Raw demo/BCPP_03062026_L3_8.JPG'


def test_khung_phu_khong_de_o_dem_cua_after():
    s = pipeline.Session(_ANH, 640).warm()
    assert s.faces, 'ảnh kiểm phải có mặt'
    after = RetouchParams.from_dict({'color': {'temperature': 12, 'exposure': 0.2},
                                     'skin': {'textured_smoothing': 35},
                                     'reshape': {'jaw_l': 30}})
    b_phay = RetouchParams.from_dict({'reshape': {'jaw_l': 30}})      # B′: chỉ nhóm DỜI PIXEL
    truoc = RetouchParams()                                           # Before: `{}`
    try:
        goc = s.render(after).copy()
        omemo0 = s._omemo.nbytes()
        assert omemo0 > 0, 'kịch bản phải có memo da/màu để canh'

        # ── ĐỐI CHỨNG DƯƠNG: khung phụ đi đường CÓ đệm (hành vi 1.9) ⇒ After kế TRẬT cả hai ô ──
        phu_co_dem = s.render(b_phay).copy()
        g0, p0 = s._geom.hits, s._portrait.hits
        np.testing.assert_array_equal(s.render(after), goc)
        assert (s._geom.hits, s._portrait.hits) == (g0, p0), \
            'đối chứng hỏng: khung phụ có đệm mà After kế vẫn trúng ô — test không còn thấy bệnh'

        # ── BẢN SỬA: khung phụ `khong_dem` ⇒ After kế TRÚNG ô Geom, memo của phiên không đổi ──
        np.testing.assert_array_equal(s.render(after), goc)           # nạp lại ô cho After
        g1, o1 = s._geom.hits, s._omemo.nbytes()
        phu = s.render(b_phay, khong_dem=True)
        np.testing.assert_array_equal(phu, phu_co_dem, err_msg='khung phụ không đệm lệch pixel với đường có đệm')
        s.render(truoc, khong_dem=True)
        assert s._geom.hits == g1, 'khung phụ không được ĐỌC ô đệm khung'
        assert s._omemo.nbytes() == o1, 'khung phụ đã ghi vào memo K=1 của phiên'
        np.testing.assert_array_equal(s.render(after), goc)
        assert s._geom.hits == g1 + 1, 'After sau hai khung phụ phải TRÚNG ô Geom (khung phụ đã đá nó ra)'
    finally:
        s.release()


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
