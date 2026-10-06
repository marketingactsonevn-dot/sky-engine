#!/usr/bin/env python3
"""
RECIPE 7 — NÂNG CÓ KIỂM SOÁT (TAY-A20, 26/09 — `WS-RETOUCH-ANH.md` §4.4). Bốn lời hứa:

  A · VIBRANCE Lab CHỈ BẬT KHI SO SÁNH TẬP TRUNG ĐẠT (`so_sanh_vibrance_lab.py`, K1–K3 chốt trước khi đo). Phép có
      răng: ba đối chứng hỏng cố ý phải trượt ĐÚNG luật của chúng (K1 · K2 · K3). Hôm nay «mới» trượt K3 ⇒ màu của
      công thức 7 phải TRÙNG BIT công thức 6 (Lab tắt). Ngày ai bật Lab cho một recipe mà so sánh chưa đạt ⇒ đỏ.
  B · HAI MẶC ĐỊNH GIỮ NGUYÊN: «Bảo vệ da & đỏ» = 0 (người dùng tự bật), đường cong «Chuẩn» — engine lẫn TEMPLATE app.
  C · LUẬT MẶT «SẮP TRƯỚC, CẮT SAU» (công thức ≥ 7): ảnh ghép 6 mặt FFHQ — luật cũ bỏ mặt IPD LỚN NHẤT (đối chứng
      dương: ảnh thật sự chạm lỗi), luật 7 giữ đúng 4 mặt lớn nhất; hạ trần dò rộng về 4 ⇒ lỗi quay lại (đối chứng
      của cơ chế). Ảnh một mặt: hai luật TRÙNG BIT. Hai đường (apply trần · phiên `giai_ma` BAN7) cùng luật.
  D · RECIPES 1–6 DO NOT CHANGE A SINGLE DOOR: empty decode mode, old face rule. (Output hashes before/after the
      change matched on three paths × three photos.)

Chạy:  cd app && npm run check:phienban   (hoặc  cd engine && .venv/bin/python -m pytest tests/test_recipe7.py -q)
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "tests"))

from retouch import core, giai_ma_sau, landmarks, pipeline  # noqa: E402
from retouch.params import (PIPELINE_VERSION_CURRENT, PIPELINE_VERSION_MAT_LON_RAW_SAU, ColorParams,  # noqa: E402
                            CurveParams, RetouchParams)

KHO = ENGINE.parent
FFHQ = ENGINE / "bench" / "corpus" / "images" / "ffhq"
GHEP = ("00000.png", "00293.png", "00586.png", "00879.png", "01172.png", "01464.png")
JPG = KHO / "Demo/Ảnh Raw demo/demo_train_19.JPG"
MOT_MAT = ENGINE / "tests" / "fixtures" / "mat_pd.jpg"      # đã commit (TAY-C9) — phép một mặt không cần corpus


@pytest.fixture
def _ffhq():
    """Corpus FFHQ bị gitignore. Review 26/09: `skipif` làm check:phienban XANH trên máy sạch mà luật mặt chưa được
    kiểm ⇒ thiếu ảnh là ĐỎ, kèm cách lấy."""
    thieu = [t for t in GHEP if not (FFHQ / t).exists()]
    if thieu:
        pytest.fail(f"thiếu corpus FFHQ {thieu} — tải: cd engine && .venv/bin/python bench/corpus/fetch.py", pytrace=False)


_can_ffhq = pytest.mark.usefixtures("_ffhq")


def _ghep_sau_mat() -> np.ndarray:
    """3×2 ô 512 — cùng ảnh ghép với `test_landmarks_khoa_so_mat` (trần 4 bỏ mặt IPD 131,9, lớn nhất)."""
    hang = [np.hstack([cv2.resize(cv2.imread(str(FFHQ / GHEP[r * 3 + c])), (512, 512),
                                  interpolation=cv2.INTER_AREA) for c in range(3)]) for r in range(2)]
    return np.vstack(hang)


def _lech(a: list, b: list) -> float:
    assert len(a) == len(b)
    return max((float(np.abs(x.pts3 - y.pts3).max()) for x, y in zip(a, b)), default=0.0)


# ── A · Vibrance Lab ────────────────────────────────────────────────────────────────────────────────

@pytest.mark.skipif(not JPG.exists(), reason="thiếu Demo/")
def test_so_sanh_vibrance_lab_co_rang_va_cong_bat():
    import so_sanh_vibrance_lab as S
    tong, _ = S.chay()
    kq = {k: S.dat(tong, k) for k in tong}
    print("\n  " + "\n  ".join(f"{k:8s} da ΔC* {v['da_dC']:.2f} · |Δh*| {v['da_dh']:.2f}° · ấm ΔC* {v['am_dC']:.2f}"
                                f"  {kq[k]}" for k, v in tong.items()))
    assert all(kq["cu"].values()), "thước cũ so với chính nó phải đạt — phép so hỏng"
    assert not kq["hong_da"]["K1"], "bỏ chừa da mà K1 vẫn đạt — K1 không có răng"
    assert not kq["hong_sac"]["K2"], "sắc da trôi mạnh mà K2 vẫn đạt — K2 không có răng"
    assert not kq["hong_am"]["K3"], "ghìm màu ấm ngoài da mà K3 vẫn đạt — K3 không có răng"
    if not all(kq["moi"].values()):
        # Cổng TAY-A20 (a): so sánh trượt ⇒ recipe 7 không được bật Lab — màu bản 7 trùng bit bản 6.
        anh = core.to_float(cv2.resize(cv2.imread(str(JPG)), (480, 320), interpolation=cv2.INTER_AREA))
        ct = {"color": {"vibrance": 50.0, "saturation": 10.0}}
        r6 = pipeline.apply(anh, RetouchParams.from_dict({**ct, "pipeline_version": 6}), faces=[], detect_subject=False)
        r7 = pipeline.apply(anh, RetouchParams.from_dict({**ct, "pipeline_version": 7}), faces=[], detect_subject=False)
        assert np.array_equal(r6, r7), "so sánh Vibrance Lab TRƯỢT mà màu công thức 7 khác công thức 6"


# ── B · hai mặc định ───────────────────────────────────────────────────────────────────────────────

def test_hai_mac_dinh_giu_nguyen():
    assert ColorParams().saturation_skin_protect == 0.0
    assert CurveParams().mode == "standard"
    src = (KHO / "app/src/lib/types.ts").read_text(encoding="utf-8")
    tpl = src[src.index("const TEMPLATE: RetouchParams = {"):]
    tpl = tpl[:tpl.index("\n};")]
    assert re.search(r"\n    saturation_skin_protect: 0,\n", tpl), "TEMPLATE: «Bảo vệ da & đỏ» phải mặc định 0"
    assert "mode: 'standard'," in tpl[tpl.index("  curve: {"):], "TEMPLATE: đường cong phải mặc định «Chuẩn»"
    assert PIPELINE_VERSION_CURRENT >= PIPELINE_VERSION_MAT_LON_RAW_SAU == 7   # bản 8 (26–27/09) giữ hai mặc định này


# ── C · luật mặt ───────────────────────────────────────────────────────────────────────────────────

@_can_ffhq
def test_sap_truoc_cat_giu_mat_lon_nhat(monkeypatch):
    lv = core.to_float(_ghep_sau_mat())
    tat_ca = landmarks.detect(lv, max_faces=landmarks.SO_MAT_DO_RONG)
    cu = landmarks.detect(lv)
    moi = landmarks.detect(lv, sap_truoc_cat=True)
    lon = [round(f.ipd, 1) for f in tat_ca]
    print(f"\n  IPD mọi mặt {lon} · luật cũ {[round(f.ipd, 1) for f in cu]} · luật 7 {[round(f.ipd, 1) for f in moi]}")
    assert len(tat_ca) > 4 and len(cu) == len(moi) == 4
    # Đối chứng dương: ảnh này THẬT SỰ chạm lỗi — luật cũ thiếu mặt lớn nhất.
    assert max(f.ipd for f in cu) < tat_ca[0].ipd
    assert [f.ipd for f in moi] == [f.ipd for f in tat_ca[:4]]
    assert _lech(moi, tat_ca[:4]) == 0.0
    # Đối chứng cơ chế: trần dò rộng hạ về 4 ⇒ mặt lớn nhất lại rơi.
    monkeypatch.setattr(landmarks, "SO_MAT_DO_RONG", 4)
    assert max(f.ipd for f in landmarks.detect(lv, sap_truoc_cat=True)) < tat_ca[0].ipd


@_can_ffhq
def test_neo_mat_cat_khung_theo_mat_lon_nhat():
    """Bám mắt / Bám chủ thể (`geometry.face_anchor`) neo vào mặt lớn nhất THẬT ở công thức 7 — luật cũ neo vào mặt
    lớn nhất trong 4 mặt MediaPipe chọn (đối chứng dương: hai neo rơi vào hai ô khác nhau của ảnh ghép)."""
    from retouch import geometry
    lv = core.to_float(_ghep_sau_mat())
    lon = landmarks.detect(lv, max_faces=landmarks.SO_MAT_DO_RONG)[0]
    giua = (lon.eye_l + lon.eye_r) / 2.0
    o_lon = (int(giua[0] // 512), int(giua[1] // 512))
    o = lambda a: (int(a.cx * 3), int(a.cy * 2))  # noqa: E731
    a6, a7 = geometry.face_anchor(lv), geometry.face_anchor(lv, sap_truoc_cat=True)
    assert a6.found and a7.found
    assert o(a7) == o_lon and o(a6) != o_lon, (o(a6), o(a7), o_lon)


def test_anh_mot_mat_hai_luat_trung_bit():
    mot = core.to_float(cv2.imread(str(MOT_MAT)))
    a, b = landmarks.detect(mot), landmarks.detect(mot, sap_truoc_cat=True)
    assert len(a) == len(b) == 1 and _lech(a, b) == 0.0
    assert np.array_equal(a[0].pose, b[0].pose)


@_can_ffhq
def test_hai_duong_cung_luat(tmp_path):
    anh = tmp_path / "sau_mat.jpg"          # .jpg ⇒ BAN7 (PNG đi SAU16 — cũng luật mới)
    assert cv2.imwrite(str(anh), _ghep_sau_mat())
    import unittest.mock as m
    t = pipeline._tuning()
    # Phiên: `giai_ma` của công thức — 6 ⇒ rỗng (luật cũ), 7 ⇒ BAN7 (luật mới); hai khoá `_FACES` riêng.
    assert giai_ma_sau.che_do_giai_ma(anh, {"pipeline_version": 6}) == ""
    assert giai_ma_sau.che_do_giai_ma(anh, {"pipeline_version": 7}) == giai_ma_sau.BAN7
    pipeline.drop_sessions()
    try:
        s6 = pipeline.session_for(anh, 1600)
        s6.unpin()
        s7 = pipeline.session_for(anh, 1600, giai_ma=giai_ma_sau.BAN7)
        s7.unpin()
        base, _ = pipeline._load(anh, pipeline.FACE_DETECT_PX)
        assert s6 is not s7 and np.array_equal(s6.bgr, s7.bgr)
        assert _lech(s6.faces, [f.scaled(max(s6.bgr.shape[:2]) / max(base.shape[:2]))
                                for f in landmarks.detect(base, oval_points=t.oval_points)]) == 0.0
        assert max(f.ipd for f in s7.faces) > max(f.ipd for f in s6.faces)
        assert _lech(s7.faces, pipeline.faces_at(anh, max(s7.bgr.shape[:2]), t, sap_truoc_cat=True)) == 0.0
        assert pipeline.faces_if_cached(anh, 1600) is not None
        # Neo cắt khung của phiên (lười) hỏi đúng luật của phiên — ghi đối số rồi trả hàm thật.
        from retouch import geometry
        luat, that = [], geometry.face_anchor
        with m.patch.object(geometry, "face_anchor",
                            lambda b, **k: (luat.append(k.get("sap_truoc_cat", False)), that(b, **k))[1]):
            s6.anchor, s7.anchor
        assert luat == [False, True], luat
    finally:
        pipeline.drop_sessions()
    # `apply` trần (dò trong apply): bản 7 dò theo luật mới, bản 6 theo luật cũ.
    lv = core.to_float(_ghep_sau_mat())
    thay = {}
    thu = landmarks.detect

    def ghi(*a, **k):
        thay[k.get("sap_truoc_cat", False)] = True
        return thu(*a, **k)

    with m.patch.object(landmarks, "detect", ghi):
        for v in (6, 7):
            pipeline.apply(lv, RetouchParams.from_dict({"pipeline_version": v, "skin": {"freq_sep": 20}}),
                           detect_subject=False)
    assert thay == {False: True, True: True}


def test_hai_route_phu_di_cua_phien_cua_cong_thuc(monkeypatch):
    """`/tone/bands` và `/icc/proof` dựng trên phiên CỦA công thức (trước 26/09 hai route gọi `session_for` trần ⇒
    RAW bản 7 xem thử in trên tấm nền 8-bit cũ). Bắt đối số `session_for` rồi dừng — không giải mã gì."""
    from retouch import icc_dich, tong_cuc_bo

    class _Dung(Exception):
        pass

    bat = []

    def gia(path, max_size=None, **kw):
        bat.append(kw.get("giai_ma", ""))
        raise _Dung

    monkeypatch.setattr(pipeline, "session_for", gia)
    monkeypatch.setattr(icc_dich, "doc_ho_so", lambda _p: None)
    for v in (6, 7):
        with pytest.raises(_Dung):
            tong_cuc_bo.ban_do_overlay("/x/a.CR3", {"pipeline_version": v}, 640)
        with pytest.raises(_Dung):
            icc_dich.xem_thu_file("/x/a.CR3", {"pipeline_version": v}, 640, "/x/h.icc")
    assert bat == ["", "", giai_ma_sau.RAW_VAI, giai_ma_sau.RAW_VAI], bat


# ── D · công thức 1–6 không đổi cửa ─────────────────────────────────────────────────────────────────

def test_cong_thuc_cu_khong_doi_cua():
    for v in range(1, 7):
        for duoi in (".jpg", ".png", ".CR3"):
            assert giai_ma_sau.che_do_giai_ma(f"/x/a{duoi}", {"pipeline_version": v}) == giai_ma_sau.CU
    assert landmarks.detect.__kwdefaults__["sap_truoc_cat"] is False, "luật mặt mặc định phải là luật cũ"
    assert landmarks.detect.__defaults__[-1] == 4, "trần mặt của pipeline (`check:bodomat` đọc số này) phải giữ 4"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q", "-s", "-p", "no:cacheprovider"]))


def test_bao_ve_chan_toc_chi_tu_ban_7():
    """«Đa tầng» mức cực: `pipeline` bật `bao_ve_chan_toc` đúng khi công thức ≥ 7; công thức 6 giữ đường cũ.
    Ghi đối số rồi gọi hàm thật — gỡ cổng `>= 7` trong `pipeline` (hoặc bật cho mọi bản) ⇒ đỏ."""
    import unittest.mock as m
    from retouch import cbdl
    lv = core.to_float(cv2.imread(str(MOT_MAT)))
    co, that = [], cbdl.smooth
    with m.patch.object(cbdl, "smooth", lambda *a, **k: (co.append(k.get("bao_ve_chan_toc", False)), that(*a, **k))[1]):
        for v in (6, 7):
            pipeline.apply(lv, RetouchParams.from_dict({"pipeline_version": v, "skin": {
                "smooth_method": "cbdl", "freq_sep": 100, "cbdl_fine": 100, "cbdl_mid": 100, "cbdl_coarse": 100}}),
                detect_subject=False)
    assert co == [False, True], co


def test_hop_nang_cap_ke_chan_toc():
    """Tooltip «Nâng cấp» kể cả thay đổi chân tóc ở trên (review 26/09: câu viết từ K7, trước khi cổng nối vào bản 7)."""
    manh = (KHO / "app/src/lib/i18n.retouch.ts").read_text(encoding="utf-8")
    en, vi = manh[manh.index("'Saved edits keep their original processing."):].split("\n")[:2]
    assert "Multi-scale" in en and "hairline" in en and "«Đa tầng»" in vi and "chân tóc" in vi, (en, vi)
