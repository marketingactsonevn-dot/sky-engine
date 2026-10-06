# -*- coding: utf-8 -*-
"""
Làn R2 (26/09) — NEO LẠI Δ TÓC Ở NỀN (`pipeline._neo_toc_nen`): cú kéo màu/Da dùng lại Δ tóc có chặn trượt; trượt đã quá
`TOC_NEO_NEN` × trần ⇒ khung VẪN dùng Δ cũ (không đứng tính bước tóc) và một luồng nền tính bước tóc trên đầu vào của chính
khung ấy rồi thay ô.

Hợp đồng canh ở đây (ảnh kiểm của `test_toc_keo_mau`, cùng phiên):
  · khung khởi lượt nền KHÔNG tính bước tóc ở luồng khung; sau khi lượt nền xong, ô mang Δ ĐÚNG của đầu vào khung ấy —
    dựng lại đúng công thức đó (trúng khoá chính xác) TRÙNG khung tính đủ (memo tắt); ĐỐI CHỨNG: tắt công tắc ⇒ không luồng,
    ô giữ nguyên Δ cũ và khung ấy lệch tính đủ thấy được;
  · khung tới trong lúc lượt nền còn chạy KHÔNG chờ nó (dùng Δ cũ);
  · ô đổi trong lúc tính (khung tính lại / gieo mới) ⇒ kết quả nền là CŨ, bị vứt;
  · một lượt mỗi phiên: lượt đang bay ⇒ khung sau không khởi thêm.
"""
import sys
import threading
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from retouch import pipeline  # noqa: E402
from test_toc_keo_mau import _lech, _p, _tam, _xoa, dem, phien  # noqa: E402,F401


def _luong(s_tt):
    return s_tt._frame_cache.get(pipeline._KHOA_NEO_TOC_NEN)


@pytest.fixture
def nen():
    """Khởi lượt nền ở MỌI khung dùng lại (ngưỡng 0) — không phụ thuộc trượt thật của ảnh kiểm."""
    cu = pipeline.TOC_NEO_NEN
    pipeline.TOC_NEO_NEN = 0.0
    pipeline._NEO_TOC_NEN_OFF = False
    yield
    pipeline.TOC_NEO_NEN = cu
    pipeline._NEO_TOC_NEN_OFF = False


def test_neo_lai_nen_cho_delta_dung_cua_khung(phien, dem, nen):
    _, s_tt = phien
    _xoa(s_tt)
    _tam(_p(0.5))                                          # khung đầu: gieo Δ từ khung nét (nhánh gieo — không khởi lượt nền)
    cu = s_tt._frame_cache[pipeline._KHOA_DELTA_TOC]
    dem.clear()
    q = _p(0.35)
    co = _tam(q)                                           # dùng lại Δ cũ + khởi lượt nền
    assert dem == [], 'khung khởi lượt nền vẫn tính bước tóc ở luồng khung'
    th = _luong(s_tt)
    assert th is not None, 'không khởi lượt neo lại nền'
    th.join(60)
    moi = s_tt._frame_cache[pipeline._KHOA_DELTA_TOC]
    assert moi is not cu and moi[0] is cu[0] and moi[3] == cu[3], 'lượt nền không thay ô (hoặc đổi neo/khoá chặn)'
    du = _tam(q, memo=False)
    dem.clear()
    lai = _tam(q)                                         # trúng khoá CHÍNH XÁC của neo mới ⇒ vào + Δ đúng của đầu vào này
    assert dem == [], 'khung sau lượt nền vẫn tính bước tóc'
    tb, mx = _lech(lai, du)
    assert mx < 1e-3 * 255 or np.array_equal(lai, du), f'Δ neo lại nền không phải Δ đúng của khung (TB {tb:.4f} · max {mx:.4f})'
    # ĐỐI CHỨNG: khung dùng Δ CŨ (trước lượt nền) lệch tính đủ thấy được — thước phân biệt được thứ nó canh.
    tb_cu, mx_cu = _lech(co, du)
    assert mx_cu > 50 * max(mx, 1e-4), f'Δ cũ và Δ neo lại không phân biệt: cũ {tb_cu:.4f}/{mx_cu:.3f} · mới {tb:.4f}/{mx:.4f}'


def test_tat_cong_tac_thi_khong_luong(phien, dem, nen):
    _, s_tt = phien
    _xoa(s_tt)
    s_tt._frame_cache.pop(pipeline._KHOA_NEO_TOC_NEN, None)
    _tam(_p(0.5))
    cu = s_tt._frame_cache[pipeline._KHOA_DELTA_TOC]
    pipeline._NEO_TOC_NEN_OFF = True
    _tam(_p(0.35))
    assert _luong(s_tt) is None and s_tt._frame_cache[pipeline._KHOA_DELTA_TOC] is cu


def test_khung_khong_cho_luot_nen_va_ket_qua_cu_bi_vut(phien, dem, nen, monkeypatch):
    _, s_tt = phien
    _xoa(s_tt)
    _tam(_p(0.5))
    mo = threading.Event()
    that = pipeline._buoc_toc

    def cham(*a, **k):                                     # lượt nền đứng chờ tới khi phép thử mở
        if threading.current_thread() is not threading.main_thread():
            mo.wait(60)
        return that(*a, **k)
    monkeypatch.setattr(pipeline, '_buoc_toc', cham)
    try:
        _tam(_p(0.4))                                      # khởi lượt nền (bị giữ)
        th = _luong(s_tt)
        assert th is not None and th.is_alive()
        dem.clear()
        _tam(_p(0.35))                                     # khung tới lúc lượt nền đang bay: không chờ, không khởi thêm
        assert dem == [] and _luong(s_tt) is th, 'khung chờ/khởi thêm lượt nền'
        # Khung tính lại (trượt vượt trần) ghi ô mới ⇒ kết quả nền thành CŨ.
        pipeline.TOC_MAU_TRUOT = -1.0
        try:
            _tam(_p(0.3))
        finally:
            pipeline.TOC_MAU_TRUOT = 6.0
        assert dem == [1]
        o = s_tt._frame_cache[pipeline._KHOA_DELTA_TOC]
    finally:
        mo.set()
    th.join(60)
    assert s_tt._frame_cache[pipeline._KHOA_DELTA_TOC] is o, 'kết quả nền CŨ đè lên ô khung vừa tính lại'


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    raise SystemExit(pytest.main([__file__, "-q"]))
