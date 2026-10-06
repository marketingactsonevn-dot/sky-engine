"""
Khung CHỐT TRÚNG ô đệm «đang treo» phải MỞ cổng lặng của hai trạm LaMa nền (17/09, review vòng hai của R5).

Ca thật: người dùng dừng tay > SETTLE_MS (app bắn khung «đanh lại» `chot=False` — trượt memo, đóng dấu
`doi_ts = bây giờ`), rồi BUÔNG mà không nhích: `commit` mang ĐÚNG công thức ấy trúng ô đệm pending, wrinkle/
blemish không đi qua `moc_lang` ⇒ cổng vẫn đóng 1,5 s. `render_preview` phải tự lùi `doi_ts` ở ca ấy.
Test không chạy LaMa: nó vá thân hàm render để trả đúng cái meta cần, và chỉ canh DẤU của hai trạm.
"""
import time

import pytest

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # `python tests/<file>` chỉ nạp tests/ — thiếu dòng này là ModuleNotFoundError: retouch

from retouch import blemish, pipeline, wrinkle


@pytest.fixture
def dau_tram():
    cu = (wrinkle._TRAM.doi_ts, blemish._TRAM.doi_ts)
    yield
    wrinkle._TRAM.doi_ts, blemish._TRAM.doi_ts = cu


def _gia_than(meta):
    def than(path, params, max_size, skip_crop, t0, **_):   # `**_`: hai cờ CORE-01 (khong_dem/hoi_lama) đi bằng tên
        return b"jpg", dict(meta)
    return than


@pytest.mark.parametrize("chot, pending, mo", [
    (True, True, True),      # chốt + còn nợ LaMa ⇒ mở cổng
    (False, True, False),    # khung kéo / «đanh lại» / poll ⇒ KHÔNG mở (đối chứng: cờ chot mới là thứ quyết định)
    (True, False, False),    # chốt mà không nợ gì ⇒ không đụng dấu
])
def test_chot_trung_o_treo_mo_cong_lang(monkeypatch, dau_tram, chot, pending, mo):
    bay_gio = time.monotonic()
    wrinkle._TRAM.doi_ts = bay_gio
    blemish._TRAM.doi_ts = bay_gio
    monkeypatch.setattr(pipeline, "_render_preview_than", _gia_than({"lamaPending": pending}))
    jpg, meta = pipeline.render_preview("/khong/can.jpg", {}, chot=chot)
    assert jpg == b"jpg" and meta["lamaPending"] is pending
    for tram, yen in ((wrinkle._TRAM, wrinkle._LAMA_NEN_YEN_S), (blemish._TRAM, blemish._LAMA_NEN_YEN_S)):
        con_cho = yen - (time.monotonic() - tram.doi_ts)
        if mo:
            assert con_cho <= 0, f"cổng còn đóng {con_cho:.2f} s sau khung chốt trúng ô treo"
        else:
            assert con_cho > 1.0, f"cổng bị mở oan (còn {con_cho:.2f} s) — chot={chot} pending={pending}"


def test_khong_bao_gio_day_dau_ve_phia_sau(monkeypatch, dau_tram):
    """Dấu đã CŨ hơn mốc mở (cổng vốn đã mở) thì giữ nguyên — `min`, không ghi đè."""
    cu = time.monotonic() - 60.0
    wrinkle._TRAM.doi_ts = cu
    blemish._TRAM.doi_ts = cu
    monkeypatch.setattr(pipeline, "_render_preview_than", _gia_than({"lamaPending": True}))
    pipeline.render_preview("/khong/can.jpg", {}, chot=True)
    assert wrinkle._TRAM.doi_ts == cu and blemish._TRAM.doi_ts == cu


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
