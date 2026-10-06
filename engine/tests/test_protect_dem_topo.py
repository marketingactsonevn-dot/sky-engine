# -*- coding: utf-8 -*-
"""Gate cho `protect.dem_topo` — đường GỘP một-lượt của jacobian_det + quad_flips.

VÌ SAO GATE NÀY SỐNG LÂU ĐƯỢC (khác luật «không ôm bản mã cũ»): `jacobian_det` và
`quad_flips` KHÔNG phải bản sao lưu trữ — chúng là thước công khai vẫn đang được
`unfold`/`foldover`/`_occlusion_keep`/bench dùng. Hợp đồng của `dem_topo` là ĐỊNH NGHĨA
bằng hai thước đó: dem_topo(mx, my, m) ≡ ((jacobian_det ≤ m).sum(), quad_flips["count"]).
Ai sửa phép chia dải (chờm hàng, mép ảnh, hàng ô cuối) mà lệch MỘT phần tử là đỏ ngay —
đã chứng minh đỏ được bằng mutation gỡ chờm hàng (27/08).
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest

# run_all chạy `python tests/<file>.py` từ engine/ — không có pytest rootdir chèn hộ,
# thiếu dòng này là ModuleNotFoundError ngay dòng import (run_all 27/08 đêm bắt được).
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import protect  # noqa: E402


def _cap_truong(h: int, w: int, kind: str, seed: int = 7):
    """Trường (mx, my) float32: 'tron' không gấp · 'gap' có nếp gấp thật · 'nhieu' nhiễu thô."""
    rng = np.random.default_rng(seed)
    ix = np.arange(w, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    if kind == "tron":
        dx = 3.0 * np.sin(xx / w * 6.0) * np.cos(yy / h * 4.0)
        dy = 2.5 * np.cos(xx / w * 5.0) * np.sin(yy / h * 7.0)
    elif kind == "gap":
        dx = 25.0 * np.sin(xx / w * 40.0)
        dy = 25.0 * np.cos(yy / h * 37.0)
    else:
        dx = rng.normal(0, 1.2, (h, w)).astype(np.float32)
        dy = rng.normal(0, 1.2, (h, w)).astype(np.float32)
    return ix + dx, iy + dy


def _cu(mx, my, margin=0.0):
    """Cặp thước gốc — hợp đồng mà dem_topo phải trùng từng ca."""
    det = protect.jacobian_det(mx, my)
    return int((det <= margin).sum()), int(protect.quad_flips(mx, my)["count"])


@pytest.mark.parametrize("hw", [(16, 16), (17, 33), (255, 257), (256, 256),
                                (257, 255), (600, 901)])
@pytest.mark.parametrize("kind", ["tron", "gap", "nhieu"])
def test_dem_topo_trung_cap_thuoc_goc(hw, kind):
    """dem_topo ≡ (jacobian_det, quad_flips) trên mọi khổ chẵn/lẻ, có/không nếp gấp,
    ở cả ba margin đường thật đang dùng (0 · GUARD_MARGIN 0.20 · 1e-6 của unfold)."""
    mx, my = _cap_truong(*hw, kind)
    for margin in (0.0, 0.20, 1e-6):
        cu = _cu(mx, my, margin)
        for dai in (1, 7, 256, 10 ** 6):
            assert protect.dem_topo(mx, my, det_margin=margin, dai=dai) == cu, (
                f"lệch tại {hw} {kind} margin={margin} dai={dai}")


def test_dem_topo_gap_ngay_mep_dai():
    """Bẫy off-by-one CHỦ ĐÍCH: nếp gấp đặt trúng các hàng mép dải 255/256/257 (dai=256).

    Gỡ chờm ±1 hàng, cắt sai hàng hợp lệ, hay bỏ hàng ô cuối của dải đều làm count đổi
    ở đúng ca này — đây là phần tử «chứng minh đỏ được» của gate.
    """
    h, w = 512, 64
    ix = np.arange(w, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    my = iy + np.zeros((h, w), np.float32)
    mx = ix + np.zeros((h, w), np.float32)
    for hang in (0, 1, 254, 255, 256, 257, 510, 511):
        # ĐẨY cả hàng `hang` vượt qua hàng kế (xuống dưới với mọi hàng, lên trên với hàng
        # chót) → sai phân dọc đổi dấu quanh đúng hàng đó = nếp gấp nằm trúng mép dải.
        # Chiều đẩy phải VƯỢT hàng kế mới gấp: hạ hàng mép trên chỉ là kéo giãn, det vẫn dương.
        my2 = my.copy()
        my2[hang] += -3.0 if hang == h - 1 else 3.0
        cu = _cu(mx, my2)
        assert cu[0] > 0 or cu[1] > 0, "ca bẫy phải thật sự có vi phạm để đếm"
        for dai in (256, 255, 8):
            assert protect.dem_topo(mx, my2, dai=dai) == cu, (
                f"lệch tại hàng bẫy {hang} dai={dai}")


def test_dem_topo_float64_ep_ve_float32_nhu_thuoc_goc():
    """jacobian_det ép det về float32 TRƯỚC khi so ngưỡng — det float64 sát ngưỡng có thể
    đổi phía sau khi ép. dem_topo phải giữ đúng ngữ nghĩa đó với đầu vào float64."""
    mx, my = _cap_truong(63, 65, "nhieu", seed=11)
    mx64 = mx.astype(np.float64)
    my64 = my.astype(np.float64)
    for margin in (0.0, 0.20):
        assert protect.dem_topo(mx64, my64, det_margin=margin) == _cu(mx64, my64, margin)


def test_hai_nguong_chi_tinh_dao_ham_mot_lan(monkeypatch):
    mx, my = _cap_truong(63, 65, 'nhieu', seed=11)
    expected = [_cu(mx, my, margin) for margin in (0.0, .2)]
    original = np.gradient
    calls = []
    def counted(*a, **kw):
        calls.append(kw.get('axis'))
        return original(*a, **kw)
    monkeypatch.setattr(np, 'gradient', counted)
    folds, quads = protect.dem_topo_nguong(mx, my, (0.0, .2))
    assert [(n, quads) for n in folds] == expected
    assert len(calls) == 4, 'repeated identical derivatives for each threshold'


# Required ending of every pytest-style test in engine/tests (§C-24 of `docs/BAY-CHUNG.md`):
# run_all trusts the exit code, and without this block the file exits 0 with 0 asserts.
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
