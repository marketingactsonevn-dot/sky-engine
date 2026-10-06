#!/usr/bin/env python3
"""
ANALYZER CHỈ CHẠY KHI CÓ NGƯỜI DÙNG NÓ — nghiệm thu lát E4 27/08 (`pipeline._PhanTichLuoi`).

VÌ SAO CÓ FILE NÀY. `_stages` từng gọi `analyzer.analyze` VÔ ĐIỀU KIỆN cho mỗi mặt —
mc.skin (hairline + geodesic) + detector tóc con + mụn + nostril — trong khi cả BỐN stage
đọc nó (stray_hair · blemish · wrinkle · freq_sep) đều thoát sớm khi thanh của mình ở 0.
Trên đường XUẤT (MaskCache dựng mới, không có memo của Session) đó là **3,6 s vứt đi** đo
trên chính ảnh 60,2 MP của Đại ca với preset thật (chỉ LUT + reshape + heal + tách nền).

Phép kiểm chạy trên ĐƯỜNG SẢN XUẤT THẬT của bản xuất (`pipeline._render_full` — một cửa
pixel của `render_file`), fixture mặt người thật:
  1. preset KHÔNG đụng nhóm chân dung → `analyzer.analyze` chạy 0 lần (trên bản trước lát
     này phép kiểm ĐỎ: 1 lần/mặt) và ảnh ra TRÙNG BIT với bản tính-hăng-hái (ép proxy tính
     ngay tại chỗ dựng — chính hành vi cũ);
  2. làm mịn (freq_sep · textured_smoothing · skin_softening) chỉ đọc head `editable` qua cửa riêng
     (làn RP 26/09) → analyze 0 lần, ảnh TRÙNG BIT bản hăng hái;
  3. đối chứng nhạy: bật mụn (cần spots) → analyze chạy ĐÚNG 1 lần, vẫn TRÙNG BIT — tính sớm hay
     muộn, cửa nào trước, không được đổi một bit nào.

    engine/.venv/bin/python tests/test_analysis_luoi.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from retouch import analyzer, pipeline               # noqa: E402
from retouch.params import RetouchParams             # noqa: E402

ANH = Path(__file__).parent / "fixtures" / "mat_pd.jpg"


class _DemAnalyze:
    def __init__(self):
        self.goc = analyzer.analyze
        self.n = 0

    def __enter__(self):
        def wrap(*a, **k):
            self.n += 1
            return self.goc(*a, **k)
        analyzer.analyze = wrap
        return self

    def __exit__(self, *exc):
        analyzer.analyze = self.goc


class _HangHai(pipeline._PhanTichLuoi):
    """Hành vi CŨ dựng lại nguyên văn: tính ngay lúc dựng, tại đúng chỗ cũ trong vòng lặp."""

    def __init__(self, goi, goi_ed=None):
        super().__init__(goi)                       # không cửa riêng `editable`: đọc head nào cũng là phân tích đủ
        self._kq = goi()


def _render(p: RetouchParams) -> np.ndarray:
    # `_render_full` là MỘT CỬA pixel của render_file — chạy nó là chạy đúng bản xuất,
    # thiếu mỗi khâu ghi đĩa/design (không liên quan tới analyzer).
    return pipeline._render_full(ANH, p, pipeline._tuning()).out


def test_preset_khong_chan_dung_khong_goi_analyze():
    p = RetouchParams.from_dict({})                 # mọi thanh mặc định 0 — như preset Đại ca
    with _DemAnalyze() as dem:
        out_luoi = _render(p)
    assert dem.n == 0, f"không stage nào cần mà analyze vẫn chạy {dem.n} lần"

    goc = pipeline._PhanTichLuoi
    pipeline._PhanTichLuoi = _HangHai               # hành vi cũ: tính hăng hái
    try:
        with _DemAnalyze() as dem:
            out_cu = _render(p)
        assert dem.n >= 1, "đối chứng hỏng: bản hăng hái phải gọi analyze"
    finally:
        pipeline._PhanTichLuoi = goc
    assert np.array_equal(out_luoi, out_cu), "lười ≠ hăng hái ở preset rỗng — PHẢI trùng bit"


def _so_voi_hang_hai(p: RetouchParams) -> tuple[int, np.ndarray]:
    with _DemAnalyze() as dem:
        out_luoi = _render(p)
    goc = pipeline._PhanTichLuoi
    pipeline._PhanTichLuoi = _HangHai
    try:
        out_cu = _render(p)
    finally:
        pipeline._PhanTichLuoi = goc
    assert np.array_equal(out_luoi, out_cu), \
        "lười ≠ hăng hái khi thanh bật — tính muộn đã đổi bit, cấm"
    return dem.n, out_luoi


def test_lam_min_chi_doc_editable_va_trung_bit():
    """Làn RP 26/09 (R3): làm mịn chỉ cần head `editable` ⇒ KHÔNG chạy tóc con + mụn (159 ms ở khổ tạm — «Da lạnh»
    của ma trận 3.5). Đối chứng dương: gỡ cửa `goi_ed` của `_PhanTichLuoi` ⇒ analyze chạy lại 1 lần ⇒ đỏ."""
    for skin in ({"freq_sep": 30}, {"textured_smoothing": 20}, {"skin_softening": 40}):
        n, _ = _so_voi_hang_hai(RetouchParams.from_dict({"skin": skin}))
        assert n == 0, f"{skin}: làm mịn kéo theo analyze {n} lần (chỉ được đọc editable)"


def test_bat_thanh_can_du_phan_tich_thi_analyze_chay_dung_1():
    # Đối chứng nhạy: mụn đọc spots + editable ⇒ phân tích ĐỦ, đúng 1 lần/mặt, trùng bit với hăng hái (editable
    # đọc trước qua cửa riêng rồi analyze dùng lại CÙNG memo — không tính hai lần, không lệch bit).
    n, _ = _so_voi_hang_hai(RetouchParams.from_dict({"skin": {"freq_sep": 30}, "blemish": {"blemish_amount": 60}}))
    assert n == 1, f"mụn bật mà analyze chạy {n} lần (phải đúng 1 lần/mặt)"


if __name__ == "__main__":
    test_preset_khong_chan_dung_khong_goi_analyze()
    test_lam_min_chi_doc_editable_va_trung_bit()
    test_bat_thanh_can_du_phan_tich_thi_analyze_chay_dung_1()
    print("ĐẠT HẾT — analyzer lười: preset rỗng 0 lời gọi, làm mịn chỉ editable, mụn đúng 1, hai phía trùng bit")
