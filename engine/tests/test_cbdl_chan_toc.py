#!/usr/bin/env python3
"""
BẢO VỆ CHÂN TÓC CỦA «ĐA TẦNG» Ở MỨC CỰC — `cbdl.smooth(bao_ve_chan_toc=True)` (chốt 26/09, sổ «Mịn da Đa tầng mức
cực làm cứng chân tóc»; khối chú thích cùng tên trong `retouch/cbdl.py`).

    1  Cờ bật + mức mặc định/vừa (mọi khúc freq_sep·cbdl_* ≤ 0,7, gồm cả mép 0,7) ⇒ TRÙNG BIT cờ tắt.
    2  Cờ bật + mức cực ⇒ dải tóc tơ trên dải chân tóc giữ hơn hẳn cờ tắt; trán giữa (xa tóc) gần như không đổi.
    3  Đối chứng dương của thước: làm mờ dải chân tóc 0,02 IPD ⇒ số tụt xa dưới mức của cờ tắt.
    4  Hành lang bảo vệ là `MaskCache.hairline_delta` có thật trên ảnh thử (không rỗng) — rỗng thì 2 xanh oan.
    5  Bản ≥ 8 (`hanh_lang_sau`, 26/09 tối): hành lang sâu thêm `_NOI_HANH_LANG` phủ ≥ 0,85 dải đo (bản 7: 0,66), tóc tơ
       giữ hơn bản 7, và TRÁN GIỮA được làm mịn NHƯ cờ tắt (cùng thanh — không phải «bớt mịn chung»). Đối chứng cơ chế:
       xa phần nới thì trùng bit bản 7. Mức mặc định/vừa với cờ này vẫn trùng bit (phép 1).

The ruler is INDEPENDENT of the protection mask: the hairline band comes from the selfie-segmenter hair layer, the
protection mask from the parser's reclaim corridor. Photo: `Demo/Ảnh Raw demo/BCPP_03062026_L3_8.JPG` (45 MP studio)
downscaled to a 2400 px long side — a missing photo FAILS, never skips.

Chạy:  engine/.venv/bin/python -m pytest tests/test_cbdl_chan_toc.py -q
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from retouch import analyzer, cbdl, core, freqsep, landmarks, masks, pipeline, tuning  # noqa: E402
from retouch.params import SkinParams  # noqa: E402

ANH = ROOT.parent / "Demo" / "Ảnh Raw demo" / "BCPP_03062026_L3_8.JPG"


@pytest.fixture(scope="module")
def canh():
    if not ANH.exists():
        pytest.fail(f"thiếu ảnh studio {ANH} — đừng skip")
    src = core.to_float(core.imread(str(ANH)))
    k = 2400 / max(src.shape[:2])
    src = cv2.resize(src, (round(src.shape[1] * k), round(src.shape[0] * k)), interpolation=cv2.INTER_AREA)
    t = tuning.EngineTuning()
    face = landmarks.detect(src, oval_points=t.oval_points)[0]
    sub, sf = pipeline._crop(src, face, pipeline._crop_for(src.shape[:2], face, t))
    sub = np.ascontiguousarray(sub)
    mc = masks.MaskCache(sub, sf, t)
    ed = analyzer.analyze(mc.bgr, sf, t, mc).editable
    ipd = float(sf.ipd)
    h, w = sub.shape[:2]
    toc = cv2.resize(np.asarray(mc.seg_field.hair, np.float32), (w, h), interpolation=cv2.INTER_LINEAR) > 0.5
    r = max(1, round(0.06 * ipd))
    no = cv2.dilate(toc.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))) > 0
    m = freqsep._face_mask(mc, ed)
    may = int(np.min(np.concatenate([sf.regions["brow_l"][:, 1], sf.regions["brow_r"][:, 1]])))
    tren = np.zeros((h, w), bool)
    tren[:max(0, may)] = True
    dai = no & ~toc & (m > 0.02) & tren
    # Trán giữa, xa tóc: lõi da trên chân mày ngoài dải nở 0,15 IPD quanh tóc.
    r2 = max(1, round(0.15 * ipd))
    xa = ~(cv2.dilate(toc.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r2 + 1, 2 * r2 + 1))) > 0)
    tran = xa & (m > 0.5) & tren
    assert dai.sum() > 2000 and tran.sum() > 2000, (int(dai.sum()), int(tran.sum()))
    return sub, sf, mc, ed, t, dai, tran


def _toc_to(src: np.ndarray, out: np.ndarray, dai: np.ndarray, ipd: float) -> float:
    """RMS dải tóc tơ (DoG 0,002–0,008 IPD, kênh sáng) trên dải chân tóc, sau/trước."""
    def dog(x):
        y = cv2.cvtColor(np.clip(x, 0, 1).astype(np.float32), cv2.COLOR_BGR2GRAY)
        return (cv2.GaussianBlur(y, (0, 0), max(0.5, 0.002 * ipd), borderType=cv2.BORDER_REFLECT)
                - cv2.GaussianBlur(y, (0, 0), max(0.5, 0.008 * ipd), borderType=cv2.BORDER_REFLECT))[dai]
    a, b = dog(src), dog(out)
    return float(np.sqrt((b * b).mean()) / max(1e-9, np.sqrt((a * a).mean())))


def _p(s, f, m, c):
    return SkinParams(smooth_method="cbdl", freq_sep=s, cbdl_fine=f, cbdl_mid=m, cbdl_coarse=c)


@pytest.mark.parametrize("muc", [(100, 0, 70, 30), (60, 0, 70, 30), (60, 50, 70, 30), (70, 100, 100, 100),
                                 (100, 70, 70, 70)])
def test_mac_dinh_va_vua_trung_bit(canh, muc):
    sub, sf, mc, ed, t, _, _ = canh
    p = _p(*muc)
    assert cbdl._muc_cuc(p) == 0.0, muc
    tat = cbdl.smooth(sub, sf, p, t, mc, editable=ed)
    bat = cbdl.smooth(sub, sf, p, t, mc, editable=ed, bao_ve_chan_toc=True)
    sau = cbdl.smooth(sub, sf, p, t, mc, editable=ed, bao_ve_chan_toc=True, hanh_lang_sau=True)
    assert np.array_equal(tat, bat) and np.array_equal(tat, sau), muc
    assert not np.array_equal(tat, sub), "đối chứng: mức này có làm mịn"


def test_hanh_lang_bao_ve_co_that(canh):
    _, _, mc, _, _, dai, _ = canh
    hd = mc.hairline_delta
    assert hd is not None and float((hd[dai] > 0.05).mean()) > 0.3, "hành lang chân tóc rỗng — phép 2 vô nghĩa"


@pytest.mark.parametrize("muc", [(100, 100, 100, 100), (100, 100, 0, 0)])
def test_muc_cuc_giu_chan_toc(canh, muc):
    sub, sf, mc, ed, t, dai, tran = canh
    ipd = float(sf.ipd)
    p = _p(*muc)
    tat = cbdl.smooth(sub, sf, p, t, mc, editable=ed)
    bat = cbdl.smooth(sub, sf, p, t, mc, editable=ed, bao_ve_chan_toc=True)
    k_tat, k_bat = _toc_to(sub, tat, dai, ipd), _toc_to(sub, bat, dai, ipd)
    mo = sub.copy()
    mo[dai] = cv2.GaussianBlur(sub, (0, 0), 0.02 * ipd)[dai]
    k_mo = _toc_to(sub, mo, dai, ipd)
    lech_tran = float(np.abs(bat - tat).max(axis=2)[tran].mean() * 255)
    print(f"\n{muc}: tóc tơ cờ tắt {k_tat:.3f} · cờ bật {k_bat:.3f} · đối chứng mờ {k_mo:.3f} · Δ trán giữa {lech_tran:.3f}/255")
    # `d @ _LUMA` có khi bật RuntimeWarning overflow/invalid của Accelerate (numpy trên macOS) ở vài khổ mảng — cờ
    # FPU lạc, không phải số hỏng: canh thẳng bằng isfinite.
    assert np.isfinite(tat).all() and np.isfinite(bat).all()
    assert k_mo < k_tat - 0.2, (k_mo, k_tat)              # thước bắt được xoá tóc tơ
    assert k_tat < 0.97, k_tat                            # lỗi có thật ở mức cực khi cờ tắt
    assert k_bat >= k_tat + 0.02, (k_tat, k_bat)
    assert lech_tran < 0.5, lech_tran


def test_hanh_lang_sau_phu_dai_giu_toc_to_tran_giua_nhu_cu(canh):
    """Check 5. Measured at 2400 px: coverage 0.659 → 0.860 · fine hair (extreme 100/100/100) 0.964 → 0.995 · mid
    forehead differs from flag-off by 0.025/255, smoothing amount 8.467 → 8.443/255."""
    sub, sf, mc, ed, t, dai, tran = canh
    ipd = float(sf.ipd)
    hd = np.asarray(mc.hairline_delta, np.float32)
    hd8 = np.maximum(hd, cv2.distanceTransform((hd <= 0.05).astype(np.uint8), cv2.DIST_L2, 5)
                     <= max(1, int(round(cbdl._NOI_HANH_LANG * ipd))))
    phu7, phu8 = float((hd[dai] > 0.05).mean()), float((hd8[dai] > 0.05).mean())
    p = _p(100, 100, 100, 100)
    tat = cbdl.smooth(sub, sf, p, t, mc, editable=ed)
    b7 = cbdl.smooth(sub, sf, p, t, mc, editable=ed, bao_ve_chan_toc=True)
    b8 = cbdl.smooth(sub, sf, p, t, mc, editable=ed, bao_ve_chan_toc=True, hanh_lang_sau=True)
    k7, k8 = _toc_to(sub, b7, dai, ipd), _toc_to(sub, b8, dai, ipd)
    min_tat = float(np.abs(tat - sub).max(axis=2)[tran].mean() * 255)
    min_b8 = float(np.abs(b8 - sub).max(axis=2)[tran].mean() * 255)
    lech = float(np.abs(b8 - tat).max(axis=2)[tran].mean() * 255)
    print(f"\nphủ {phu7:.3f} → {phu8:.3f} · tóc tơ {k7:.3f} → {k8:.3f} · trán giữa mịn {min_tat:.3f} → {min_b8:.3f} (lệch {lech:.3f})/255")
    assert np.isfinite(b8).all()
    assert phu8 >= 0.85 and phu8 >= phu7 + 0.15, (phu7, phu8)
    assert k8 >= k7 + 0.02, (k7, k8)
    assert lech < 0.1 and min_b8 >= 0.99 * min_tat, (lech, min_tat, min_b8)
    # Đối chứng cơ chế: xa hành lang bản 7 hơn phần nới + đuôi lớp mềm (đo: lệch tới 0,074 IPD; lấy 0,10) bản 8 TRÙNG BIT
    # bản 7 — lợi ở trên đến từ chính phần nới, không có đường nào khác đổi ảnh.
    xa = ~core.dilate_ellipse(hd > 0.05, int(round((cbdl._NOI_HANH_LANG + 0.08) * ipd)))
    assert xa.sum() > 10_000 and np.array_equal(b8[xa], b7[xa])


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))

