# -*- coding: utf-8 -*-
"""
CORE-01 · R2 (18/09 tối) — THƯỚC ĐO KẸP CỦA LỚP LUT KÉO ĐẾM CÁI GÌ.

Luật đủ-điều-kiện của lớp LUT (`app/src/lib/lutKeo.ts` · `KEP_TRAN`) phải đọc phần khung cháy VÌ
CÔNG THỨC MÀU, không phải tỉ lệ kẹp tuyệt đối. Lý do là cơ chế: ở pixel B′ đã 1,0 sẵn (nền trời
trắng, áo trắng — ảnh thật đo được 12–48 %), đường LUT và đường khung nét cùng tính từ một giá trị
1,0 nên ra gần như nhau; chỉ pixel do chính công thức đẩy lên trần mới làm hai đường rẽ nhau.

The first version of this door counted ABSOLUTE clipping and so turned the LUT path off on three of
eight real photos with Boss's recipe, while the recipe itself clipped only 0.13–0.90 %. The four
cases below lock exactly that down.

  1. nền cháy SẴN, màu không đẩy thêm pixel nào ⇒ kepMoi = 0 dù kẹp tuyệt đối rất cao;
  2. màu đẩy một vùng chưa cháy lên trần ⇒ kepMoi đếm ĐÚNG vùng ấy;
  3. đường render thật: `meta.kepMoi` ≪ `meta.kep` trên khung nền trắng, và chỉ ở khung NÉT (khung
     tương tác không khai);
  4. lượt TRÚNG Ô ĐỆM (bước màu không chạy) vẫn khai đúng số của công thức ấy, không tụt về 0.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest

_ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_ENGINE))

from retouch import pipeline  # noqa: E402


def _khung(gia_tri: float, h: int = 64, w: int = 64) -> np.ndarray:
    return np.full((h, w, 3), gia_tri, np.float32)


def test_chay_san_khong_tinh_la_kep_do_cong_thuc():
    """Nửa khung đã 1,0 TRƯỚC bước màu và vẫn 1,0 sau ⇒ công thức không cướp đi thông tin nào."""
    truoc = _khung(0.30)
    truoc[:32] = 1.0
    sau = truoc.copy()
    sau[32:] = 0.45                                  # màu chỉ nâng phần chưa cháy, chưa tới trần
    assert pipeline._ti_le_kep(sau) == pytest.approx(0.5, abs=0.02), "kẹp tuyệt đối vẫn phải thấy nửa khung"
    assert pipeline._ti_le_kep_moi(truoc, sau) == 0.0


def test_dem_dung_vung_mau_vua_day_len_tran():
    """Một phần tư khung bị công thức đẩy từ 0,60 lên 1,0 ⇒ đó mới là phần Δf không dựng lại được."""
    truoc = _khung(0.60)
    truoc[:32] = 1.0                                 # nền cháy sẵn — KHÔNG được tính
    sau = truoc.copy()
    sau[32:48] = 1.0                                 # 1/4 khung: mới cháy
    assert pipeline._ti_le_kep(sau) == pytest.approx(0.75, abs=0.02)
    assert pipeline._ti_le_kep_moi(truoc, sau) == pytest.approx(0.25, abs=0.02)


def test_hai_ve_lech_kho_thi_khong_doan_bua():
    """Phòng thủ: khổ lệch (không xảy ra trên đường thật) ⇒ rơi về tuyệt đối, không ném, không đoán."""
    assert pipeline._ti_le_kep_moi(_khung(0.0, 32, 32), _khung(1.0, 64, 64)) == 1.0


class _PhienGia:
    """Phiên tối thiểu cho `_render_preview_than`, có `render` dựng khung theo kịch bản."""

    def __init__(self, khung: np.ndarray, kep_mau: "dict | None" = None, trung_o: bool = False):
        self.meta = {"width": khung.shape[1], "height": khung.shape[0], "scale": 1.0}
        self.faces = []
        self._portrait = type("O", (), {"hits": 0})()
        self._geom = type("O", (), {"hits": 0})()
        self._kep_mau = kep_mau if kep_mau is not None else {}
        self._khung = khung
        self._trung_o = trung_o

    def render(self, p, skip_crop=False, khong_dem=False):
        # Trúng ô đệm = `apply` không chạy tới bước màu ⇒ TLS giữ nguyên `None`. Trật ô = có đo.
        pipeline._KEP_TLS.moi = None if self._trung_o else 0.25
        return self._khung

    def ma_jpeg(self, khung, quality=88):
        return b"JPG"


def test_meta_khai_ca_hai_so_va_chung_khac_nhau(monkeypatch):
    """Khung nền trắng: `kep` tuyệt đối cao, `kepMoi` là cái app dùng làm cửa — hai số, hai vai."""
    khung = _khung(0.30)
    khung[:48] = 1.0                                 # 3/4 khung cháy sẵn
    monkeypatch.setattr(pipeline, "session_for", lambda *a, **k: _PhienGia(khung))
    _, meta = pipeline.render_preview("/khong/can.jpg", {})
    assert meta["kep"] == pytest.approx(0.75, abs=0.02)
    assert meta["kepMoi"] == pytest.approx(0.25, abs=0.001)


def test_khung_tuong_tac_khong_khai_so_nao(monkeypatch):
    """Khung TƯƠNG TÁC (khung tạm của cú kéo) không bao giờ là nền của lớp LUT ⇒ không khai, app
    không chặn mù theo nó. Đối chứng: cùng khung cháy trọn đi đường NÉT thì có khai."""
    khung = _khung(1.0)
    monkeypatch.setattr(pipeline, "render_tuong_tac",
                        lambda *a, **k: (khung, _PhienGia(khung), False))
    _, meta = pipeline.render_preview("/khong/can.jpg", {}, max_size=1600, tuong_tac=600)
    assert meta["tuongTac"] == 64, "đường thử không đi khung tương tác"
    assert "kep" not in meta and "kepMoi" not in meta

    monkeypatch.setattr(pipeline, "session_for", lambda *a, **k: _PhienGia(khung))
    _, meta = pipeline.render_preview("/khong/can.jpg", {})
    assert meta["kep"] == pytest.approx(1.0)


def test_trung_o_dem_tra_lai_so_cu_cua_dung_cong_thuc_ay(monkeypatch):
    """Trúng ô đệm ⇒ bước màu không chạy. Khai 0 ở đấy là nói dối theo hướng NGUY HIỂM (khung cháy
    vì công thức vẫn được đường LUT nhận), nên phải tra lại sổ theo khoá `DOAN_PORTRAIT`."""
    from retouch.params import RetouchParams

    khoa = pipeline.khoa_doan(pipeline.DOAN_PORTRAIT, RetouchParams())
    ph = _PhienGia(_khung(0.30), kep_mau={khoa: 0.031}, trung_o=True)
    monkeypatch.setattr(pipeline, "session_for", lambda *a, **k: ph)
    _, meta = pipeline.render_preview("/khong/can.jpg", {})
    assert meta["kepMoi"] == pytest.approx(0.031)

    # …và khi phiên CHƯA có số cũ nào thì thà im: app giữ hành vi trước 18/09 thay vì chặn mù.
    ph2 = _PhienGia(_khung(0.30), kep_mau={}, trung_o=True)
    monkeypatch.setattr(pipeline, "session_for", lambda *a, **k: ph2)
    _, meta2 = pipeline.render_preview("/khong/can.jpg", {})
    assert "kepMoi" not in meta2 and "kep" in meta2


def test_do_xong_thi_ghi_vao_so_cua_phien(monkeypatch):
    """Lượt TRẬT ô ghi số vào sổ — đó là thứ lượt trúng ô kế tiếp đọc lại."""
    ph = _PhienGia(_khung(0.30))
    monkeypatch.setattr(pipeline, "session_for", lambda *a, **k: ph)
    pipeline.render_preview("/khong/can.jpg", {})
    assert list(ph._kep_mau.values()) == [0.25]


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
