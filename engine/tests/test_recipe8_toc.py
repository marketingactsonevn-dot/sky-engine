#!/usr/bin/env python3
"""
RECIPE 8 — forehead flyaway hair bridges gaps + deeper hairline corridor (Q2/Q3; `WS-RETOUCH-ANH.md` §4.5).

  A · ffhq_10544 (ca của sổ «Stray hair — nhánh tóc trán vỡ ở 2×»): resolution_iou bản 8 đạt 0,85/0,90; bản 7 giữ ĐÚNG số
      hỏng cũ 0,505/0,516 — đối chứng âm là chính lỗi đã biết, và nó khoá đường cũ không đổi một bit.
  B · Đường ranh chân tóc demo_train_40: bản 8 KHÔNG nhận thêm gì (mask 1× và 2× trùng bản 7). Đối chứng có răng: bỏ trần
      `FH_NOI_THIEU` ⇒ nhận một «sợi» chạy dọc mép khối tóc (lỗi thật của bản nối khe đầu tiên, đo 26/09).
  C · Pipeline rẽ theo bản công thức: bản 7 → analyzer `noi_khe=False`, cbdl `hanh_lang_sau=False`; bản 8 → True cả hai.
  D · `Session.warm` dựng sẵn phân tích của CẢ HAI bản ⇒ khung bản 8 đầu tiên (thanh tóc lạc bật) không dò tóc lại.
  E · Lượt dò hai bản một lần (`detect_hai_ban`, đường của warm) ra TỪNG BIT như dò riêng mỗi bản — ca có nhóm nối
      (ffhq_10544 khổ 2×), và bản 8 khác bản 7 ở đó (đối chứng dương).

Cách đo A/B y hệt `bench/retouch_contact_sheet._evaluate` (khổ 900, crop combined, cubic 2×, AREA về). Thiếu corpus ⇒ ĐỎ.
Chạy:  cd engine && .venv/bin/python -m pytest tests/test_recipe8_toc.py -q -s
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "bench"))

import retouch_contact_sheet as C  # noqa: E402
from retouch import analyzer, cbdl, core, landmarks, masks, pipeline, strayhair, tuning  # noqa: E402
from retouch.params import PIPELINE_VERSION_BAN_8, RetouchParams  # noqa: E402

MOT_MAT = ENGINE / "tests" / "fixtures" / "mat_pd.jpg"      # đã commit


def _hai_kho(entry_id: str, noi_khe: bool):
    """(mask 1×, mask 2× đưa về 1×) của head tóc con — đúng đường đo của contact sheet."""
    e = [x for x in C._entries(True) if x["id"] == entry_id]
    if not e:
        pytest.fail(f"thiếu ảnh corpus {entry_id} — tải: cd engine && .venv/bin/python bench/corpus/fetch.py", pytrace=False)
    image = C._load(C.CORPUS / e[0]["path"])
    t = tuning.EngineTuning()
    face = landmarks.detect(image, oval_points=t.oval_points)[0]
    _, sub, sub_face, mc = C._crop_parts(image, face, t, C._combined_params())
    lo = analyzer.analyze(mc.bgr, sub_face, t, mc, noi_khe=noi_khe).stray_hair
    high = cv2.resize(sub, (sub.shape[1] * 2, sub.shape[0] * 2), interpolation=cv2.INTER_CUBIC)
    hf = sub_face.scaled(2.0)
    hmc = masks.MaskCache(high, hf, t)
    hi = cv2.resize(analyzer.analyze(hmc.bgr, hf, t, hmc, noi_khe=noi_khe).stray_hair,
                    (sub.shape[1], sub.shape[0]), interpolation=cv2.INTER_AREA)
    return lo > 0.35, hi > 0.35


def test_a_noi_khe_dong_resolution_iou_ffhq_10544():
    a7, b7 = _hai_kho("ffhq_10544", False)
    a8, b8 = _hai_kho("ffhq_10544", True)
    i7 = (C._iou(a7, b7), C._iou_1px(a7, b7))
    i8 = (C._iou(a8, b8), C._iou_1px(a8, b8))
    print(f"\nffhq_10544 resolution_iou raw/1px — bản 7 {i7[0]:.4f}/{i7[1]:.4f} · bản 8 {i8[0]:.4f}/{i8[1]:.4f}")
    assert abs(i7[0] - 0.5045) < 2e-3 and abs(i7[1] - 0.5160) < 2e-3, i7     # đường cũ nguyên vẹn (lỗi đã biết)
    assert i8[0] >= 0.85 and i8[1] >= 0.90, i8
    assert not np.any(a7 & ~a8), "bản 8 bỏ mất pixel bản 7 đã vá ở khổ 1×"


def test_b_khong_an_duong_ranh_chan_toc(monkeypatch):
    a7, b7 = _hai_kho("studio_demo_train_40", False)
    a8, b8 = _hai_kho("studio_demo_train_40", True)
    assert np.array_equal(a7, a8) and np.array_equal(b7, b8), (int(a7.sum()), int(a8.sum()), int(b7.sum()), int(b8.sum()))
    monkeypatch.setattr(strayhair, "FH_NOI_THIEU", 1.0)                          # đối chứng: bỏ trần thân-thiếu-support
    a8x, _ = _hai_kho("studio_demo_train_40", True)
    assert int((a8x & ~a7).sum()) > 20, "đối chứng hỏng: không trần mà vẫn không nhận đường ranh — phép B không có răng"


def test_c_pipeline_re_theo_ban(monkeypatch):
    lv = core.to_float(cv2.imread(str(MOT_MAT)))
    ghi: list[tuple] = []
    that_a, that_c = analyzer.analyze, cbdl.smooth
    monkeypatch.setattr(analyzer, "analyze",
                        lambda *a, **k: (ghi.append(("a", k.get("noi_khe", False))), that_a(*a, **k))[1])
    monkeypatch.setattr(cbdl, "smooth",
                        lambda *a, **k: (ghi.append(("c", k.get("hanh_lang_sau", False))), that_c(*a, **k))[1])
    for v in (7, 8):
        ghi.clear()
        pipeline.apply(lv, RetouchParams.from_dict({"pipeline_version": v, "blemish": {"stray_hair": 60}, "skin": {
            "smooth_method": "cbdl", "freq_sep": 100, "cbdl_fine": 100, "cbdl_mid": 100, "cbdl_coarse": 100}}),
            detect_subject=False)
        assert ghi and {x[1] for x in ghi} == {v >= PIPELINE_VERSION_BAN_8}, (v, ghi)
        assert {x[0] for x in ghi} == {"a", "c"}, (v, ghi)


def test_d_warm_dung_san_ca_hai_ban(monkeypatch):
    s = pipeline.Session(str(MOT_MAT), 800).warm()
    for mc in s.caches:
        assert analyzer._CACHE_KEY in mc._cache and analyzer._CACHE_KEY_NOI_KHE in mc._cache
    dem = []
    that = strayhair._detect
    monkeypatch.setattr(strayhair, "_detect", lambda *a, **k: (dem.append(1), that(*a, **k))[1])
    for v in (7, 8):
        s.render(RetouchParams.from_dict({"pipeline_version": v, "blemish": {"stray_hair": 60}}), khong_dem=True)
    assert not dem, f"khung sau warm vẫn dò tóc lại {len(dem)} lần"
    # Đối chứng: phiên KHÔNG warm (MaskCache trắng) thì khung bản 8 phải dò.
    s2 = pipeline.Session(str(MOT_MAT), 800)
    s2.render(RetouchParams.from_dict({"pipeline_version": 8, "blemish": {"stray_hair": 60}}), khong_dem=True)
    assert dem, "đối chứng hỏng: phiên trắng mà không dò tóc — phép D không đếm được gì"


def test_e_hai_ban_mot_luot_trung_tung_ban():
    e = [x for x in C._entries(True) if x["id"] == "ffhq_10544"][0]
    image = C._load(C.CORPUS / e["path"])
    t = tuning.EngineTuning()
    face = landmarks.detect(image, oval_points=t.oval_points)[0]
    _, sub, sub_face, _ = C._crop_parts(image, face, t, C._combined_params())
    high = cv2.resize(sub, (sub.shape[1] * 2, sub.shape[0] * 2), interpolation=cv2.INTER_CUBIC)
    hf = sub_face.scaled(2.0)
    mc = masks.MaskCache(high, hf, t)
    ed = analyzer.analyze(mc.bgr, hf, t, mc).editable
    (h7, f7), (h8, f8) = strayhair.detect_hai_ban(mc.bgr, hf, ed, t, mc)
    d7, g7 = strayhair.detect(mc.bgr, hf, ed, t, mc)
    d8, g8 = strayhair.detect(mc.bgr, hf, ed, t, mc, noi_khe=True)
    assert np.array_equal(h7, d7) and len(f7) == len(g7), "dò hai bản: bản 7 lệch dò riêng"
    assert np.array_equal(h8, d8) and len(f8) == len(g8), "dò hai bản: bản 8 lệch dò riêng"
    assert not np.array_equal(h7, h8) and len(f8) > len(f7), "đối chứng: ca này phải có nhóm nối"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q", "-s", "-p", "no:cacheprovider"]))
