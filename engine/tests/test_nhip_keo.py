"""Cờ khung CHỐT cho cổng lặng của hai trạm LaMa nền (17/09, R5) — `retouch/nhip_keo.py`."""
import threading
import time

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # `python tests/<file>` chỉ nạp tests/ — thiếu dòng này là ModuleNotFoundError: retouch

from retouch import blemish, nhip_keo, wrinkle


def test_mac_dinh_la_khung_keo_va_co_song_theo_luong():
    nhip_keo.dat_chot(False)
    assert nhip_keo.dang_chot() is False
    nhip_keo.dat_chot(True)
    thay = []
    t = threading.Thread(target=lambda: thay.append(nhip_keo.dang_chot()))
    t.start(); t.join()
    assert nhip_keo.dang_chot() is True and thay == [False]      # luồng khác không thấy cờ của luồng này
    nhip_keo.dat_chot(False)


def test_khung_chot_mo_cong_lang_ngay_con_khung_keo_giu_nguyen_1_5_s():
    now = time.monotonic()
    for yen in (wrinkle._LAMA_NEN_YEN_S, blemish._LAMA_NEN_YEN_S):
        nhip_keo.dat_chot(False)
        assert yen - (now - nhip_keo.moc_lang(now, yen)) == yen       # khung KÉO: worker còn phải chờ đủ `yen`
        nhip_keo.dat_chot(True)
        assert yen - (now - nhip_keo.moc_lang(now, yen)) <= 0.0       # khung CHỐT: phép so của worker ra ≤ 0 ⇒ nhấc job ngay
    nhip_keo.dat_chot(False)


def test_render_preview_ha_co_khi_xong_ke_ca_khi_nem():
    from retouch.pipeline import render_preview
    try:
        render_preview("/khong/ton/tai.jpg", {}, max_size=400, chot=True)
    except Exception:
        pass
    assert nhip_keo.dang_chot() is False


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
