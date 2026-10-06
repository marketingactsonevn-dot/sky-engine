# -*- coding: utf-8 -*-
"""
Làn R (26/09, feedback sau 3.3 §A4) — model mi (`mascara`) và Depth Anything (`background`) vào sổ nhả model rảnh
(HM-AI-13) bằng `reset()` của CHÍNH module, như LaMa/BiRefNet:
  · dùng → nhả (nút «Dọn RAM» = `quet(0)`) → dùng lại: đầu ra TRÙNG BIT, footprint giảm thật (đo, không khai);
  · đang có người mượn (lượt suy luận chưa trả) ⇒ KHÔNG bao giờ bị nhả (đối chứng: trả xong thì nhả);
  · BiRefNet dựng KHÔNG kho cấp phát CPU (so trực tiếp 26/09: giữ 10 983 → 464 MB, đầu ra trùng).
"""
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from retouch import background, mascara, nha_model  # noqa: E402


def _vao_ngau_nhien(sess) -> dict:
    rng = np.random.default_rng(7)
    ra = {}
    for i in sess.get_inputs():
        shape = [d if isinstance(d, int) and d > 0 else 768 for d in i.shape]
        ra[i.name] = rng.random(shape, dtype=np.float32)
    return ra


@pytest.mark.skipif(not mascara.MODEL.exists(), reason="chưa có model mi")
def test_mascara_nha_roi_nap_lai_trung_bit_va_khong_nha_khi_dang_muon():
    sess = mascara._session()
    assert sess is not None and mascara.loaded()
    vao = _vao_ngau_nhien(sess)
    a = sess.run(None, vao)[0]
    del sess                                             # tham chiếu cục bộ giữ phiên sống — footprint đo sai
    with nha_model.muon("mascara"):
        assert "mascara" not in [d["ten"] for d in nha_model.quet(0)], "nhả model mi giữa lượt đang mượn"
        assert mascara.loaded()
    ra = [d for d in nha_model.quet(0) if d["ten"] == "mascara"]
    assert ra and not mascara.loaded(), "Dọn RAM không nhả model mi đang rảnh"
    print("mascara footprint −", None if ra[0]["bytes"] is None else ra[0]["bytes"] // 2**20, "MB")
    b = mascara._session().run(None, vao)[0]
    assert np.array_equal(a, b), f"nạp lại model mi lệch max|Δ|={float(np.abs(a - b).max())}"


@pytest.mark.skipif(not background._DEPTH_MODEL.is_file(), reason="chưa có model chiều sâu")
def test_depth_nha_roi_nap_lai_trung_bit_va_khong_nha_khi_dang_muon():
    anh = np.random.default_rng(3).random((480, 640, 3), dtype=np.float32)
    background._DEPTH_CACHE.clear()
    a = background.depth_map(anh)
    assert a is not None and nha_model._SO["background"].loaded()
    with nha_model.muon("background"):
        assert "background" not in [d["ten"] for d in nha_model.quet(0)], "nhả model chiều sâu giữa lượt đang mượn"
    ra = [d for d in nha_model.quet(0) if d["ten"] == "background"]
    assert ra and background._depth_session is None, "Dọn RAM không nhả model chiều sâu đang rảnh"
    print("depth footprint −", None if ra[0]["bytes"] is None else ra[0]["bytes"] // 2**20, "MB")
    background._DEPTH_CACHE.clear()                      # không để ô đệm trả hộ — phải chạy model nạp lại
    b = background.depth_map(anh)
    assert b is not None and background._depth_session is not None
    assert np.array_equal(a, b), f"nạp lại model chiều sâu lệch max|Δ|={float(np.abs(a - b).max())}"


def test_birefnet_khong_kho_cap_phat():
    """Hợp đồng tuỳ chọn phiên (không chạy model): `subject._get` dựng với `enable_cpu_mem_arena = False`."""
    import ast
    import inspect
    from retouch import subject
    cay = ast.parse(inspect.getsource(subject._get))
    gan = [n for n in ast.walk(cay) if isinstance(n, ast.Assign)
           and any(ast.unparse(t) == "so.enable_cpu_mem_arena" for t in n.targets)]
    assert gan and ast.unparse(gan[0].value) == "False", "BiRefNet lại dựng với kho cấp phát CPU (giữ ~11 GB)"


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    raise SystemExit(pytest.main([__file__, "-q", "-s"]))
