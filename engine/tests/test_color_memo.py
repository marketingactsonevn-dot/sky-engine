#!/usr/bin/env python3
"""
MEMO ĐOẠN TUYẾN TÍNH của chuỗi màu (`color._DoanMemo`) — test hồi quy chuyên trách.

Memo này là một prefix cache NẰM TRONG `color.apply`: kéo thanh đứng SAU đoạn (curve/HSL/
selective/grading/LUT) thì cả đoạn tuyến tính (~130 ms @1600) được dùng lại. Nó thuộc đúng
loại tối ưu «hỏng CÂM nếu khoá sót một trường» — nên phải có lưới
riêng, cùng khuôn với `test_cache_key_fields.py` của PortraitCache/GeomCache.

Ảnh thử là NHIỄU tổng hợp — `color.apply` không cần mặt, và nhiễu làm mọi phép so trùng-bit
nhạy tối đa (một pixel lệch là hash lệch). Chạy:

    cd engine && .venv/bin/python -m pytest tests/test_color_memo.py -q
"""
from __future__ import annotations

import dataclasses
import hashlib
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import color  # noqa: E402
from retouch.params import CalibrationParams, ColorParams  # noqa: E402


def _anh(seed: int = 7) -> np.ndarray:
    """Nhiễu màu 240×320 float32 0..1, LIỀN KHỐI — đường memo đòi contiguous."""
    rng = np.random.default_rng(seed)
    return np.ascontiguousarray(rng.random((240, 320, 3), dtype=np.float32))


def _hash(a: np.ndarray) -> str:
    return hashlib.blake2b(np.ascontiguousarray(a).tobytes(), digest_size=16).hexdigest()


@pytest.fixture()
def memo_sach(monkeypatch):
    """Mỗi test một ô memo TRINH — và không rò trạng thái sang test khác."""
    monkeypatch.setattr(color, "_MEMO", color._DoanMemo())
    yield


# =================================================================================================
# KHOÁ — sót một trường là hỏng câm, nên đi TỪNG trường như test_cache_key_fields
# =================================================================================================


def _nhich(v):
    if isinstance(v, bool):
        return not v
    if isinstance(v, (int, float)):
        return type(v)(v + 1)
    if isinstance(v, str):
        return v + "x"
    if isinstance(v, (list, tuple)):
        return type(v)([*v, 1.0])
    raise TypeError(f"chưa biết nhích kiểu {type(v)}")


def test_khoa_doi_theo_tung_truong_colorparams():
    """MỌI trường ColorParams ngoài `_LUT_FIELDS` phải làm khoá ĐỔI (đoạn tuyến tính đọc cả
    ColorParams — khoá chụp thừa còn an toàn, chụp thiếu là ảnh ôi); riêng hai trường LUT đứng
    SAU đoạn nên khoá PHẢI ĐỨNG YÊN — đổi LUT mà trượt memo là mất không một lượt 130 ms."""
    t = color.EngineTuning()
    goc = color._doan_key(ColorParams(), None, t)
    for f in dataclasses.fields(ColorParams):
        p = ColorParams()
        setattr(p, f.name, _nhich(getattr(p, f.name)))
        moi = color._doan_key(p, None, t)
        if f.name in color._LUT_FIELDS:
            assert moi == goc, f"trường LUT {f.name} làm trượt memo oan"
        else:
            assert moi != goc, f"khoá memo MÙ với trường {f.name} — ảnh ôi không ai biết"


def test_khoa_doi_theo_calibration_va_tuning():
    t = color.EngineTuning()
    goc = color._doan_key(ColorParams(), None, t)
    cal = CalibrationParams()
    f0 = dataclasses.fields(CalibrationParams)[0]
    setattr(cal, f0.name, _nhich(getattr(cal, f0.name)))
    assert color._doan_key(ColorParams(), cal, t) != goc, "khoá mù với calibration"

    t2 = color.EngineTuning()
    ft = next(f for f in dataclasses.fields(color.EngineTuning)
              if isinstance(getattr(t2, f.name), (int, float, bool)))
    setattr(t2, ft.name, _nhich(getattr(t2, ft.name)))
    assert color._doan_key(ColorParams(), None, t2) != goc, "khoá mù với tuning"


# =================================================================================================
# TRONG SUỐT — lượt TRÚNG memo phải trùng bit lượt LẠNH, kể cả khi nguồn/params đổi qua lại
# =================================================================================================


def test_chuoi_trung_bit_voi_lanh(memo_sach):
    """Chuỗi thao tác thật (lặp params → đổi → quay lại → đổi nguồn) trong MỘT tiến trình,
    từng khung so với một ô memo TRINH mới — memo đúng thì không khung nào lệch một bit."""
    a, b = _anh(7), _anh(8)
    chuoi = [
        (a, {"temperature": 20.0}),
        (a, {"temperature": 20.0}),          # HIT — khung nguy hiểm nhất
        (a, {"temperature": 30.0}),
        (a, {"temperature": 20.0}),          # quay lại — ô đơn đã bị đè
        (b, {"temperature": 20.0}),          # NGUỒN đổi, params y nguyên — phải trượt theo src
        (a, {"brilliance": 40.0}),
        (a, {"brilliance": 40.0}),           # HIT với brilliance bật
    ]
    def render(anh, d):
        p = ColorParams()
        for k, v in d.items():
            setattr(p, k, v)
        return color.apply(anh.copy(), p)

    am = [_hash(render(anh, d)) for anh, d in chuoi]
    for i, (anh, d) in enumerate(chuoi):
        color._MEMO = color._DoanMemo()      # lạnh cục bộ: ô trinh cho đúng một khung
        assert _hash(render(anh, d)) == am[i], f"khung {i+1} ({d}) LỆCH — memo ôi"


def test_dau_ra_ghi_duoc_va_khong_bi_danh(memo_sach):
    """Đầu ra `apply` phải GHI ĐƯỢC (pipeline dưới còn blend/clip tại chỗ tuỳ nhánh) và không
    bí danh với ruột memo: ghi bừa vào đầu ra rồi render lại CÙNG params phải vẫn trùng bit."""
    a = _anh(9)
    p = ColorParams(); p.temperature = 25.0
    o1 = color.apply(a.copy(), p)
    assert o1.flags.writeable, "đầu ra bị khoá — vỡ hợp đồng với pipeline dưới"
    h1 = _hash(o1)
    o1[:] = 0.0                              # người gọi phá đầu ra của MÌNH — quyền của họ
    o2 = color.apply(a.copy(), p)            # lượt này trúng memo
    assert _hash(o2) == h1, "ghi vào đầu ra làm bẩn memo — mảng bí danh với ruột ô"


# ── CHẠY THẲNG BẰNG `python tests/test_color_memo.py` ─────────────────────────────────────────────
# VÌ SAO PHẢI CÓ KHỐI NÀY: `tests/run_all.py` gom cả bộ bằng cách chạy `python <file>` và chỉ tin
# vào exit code. File này viết theo lối pytest (fixture + parametrize, không có hàm `main()`), nên
# chạy thẳng thì Python chỉ ĐỊNH NGHĨA 4 hàm test rồi thoát 0: không một assert nào chạy, và
# run_all báo XANH kể cả khi memo màu trả nhầm ô của tham số khác.
# Một phép thử không thể trượt còn tệ hơn không có phép thử — nó nói dối. Lưới canh
# `retouch/color.py` (memo màu).
# Uỷ nhiệm cho `pytest.main` thay vì chép tay một runner: chép tay là phải tự diễn giải fixture và
# parametrize, tức nuôi một bộ chạy thứ hai lệch dần khỏi bộ thật.
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
