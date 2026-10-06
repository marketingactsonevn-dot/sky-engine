# -*- coding: utf-8 -*-
"""
TRẠM LaMa NỀN CỦA GIẢM NẾP TRẢ LỜI «KHÔNG CÓ PATCH» THÌ KHUNG PHẢI LẮNG (19/09, người sửa lane CORE).

Dựng lại được: FFHQ 00293, chip Nữ + rãnh cười 75, CHỐT màu exposure 0,35 → 0,1 — trạm nền chạy xong và trả
`(None, None, None)` (mọi ô rớt nghiệm thu, vá dải không có gì qua cổng — một câu trả lời HỢP LỆ), ghi ô K=1
`pending=False`, nhưng KHÔNG tăng số-đời. App ngủ `/lama-wait` tới hạn, lượt hỏi lại TRÚNG ô đệm khung còn
nhãn pending cũ (cùng số-đời) ⇒ khai lại `lamaPending` ⇒ khung không bao giờ lắng (trần 30 s của app; biên lai
người phản biện: 600 s ở cả bản 1 lẫn bản 2). Worker của `blemish` vốn đã tăng số-đời cho mọi câu trả lời;
worker nếp nay theo cùng luật khi CHÍNH nó vừa chốt ô đang treo.

Phép thử ép đúng hình dạng ấy mà không cần ảnh đặc biệt: thăm-dò `chi_memo` trả None (⇒ treo, xếp job), lượt
thật trả `(None, None, None)`. Canh: (1) lượt đầu có treo — đối chứng dương, không treo thì phép rỗng;
(2) số-đời TĂNG trong hạn ngắn (trước sửa: hết hạn, đứng yên); (3) lượt dựng lại không treo và trùng bit
đường tần-số; (4) không vòng lặp — dựng thêm lượt nữa không xếp job, số-đời đứng yên.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from retouch import masks, nhip_keo, wrinkle  # noqa: E402

from test_wrinkle_box import _anh_ranh, _fixture, _params  # noqa: E402


def _giam(img, face, t, mc, p, memo, *, lama_nen=True, lama=True):
    wrinkle.clear_lama_pending()
    nhip_keo.dat_chot(True)          # khung CHỐT như app: cổng lặng của trạm mở ngay
    try:
        out = wrinkle.reduce(img, face, p.wrinkle, t, mc, lama=lama, lama_nen=lama_nen, memo=memo,
                             lama_dung_cho=True)
    finally:
        nhip_keo.dat_chot(False)
    return out, wrinkle.lama_pending()


def test_tra_loi_khong_patch_van_tang_so_doi_va_khung_lang(monkeypatch):
    bgr, face, t = _fixture(800)
    img, _zone = _anh_ranh(bgr, face, t)
    p = _params(cheek=75.0, smile_line_l=75.0, eye_wrinkles=25.0)
    goc = wrinkle._lama_chay
    goi = {"that": 0}

    def gia(job, chi_memo=False):
        if chi_memo:
            return None                  # «ô chưa vá» ⇒ đường treo, xếp job cho trạm nền
        goi["that"] += 1
        return (None, None, None)        # câu trả lời HỢP LỆ «không có patch»

    monkeypatch.setattr(wrinkle, "_lama_chay", gia)
    mc = masks.MaskCache(img, face, t)
    memo = wrinkle.tao_memo()
    moc0 = wrinkle.lama_moc()
    _a, treo = _giam(img, face, t, mc, p, memo)
    assert treo, "lượt đầu không treo — không có job nền nào, phép thử rỗng (ảnh không có ô LaMa?)"

    moc1 = wrinkle.cho_lama_moc(moc0, 10.0)
    assert goi["that"] >= 1, "trạm nền không chạy job nào trong 10 s"
    assert moc1 > moc0, "trạm trả «không có patch» mà số-đời đứng yên — app sẽ chờ tới hạn, khung không lắng"

    lai, treo2 = _giam(img, face, t, mc, p, memo)
    assert not treo2, "lượt dựng lại sau câu trả lời chung cuộc vẫn treo"
    monkeypatch.setattr(wrinkle, "_lama_chay", goc)
    tan_so, _ = _giam(img, face, t, masks.MaskCache(img, face, t), p, wrinkle.tao_memo(), lama=False)
    np.testing.assert_array_equal(lai, tan_so, err_msg="khung chung cuộc «không patch» khác đường tần-số")

    # Không vòng lặp: thêm một lượt cùng nội dung — trúng ô K=1, không xếp job, số-đời không nhúc nhích.
    monkeypatch.setattr(wrinkle, "_lama_chay", gia)
    n_truoc = goi["that"]
    moc2 = wrinkle.lama_moc()
    _b, treo3 = _giam(img, face, t, mc, p, memo)
    assert not treo3
    assert wrinkle.cho_lama_moc(moc2, 1.0) == moc2 and goi["that"] == n_truoc, \
        "lượt dựng lại xếp job mới / tăng số-đời — vòng poll vô tận"


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
