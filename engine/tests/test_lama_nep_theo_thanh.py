# -*- coding: utf-8 -*-
"""
LỚP LaMa CỦA GIẢM NẾP: CHỈ DỰNG KHI NÓ ĐỔI ĐƯỢC PIXEL, VÀ RAMP ĐỌC ĐÚNG CHỖ (19/09, phản biện lane CORE).

Người phản biện dựng lại được: chip «Nữ» của app (nếp trán 20 · mắt 25 · rãnh cười 25) trên một công thức
bản 2 — mỗi cú CHỐT màu vẫn về `lamaPending` và trả thêm 1–2 lượt suy luận LaMa của giảm nếp (18/18 cú
chốt trên 6/7 ảnh). Ô LaMa nếp băm nội dung mảnh cắt SAU màu nên đổi màu là đổi khoá. Nhưng đuôi `reduce`
nhân lớp ấy với `r = smoothstep((ratio − K0)/(1 − K0))`, và mọi thanh ≤ 50 cho `r ≡ 0` — tức lớp ấy vốn
bị vứt từng bit. Lý do nó vẫn RÒ pixel ở chip Nữ: tử số ramp đọc LỆCH HỘP khi thanh mắt > 0 (xem khối
«RAMP LaMa LỆCH HỘP» trong `wrinkle.reduce`). File này canh:

  ① CỔNG: bảng chân trị — năm chip chủ thể của app (đọc từ `types.ts`, không chép tay) đều ĐÓNG; thanh 50
     vẫn MỞ (đúng biên hợp đồng, `test_wrinkle_box` ca 10 đo lớp thật ở đó); mắt 100 một mình ĐÓNG.
  ② BẢN 2 (`lama_dung_cho=True`): cổng bật ≡ cổng tắt (ép dựng lớp LaMa như cũ) TỪNG BIT, trong khi cổng
     bật gọi model 0 lượt còn cổng tắt gọi > 0 lượt — đối chứng dương: ảnh CÓ ô LaMa để dựng, nên «trùng
     bit» không phải trùng của hai phép rỗng.
  ③ BẢN 2, thanh ≤ 50 kể cả thanh mắt > 0: trùng bit đường TẦN-SỐ — hợp đồng «≤ 50 thuần tần-số».
  ④ Đối chứng dương cổng MỞ: thanh 75 ⇒ model được gọi và ảnh KHÁC đường tần-số.
  ⑤ BẢN 1 (mặc định) KHÔNG bị đổi: không hỏi cổng (model vẫn được gọi ở chip Nữ) và chỗ lệch hộp vẫn còn
     (Δ > 0 so với tần-số) — ai sửa nó cho bản 1 là đổi pixel công thức đã lưu, phải xin Boss.
  ⑥ PIPELINE (ca của người phản biện): phiên bản 2 + chip Nữ, CHỐT màu ⇒ khung chốt không treo và 0 lượt
     suy luận nếp; tắt cổng trên cùng ảnh ⇒ treo + có suy luận nếp (đối chứng dương); khung lắng của hai
     chế độ trùng từng bit.
"""
from __future__ import annotations

import re
import sys
import threading
import traceback
from pathlib import Path

import numpy as np
import pytest

_ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_ENGINE))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from retouch import inpaint_lama, masks, nhip_keo, pipeline, wrinkle  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

from test_wrinkle_box import _anh_ranh, _fixture, _params  # noqa: E402

_KHO = _ENGINE.parent
_TYPES_TS = _KHO / "app" / "src" / "lib" / "types.ts"
#: Ảnh của ca ⑥ — FFHQ 00000 có ô LaMa nếp THẬT ở chip Nữ (đo 19/09: 2 lượt mỗi cú chốt màu trước sửa).
_ANH_PHIEN = _ENGINE / "bench" / "corpus" / "images" / "ffhq" / "00000.png"

#: `SUBJECT_PRESETS.female` của app — dùng cho ② ③ ⑤ ⑥ (① đọc thẳng từ types.ts).
_CHIP_NU = {"forehead": 20, "eye_wrinkles": 25, "smile_line_l": 25, "smile_line_r": 25}


class _DemLama:
    """Đếm lượt suy luận LaMa theo người gọi (nếp / mụn) — bọc `inpaint_lama.inpaint_voi`."""

    def __init__(self, monkeypatch):
        self.nep = 0
        self.mun = 0
        self._khoa = threading.Lock()
        goc = inpaint_lama.inpaint_voi

        def boc(*a, **k):
            st = "".join(traceback.format_stack(limit=16))
            with self._khoa:
                if "wrinkle.py" in st:
                    self.nep += 1
                elif "blemish.py" in st:
                    self.mun += 1
            return goc(*a, **k)

        monkeypatch.setattr(inpaint_lama, "inpaint_voi", boc)

    def dat_lai(self):
        self.nep = self.mun = 0


def _can_model():
    if not inpaint_lama.available():
        pytest.skip("máy không có model LaMa — ② ④ ⑤ ⑥ cần lượt suy luận THẬT để có đối chứng dương")


def _giam(img, face, t, vals, *, dung_cho, cong=True, lama=True, monkeypatch=None):
    if monkeypatch is not None:
        monkeypatch.setattr(wrinkle, "_CONG_LAMA_THEO_THANH", cong)
    # Ô memo cụm Q MỚI mỗi lượt + MaskCache mới: không lượt nào trúng ô / memo nội-dung của lượt trước.
    return wrinkle.reduce(img, face, _params(**vals).wrinkle, t, masks.MaskCache(img, face, t),
                          lama=lama, memo=wrinkle.tao_memo(), lama_dung_cho=dung_cho)


# ── ① CỔNG: BẢNG CHÂN TRỊ ──────────────────────────────────────────────────────────────────────────

def _chip_cua_app() -> dict[str, dict[str, float]]:
    """Khối `wrinkle: {…}` của từng chủ thể trong `SUBJECT_PRESETS` (app) — đọc file, không chép số."""
    src = _TYPES_TS.read_text(encoding="utf-8")
    khoi = src[src.index("export const SUBJECT_PRESETS"):src.index("export function presetFor")]
    ra: dict[str, dict[str, float]] = {}
    for m in re.finditer(r"\n  (\w+): \{(.*?)\n  \},", khoi, re.S):
        w = re.search(r"wrinkle: \{(.*?)\}", m.group(2), re.S)
        ra[m.group(1)] = ({k: float(v) for k, v in re.findall(r"(\w+): ([\d.]+)", w.group(1))}
                          if w else {})
    return ra


def test_cong_bang_chan_tri():
    assert wrinkle._LAMA_K0 == wrinkle._LAMA_A0 ** wrinkle._CONG_AMOUNT
    chip = _chip_cua_app()
    assert set(chip) == {"female", "male", "child", "elderly_female", "elderly_male"}, chip.keys()
    assert chip["female"] == {k: float(v) for k, v in _CHIP_NU.items()}
    for ten, vals in chip.items():
        assert not wrinkle.lama_co_tac_dung(_params(**vals).wrinkle), f"chip {ten} mở cổng: {vals}"
    mo = lambda **v: wrinkle.lama_co_tac_dung(_params(**v).wrinkle)  # noqa: E731
    assert mo(cheek=50.0), "thanh 50 phải MỞ — biên hợp đồng, lớp LaMa được dựng như cũ"
    assert mo(neck=51.0) and mo(forehead=100.0) and mo(marionette=75.0, eye_wrinkles=10.0)
    assert not mo(cheek=49.9999)
    assert not mo(eye_wrinkles=100.0), "thanh mắt bị cấm LaMa — một mình nó không được mở cổng"
    assert not mo()


# ── ② ③ BẢN 2: CỔNG TRÙNG BIT, ≤ 50 THUẦN TẦN-SỐ ──────────────────────────────────────────────────

@pytest.fixture(scope="module")
def _anh():
    bgr, face, t = _fixture(800)
    ranh, _zone = _anh_ranh(bgr, face, t)
    return bgr, ranh, face, t


@pytest.mark.parametrize("ten, anh, vals", [
    ("chip Nữ · BCPP", "bgr", _CHIP_NU),
    ("chip Nữ · rãnh", "ranh", _CHIP_NU),
    ("mắt 100 + da 40 · rãnh", "ranh", {"eye_wrinkles": 100, "cheek": 40, "smile_line_l": 40}),
    ("da 49 · rãnh", "ranh", {"cheek": 49, "marionette": 49, "forehead": 49}),
])
def test_ban2_cong_trung_bit_va_khong_suy_luan(_anh, monkeypatch, ten, anh, vals):
    _can_model()
    bgr, ranh, face, t = _anh
    img = bgr if anh == "bgr" else ranh
    dem = _DemLama(monkeypatch)
    co_cong = _giam(img, face, t, vals, dung_cho=True, cong=True, monkeypatch=monkeypatch)
    n_cong = dem.nep
    dem.dat_lai()
    ep_dung = _giam(img, face, t, vals, dung_cho=True, cong=False, monkeypatch=monkeypatch)
    n_ep = dem.nep
    tan_so = _giam(img, face, t, vals, dung_cho=True, lama=False, monkeypatch=monkeypatch)
    assert n_ep > 0, f"{ten}: tắt cổng mà không có ô LaMa nào — đối chứng dương rỗng, phép so vô nghĩa"
    assert n_cong == 0, f"{ten}: cổng đóng mà vẫn {n_cong} lượt suy luận"
    np.testing.assert_array_equal(co_cong, ep_dung,
                                  err_msg=f"{ten}: bỏ lớp LaMa đổi pixel — cổng sai (r không ≡ 0)")
    np.testing.assert_array_equal(co_cong, tan_so,
                                  err_msg=f"{ten}: bản 2 thanh ≤ 50 không thuần tần-số")


# ── ④ ĐỐI CHỨNG DƯƠNG: CỔNG MỞ ⇒ LỚP LaMa CÓ TÁC DỤNG ──────────────────────────────────────────────

def test_ban2_thanh_75_van_dung_lop_lama(_anh, monkeypatch):
    _can_model()
    _bgr, ranh, face, t = _anh
    dem = _DemLama(monkeypatch)
    vals = {"cheek": 75, "smile_line_l": 75, "smile_line_r": 75, "eye_wrinkles": 25}
    co = _giam(ranh, face, t, vals, dung_cho=True, monkeypatch=monkeypatch)
    assert dem.nep > 0, "thanh 75: cổng phải MỞ và gọi model"
    tan_so = _giam(ranh, face, t, vals, dung_cho=True, lama=False, monkeypatch=monkeypatch)
    assert float(np.abs(co - tan_so).max()) > 1.0 / 255.0, "thanh 75: lớp LaMa không đổi pixel nào"


# ── ⑤ BẢN 1: ĐUÔI ĐỌC ĐÚNG CHỖ — ≤ 50 THUẦN TẦN-SỐ Ở MỌI BẢN ────────────────────────────────────────
#
# CONTRACT: the box-offset ramp bug is fixed for EVERY `pipeline_version` — a recipe version only covers processing
# ORDER, and bug fixes apply to every version (`docs/WS-RETOUCH-ANH.md` §4.3). So on the Female chip (every slider
# ≤ 50, eye slider > 0) recipe 1 must be PURE frequency separation, bit for bit. (An earlier contract instead required
# recipe 1 to KEEP the old ramp offset.) Recipe 1 still BUILDS the LaMa layer (the `lama_co_tac_dung` shortcut only
# applies from recipe 2) — wasted work, but no pixel change. The check has teeth: with the bug still present in
# recipe 1 the quantity below measures > 0, so bringing the bug back turns this case red.

def test_ban1_duoi_dung_cho_thuan_tan_so(_anh, monkeypatch):
    _can_model()
    bgr, _ranh, face, t = _anh
    dem = _DemLama(monkeypatch)
    ban1 = _giam(bgr, face, t, _CHIP_NU, dung_cho=False, monkeypatch=monkeypatch)
    assert dem.nep > 0, "bản 1 không được hỏi cổng tối ưu — lớp LaMa vẫn dựng như bản 1.9"
    tan_so = _giam(bgr, face, t, _CHIP_NU, dung_cho=False, lama=False, monkeypatch=monkeypatch)
    lech = float(np.abs(ban1 - tan_so).max())
    assert lech == 0.0, (f"bản 1 rò LaMa ở mức ≤ 50 (max {lech:.4f}) — ramp LaMa lại đọc lệch hộp khi thanh mắt bật "
                         "(xem khối «CÙNG KHUNG VỚI wsub» trong wrinkle.reduce)")


# ── ⑥ PIPELINE: CA CỦA NGƯỜI PHẢN BIỆN ──────────────────────────────────────────────────────────────

def _cong_thuc(ban: int, exposure: float) -> RetouchParams:
    return RetouchParams.from_dict({
        "subject": "female", "pipeline_version": ban,
        "color": {"exposure": exposure, "temperature": 8.0, "contrast": 10.0},
        "blemish": {"blemish_amount": 55, "reduce_shine": 30, "dark_circles": 35, "eye_bags": 25},
        "wrinkle": dict(_CHIP_NU),
        "skin": {"freq_sep": 45, "even": 40, "sculpt": 25, "skin_softening": 20},
        "tone": {"unify_face": 40, "radiance": 15},
    })


def _chot(s: "pipeline.Session", p: RetouchParams) -> tuple[np.ndarray, bool]:
    """Một cú CHỐT như app (`chot=True` mở cổng lặng của trạm nền). Trả (khung, treo?)."""
    wrinkle.clear_lama_pending()
    nhip_keo.dat_chot(True)
    try:
        a = s.render(p)
    finally:
        nhip_keo.dat_chot(False)
    return a, wrinkle.lama_pending()


def _lang(s: "pipeline.Session", p: RetouchParams) -> np.ndarray:
    for _ in range(16):
        moc = wrinkle.lama_moc()
        a, treo = _chot(s, p)
        if not treo:
            return a
        wrinkle.cho_lama_moc(moc, 25.0)
    pytest.fail("khung còn treo LaMa sau 16 lượt chờ — trạm nền không lắng")


def _mot_luot(monkeypatch, dem: _DemLama, cong: bool):
    monkeypatch.setattr(wrinkle, "_CONG_LAMA_THEO_THANH", cong)
    s = pipeline.Session(str(_ANH_PHIEN))
    if not s.faces:
        pytest.skip("ảnh kiểm không dò ra mặt")
    _lang(s, _cong_thuc(2, 0.2))                      # mở ảnh + ấm (mụn trước màu vá xong ở đây)
    ket = []
    for exp in (0.35, 0.1):                           # hai cú chốt màu (n = 2)
        dem.dat_lai()
        moc = wrinkle.lama_moc()
        _a, treo = _chot(s, _cong_thuc(2, exp))
        if treo:
            wrinkle.cho_lama_moc(moc, 25.0)
        lang = _lang(s, _cong_thuc(2, exp))
        ket.append((treo, dem.nep, dem.mun, lang))
    return ket


def test_pipeline_ban2_chip_nu_chot_mau_khong_treo(monkeypatch):
    _can_model()
    if not _ANH_PHIEN.exists():
        pytest.skip(f"thiếu ảnh kiểm {_ANH_PHIEN}")
    dem = _DemLama(monkeypatch)
    sau = _mot_luot(monkeypatch, dem, cong=True)
    truoc = _mot_luot(monkeypatch, dem, cong=False)
    # Đối chứng dương: tắt cổng thì ảnh này CÓ treo và CÓ suy luận nếp sau mỗi cú chốt màu.
    assert all(t for t, *_ in truoc) and all(n > 0 for _t, n, *_ in truoc), \
        f"tắt cổng mà không treo / không suy luận nếp — ảnh kiểm không chạm nhánh: {[x[:3] for x in truoc]}"
    for (treo, nep, mun, lang), (_t0, _n0, _m0, lang0) in zip(sau, truoc):
        assert not treo, "bản 2 + chip Nữ: khung CHỐT màu vẫn lamaPending"
        assert nep == 0 and mun == 0, f"bản 2 + chip Nữ: chốt màu vẫn {nep} lượt LaMa nếp, {mun} lượt mụn"
        np.testing.assert_array_equal(lang, lang0, err_msg="khung lắng khác nhau giữa cổng bật/tắt")


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
