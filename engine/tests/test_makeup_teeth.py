# -*- coding: utf-8 -*-
"""
LÀM TRẮNG RĂNG TỰ NHIÊN (MK-02, 18/09) — máy canh cho nhóm makeup thứ mười một `teeth`.

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python engine/tests/test_makeup_teeth.py

=================================================================================================
VÌ SAO CÓ FILE NÀY
=================================================================================================
Audit MK-02 đòi: hiệu ứng THEO TỪNG NGƯỜI trên mặt nạ răng sẵn có, giảm ố vàng + nâng sáng có kiềm
chế, giữ khối răng / kẽ răng / lợi / lưỡi / môi; «răng không lộ hoặc phân vùng không chắc thì KHÔNG
làm sáng cả miệng». Bằng chứng đòi: miệng khép · hé nhỏ · cười rộng · hai người; 0 là đồng nhất;
chỉ răng người được chọn đổi; preview/export khớp.

Các phép «lên dây» đi qua `pipeline.apply` THẬT trên ẢNH THẬT (bài học `lip_flakes` / `_lens`: hàm
con xanh mà thanh trượt câm vì cổng `_groups_touched` quên nhóm mới). MỖI PHÉP CÓ ĐỐI CHỨNG: một ca
phải ra ĐÚNG 0 pixel đổi, một ca phải ra khác 0.

=================================================================================================
BẢY LỜI HỨA
=================================================================================================
  1 · preset mặc định / preset cũ KHÔNG có khoá `teeth` / `teeth` 0·0 ⇒ ảnh ra TRÙNG BIT.
  2 · miệng KHÉP (demo_train_1, _19) và MÔI HỞ MÀ KHE TỐI ĐEN (Test Image00008: lớp TEETH bật tới
      0.0028–0.0071 IPD² nhưng L* chỉ 15.6–16.5, không một cái răng nào) ở 100/100 ⇒ ĐÚNG 0 pixel
      đổi. ĐỐI CHỨNG: cười rộng đổi thật.
  2b· MIỆNG HÉ NHỎ (demo_train_25, yaw +29°) — ca audit đòi: PHẢI đổi thật, ở CẢ 900 và 1600 px, và
      chỉ trong mặt nạ răng. Bản đầu để nó trong nhóm KHÉP với «Δ = 0» — một máy canh đóng băng
      một cái sai (mốc cửa 4 lấy từ số đo trên khung đầy, xem `teeth_mask`).
  3 · cười rộng (demo_train_27, _34) + môi nhỏ (demo_train_15): Δ CHỈ nằm trong mặt nạ răng; Δ trên
      MÔI (lõi mask son) = 0 và Δ trên pixel ĐỎ trong vùng miệng (a* > 25: lợi, lưỡi, môi trong) = 0.
  4 · «TỰ NHIÊN» đo được: giảm ố vàng 100 KHÔNG đổi L* (|ΔL* trung vị| < 0.6) và b* không xuống dưới
      sàn; nâng sáng 100 nâng L* trong trần núm, L* p99 ≤ 99.5 (không cháy), khối răng/kẽ răng sống
      (tương quan gradient L* ≥ 0.98, năng lượng gradient ≥ 0.85).
  5 · HAI NGƯỜI (khung ghép demo_train_27 | demo_train_34, dò mặt trên chính khung ấy): bộ riêng
      `faces=[{index: 1, teeth…}]` ⇒ chỉ răng người 1 đổi, răng người 0 Δ = 0. ĐỐI CHỨNG: `index` không
      có mặt nào ⇒ 0 pixel đổi.
  6 · preview 900 vs xuất 1600: ΔL* và Δb* trung vị trong mặt nạ lệch nhau < 1.0.
  7 · KHÔNG có model phân vùng ⇒ mặt nạ rỗng ⇒ không đổi gì (không đoán bằng hình học).
"""
from __future__ import annotations

import sys
import traceback
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, faceregions, landmarks, makeup, masks, pipeline, tuning  # noqa: E402
from retouch.params import MakeupParams, RetouchParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
TEST_ANH = ROOT / "Asset Use For Testing"
CUOI = ("demo_train_27.JPG", "demo_train_34.JPG", "demo_train_15.JPG")     # răng lộ rõ
#: Miệng KHÉP — hai ca âm THẬT. `demo_train_25` TỪNG nằm ở đây với khẳng định «Δ = 0»; đó là một
#: máy canh đóng băng một cái sai: răng của nó lộ rõ và phân vùng bắt đúng (xem `KHE_TOI`/test_2b).
KHEP = ("demo_train_1.JPG", "demo_train_19.JPG")
#: MIỆNG HÉ NHỎ — ca DƯƠNG mà audit MK-02 đòi chứng minh (yaw +29°, hàng răng trên lộ một dải hẹp
#: trong bóng môi). Mặt nạ sau cửa Lab 0.0011–0.0018 IPD² trên mảnh cắt ở 900–2400 px.
HE_NHO = "demo_train_25.JPG"
#: MÔI HỞ MÀ KHE TỐI ĐEN — ca ÂM khó nhất trên đĩa: lớp TEETH của model bật tới 0.0028–0.0071 IPD²
#: (CAO HƠN cả ca dương ở trên), nhưng chỗ ấy không có một cái răng nào, L* 15.6–16.5. Thứ duy nhất
#: tách nó khỏi `HE_NHO` là hai hằng số L* tuyệt đối của cửa Lab — nên phép này canh chính chúng.
KHE_TOI = "Test Image00008.jpg"
_T = tuning.EngineTuning()
_FX: dict = {}


def _load(name: str, size: int) -> np.ndarray:
    thu = DEMO / name
    src = core.imread(str(thu if thu.exists() else TEST_ANH / name))
    assert src is not None, f"thiếu ảnh demo: {name}"
    h, w = src.shape[:2]
    sc = min(1.0, size / max(h, w))
    return core.to_float(cv2.resize(src, (max(1, round(w * sc)), max(1, round(h * sc))),
                                    interpolation=cv2.INTER_AREA))


def _fx(name: str, size: int = 900):
    key = (name, size)
    if key not in _FX:
        bgr = _load(name, size)
        faces = landmarks.detect(bgr, oval_points=_T.oval_points)
        assert faces, f"không dò được mặt: {name}"
        _FX[key] = (bgr, faces[0], masks.MaskCache(bgr, faces[0], _T))
    return _FX[key]


def _rang(whiten: float = 0.0, brighten: float = 0.0) -> MakeupParams:
    p = MakeupParams()
    p.teeth.whiten = whiten
    p.teeth.brighten = brighten
    return p


def _delta(a, b) -> np.ndarray:
    return np.abs(a.astype(np.float32) - b.astype(np.float32)).max(axis=2) * 255.0


def _mask_khung(bgr, face, p) -> tuple[np.ndarray, np.ndarray]:
    """(mặt nạ răng, lõi mask son) ở khổ KHUNG — dựng trên đúng hộp cắt mà `pipeline.apply` dùng."""
    h, w = bgr.shape[:2]
    box = pipeline._crop_for((h, w), face, _T, p)
    sub, sub_face = pipeline._crop(bgr, face, box)
    mc = masks.MaskCache(sub, sub_face, _T)
    m = np.zeros((h, w), np.float32)
    lip = np.zeros((h, w), np.float32)
    m[box[0], box[1]] = makeup.teeth_mask(mc)
    lip[box[0], box[1]] = makeup.lip_mask(mc)
    return m, lip


def _do_mieng(bgr, face) -> np.ndarray:
    """Pixel ĐỎ (a* > 25) trong hộp quanh môi — lợi, lưỡi, môi trong, môi ngoài."""
    h, w = bgr.shape[:2]
    poly = faceregions.region_polygon(face, "lips")
    pad = int(round(0.15 * float(face.ipd)))
    y0, y1 = max(0, int(poly[:, 1].min()) - pad), min(h, int(poly[:, 1].max()) + pad)
    x0, x1 = max(0, int(poly[:, 0].min()) - pad), min(w, int(poly[:, 0].max()) + pad)
    red = np.zeros((h, w), bool)
    red[y0:y1, x0:x1] = core.to_lab(bgr[y0:y1, x0:x1])[:, :, 1] > 25.0
    return red


def _grad(bgr) -> np.ndarray:
    L = core.to_lab(bgr)[:, :, 0]
    return np.hypot(cv2.Sobel(L, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(L, cv2.CV_32F, 0, 1, ksize=3))


# --------------------------------------------------------------------------------------


def test_1_default_old_preset_and_zero_are_bit_perfect():
    for name in ("demo_train_27.JPG", "demo_train_1.JPG"):
        bgr, face, _ = _fx(name)
        for d in ({}, {"makeup": {"lips": {"amount": 0}}},                 # preset cũ: không có khoá `teeth`
                  {"makeup": {"teeth": {"whiten": 0, "brighten": 0}}}):
            out = pipeline.apply(bgr, RetouchParams.from_dict(d), _T, faces=[face])
            assert np.array_equal(bgr, out), f"{name}: {d} mà ảnh đổi pixel"
    # Hàm con: 0/0 trả ĐÚNG mảng vào (không copy, không roundtrip màu).
    bgr, face, mc = _fx("demo_train_27.JPG")
    assert makeup.apply(bgr, face, _rang(0, 0), _T, mc) is bgr


def test_2_closed_or_barely_parted_mouth_changes_nothing():
    for name in KHEP + (KHE_TOI,):
        bgr, face, _ = _fx(name)
        p = RetouchParams.from_dict({"makeup": {"teeth": {"whiten": 100, "brighten": 100}}})
        out = pipeline.apply(bgr, p, _T, faces=[face])
        n = int((_delta(bgr, out) > 0).sum())
        assert n == 0, f"{name}: răng không lộ mà {n} px đổi — đang làm sáng khe miệng"
    # ĐỐI CHỨNG: cùng đường ấy trên ảnh cười rộng phải đổi thật — cổng `_groups_touched` có nhóm răng.
    bgr, face, _ = _fx("demo_train_27.JPG")
    p = RetouchParams.from_dict({"makeup": {"teeth": {"whiten": 100, "brighten": 100}}})
    out = pipeline.apply(bgr, p, _T, faces=[face])
    assert float(_delta(bgr, out).max()) > 10.0, "demo_train_27: răng 100/100 qua pipeline không đổi gì — thanh câm"
    chi_vang = pipeline.apply(bgr, RetouchParams.from_dict({"makeup": {"teeth": {"whiten": 100}}}), _T, faces=[face])
    chi_sang = pipeline.apply(bgr, RetouchParams.from_dict({"makeup": {"teeth": {"brighten": 100}}}), _T, faces=[face])
    assert float(_delta(bgr, chi_vang).max()) > 5.0, "chỉ «giảm ố vàng» 100 mà không đổi gì"
    assert float(_delta(bgr, chi_sang).max()) > 5.0, "chỉ «nâng sáng» 100 mà không đổi gì"


def test_2b_small_open_mouth_does_act_and_stays_inside_the_teeth():
    """
    MIỆNG HÉ NHỎ — ca mà audit MK-02 liệt kê («closed mouth, small open mouth, a wide smile…») và
    là ca mà bản đầu ĐÃ TRƯỢT: `makeup_teeth_min_area` để 0.004, lấy từ con số 0.0095 IPD² đo trên
    KHUNG ĐẦY, trong khi cửa ấy đo trên MẢNH CẮT (0.0011–0.0018 sau cửa Lab) ⇒ hai thanh răng kéo
    100/100 mà KHÔNG một pixel nào đổi, ở mọi khổ. Phép này ĐỎ với mốc cũ, XANH với mốc 0.0008.

    Bốn điều phải cùng đúng, nếu không thì «cho nó chạy» chỉ là nới cửa:
      1. có đổi thật, và đổi ĐỦ để nhìn thấy (Δ đỉnh > 10/255);
      2. Δ = 0 TUYỆT ĐỐI ngoài mặt nạ răng, trên lõi môi, và trên pixel đỏ quanh miệng;
      3. biên độ KIỀM CHẾ: ΔL* trung vị trong mặt nạ ≤ trần núm (răng trong bóng không được bật
         sáng hơn răng ngoài sáng);
      4. PREVIEW KHỚP XUẤT ở đúng ca sát cửa nhất: 900 và 1600 px phải CÙNG làm, không phải một
         khổ làm một khổ không — đây là thứ đã loại một bản vá trước (xem `teeth_mask`).
    """
    p = RetouchParams.from_dict({"makeup": {"teeth": {"whiten": 100, "brighten": 100}}})
    dinh = {}
    for size in (900, 1600):
        bgr, face, _ = _fx(HE_NHO, size)
        out = pipeline.apply(bgr, p, _T, faces=[face])
        d = _delta(bgr, out)
        dinh[size] = float(d.max())
        m, lip = _mask_khung(bgr, face, p)
        assert dinh[size] > 10.0, \
            f"{HE_NHO}@{size}: răng lộ rõ mà Δ đỉnh chỉ {dinh[size]:.2f}/255 — công cụ CÂM"
        assert float(d[m <= 1e-5].max()) == 0.0, \
            f"{HE_NHO}@{size}: Δ rò RA NGOÀI mặt nạ răng {float(d[m <= 1e-5].max()):.2f}/255"
        assert float(d[lip > 0.5].max()) == 0.0, f"{HE_NHO}@{size}: dính MÔI"
        red = _do_mieng(bgr, face)
        assert float(d[red].max()) == 0.0, f"{HE_NHO}@{size}: dính lợi/lưỡi/môi trong"
        sel = m > 0.5
        if sel.any():
            l0, l1 = core.to_lab(bgr)[sel], core.to_lab(out)[sel]
            dL = float(np.median(l1[:, 0] - l0[:, 0]))
            assert 0.0 < dL <= float(_T.makeup_teeth_l_max) + 0.2, \
                f"{HE_NHO}@{size}: ΔL* trung vị {dL:+.2f} vượt trần {_T.makeup_teeth_l_max}"
    assert min(dinh.values()) > 10.0, f"khổ duyệt và khổ xuất không cùng làm: {dinh}"


def test_3_only_teeth_change_lips_gums_tongue_stay():
    for name in CUOI:
        bgr, face, _ = _fx(name)
        p = RetouchParams.from_dict({"makeup": {"teeth": {"whiten": 100, "brighten": 100}}})
        out = pipeline.apply(bgr, p, _T, faces=[face])
        d = _delta(bgr, out)
        m, lip = _mask_khung(bgr, face, p)
        # Đo 18/09 @1600px: mặt nạ > 0.5 phủ 0.0185 (demo_15) · 0.0567 (demo_34) · 0.0733 (demo_27) IPD².
        assert int((m > 0.5).sum()) >= 60, f"{name}: mặt nạ răng chỉ {int((m > 0.5).sum())} px — phép 3 thành phép rỗng"
        assert float(d[m <= 1e-5].max()) == 0.0, f"{name}: Δ rò ngoài mặt nạ răng {float(d[m <= 1e-5].max()):.3f}/255"
        assert float(d[lip > 0.5].max()) == 0.0, f"{name}: làm trắng răng dính MÔI {float(d[lip > 0.5].max()):.3f}/255"
        red = _do_mieng(bgr, face)
        assert int(red.sum()) > 100, f"{name}: không thấy pixel đỏ quanh miệng — phép lợi/lưỡi thành phép rỗng"
        assert float(d[red].max()) == 0.0, f"{name}: lợi/lưỡi/môi trong bị đổi {float(d[red].max()):.3f}/255"
        assert float(d[m > 0.5].mean()) >= 3.0, f"{name}: đối chứng — trong mặt nạ gần như không đổi"


def test_4_whitening_is_restrained_and_keeps_tooth_shading():
    l_max = float(_T.makeup_teeth_l_max)
    for name in CUOI:
        bgr, face, mc = _fx(name)
        sel = makeup.teeth_mask(mc) > 0.5
        assert int(sel.sum()) >= 60, f"{name}: mặt nạ răng rỗng"
        lab0 = core.to_lab(bgr)[sel]
        # — chỉ GIẢM Ố VÀNG: L* đứng yên, b* hạ nhưng không dưới sàn.
        vang = makeup.apply(bgr, face, _rang(100, 0), _T, mc)
        lab_v = core.to_lab(vang)[sel]
        dL = float(np.median(lab_v[:, 0]) - np.median(lab0[:, 0]))
        b0, b1 = float(np.median(lab0[:, 2])), float(np.median(lab_v[:, 2]))
        assert abs(dL) < 0.6, f"{name}: giảm ố vàng mà L* trung vị đổi {dL:+.2f}"
        # Đo 18/09: b* trung vị 9.2–10.0 → 5.2–5.5 (ảnh studio); đèn ấm FFHQ 20–22 → 9–10.
        assert b1 <= b0 - 0.4 * max(b0 - makeup._TEETH_B_FLOOR, 0.0) + 0.3, f"{name}: b* {b0:.1f} → {b1:.1f}, gần như không giảm"
        assert b1 >= min(b0, makeup._TEETH_B_FLOOR) - 0.5, f"{name}: b* trung vị {b1:.1f} tụt dưới sàn — răng ngả xám/xanh"
        hoi_xanh = float((lab_v[:, 2] < np.minimum(lab0[:, 2], 0.0) - 1.0).mean())
        assert hoi_xanh < 0.01, f"{name}: {100 * hoi_xanh:.1f} % pixel răng bị đẩy về phía XANH"
        # — chỉ NÂNG SÁNG: trong trần, không cháy, khối răng và kẽ răng sống.
        sang = makeup.apply(bgr, face, _rang(0, 100), _T, mc)
        lab_s = core.to_lab(sang)[sel]
        up = float(np.median(lab_s[:, 0]) - np.median(lab0[:, 0]))
        assert 2.0 <= up <= l_max + 0.5, f"{name}: nâng sáng 100 mà L* trung vị đổi {up:+.2f} (trần {l_max})"
        assert float(np.percentile(lab_s[:, 0], 99)) <= 99.5, f"{name}: răng cháy — L* p99 {float(np.percentile(lab_s[:, 0], 99)):.1f}"
        ca_hai = makeup.apply(bgr, face, _rang(100, 100), _T, mc)
        er = cv2.erode(sel.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        er = er if int(er.sum()) >= 50 else sel
        g0, g1 = _grad(bgr)[er], _grad(ca_hai)[er]
        corr = float(np.corrcoef(g0, g1)[0, 1])
        nang_luong = float(g1.mean() / max(float(g0.mean()), 1e-6))
        # Đo 18/09 @1600px qua pipeline: corr 0.996–0.997, năng lượng 0.93–1.01.
        assert corr >= 0.98, f"{name}: khối/kẽ răng không còn khớp — corr gradient {corr:.4f}"
        assert nang_luong >= 0.85, f"{name}: răng bị ép phẳng — năng lượng gradient còn {nang_luong:.2f}"


def test_5_two_people_only_the_selected_face_changes():
    a, b = _load("demo_train_27.JPG", 900), _load("demo_train_34.JPG", 900)
    h = min(a.shape[0], b.shape[0])
    khung = np.ascontiguousarray(np.hstack([a[:h], b[:h]]))
    faces = landmarks.detect(khung, oval_points=_T.oval_points)
    assert len(faces) >= 2, f"khung ghép chỉ dò được {len(faces)} mặt"
    faces = faces[:2]
    d = {"makeup": {"faces": [{"index": 1, "teeth": {"whiten": 100, "brighten": 100}}]}}
    p = RetouchParams.from_dict(d)
    out = pipeline.apply(khung, p, _T, faces=faces)
    dd = _delta(khung, out)
    m0, _ = _mask_khung(khung, faces[0], p)
    m1, _ = _mask_khung(khung, faces[1], p)
    assert int((m0 > 0.5).sum()) >= 60 and int((m1 > 0.5).sum()) >= 60, "một trong hai người không có mặt nạ răng"
    assert float(dd[m1 > 0.5].mean()) >= 3.0, "người được chọn (index 1) không đổi — đường per-face câm"
    assert float(dd[m0 > 1e-5].max()) == 0.0, f"răng người KHÔNG được chọn bị đổi {float(dd[m0 > 1e-5].max()):.3f}/255"
    assert float(dd[m1 <= 1e-5].max()) == 0.0, "Δ rò ngoài mặt nạ răng của người được chọn"
    # ĐỐI CHỨNG: cùng bộ ấy cho một `index` không có mặt nào ⇒ 0 pixel đổi.
    d["makeup"]["faces"][0]["index"] = 7
    khong = pipeline.apply(khung, RetouchParams.from_dict(d), _T, faces=faces)
    assert np.array_equal(khung, khong), "index không tồn tại mà ảnh vẫn đổi"
    # Bộ PHẲNG (không `faces`) thì CẢ HAI người đổi — mặc định «mọi mặt».
    ca_hai = pipeline.apply(khung, RetouchParams.from_dict(
        {"makeup": {"teeth": {"whiten": 100, "brighten": 100}}}), _T, faces=faces)
    d2 = _delta(khung, ca_hai)
    assert float(d2[m0 > 0.5].mean()) >= 3.0 and float(d2[m1 > 0.5].mean()) >= 3.0, "bộ phẳng không tới đủ hai người"


def test_6_preview_and_export_whiten_the_same_teeth():
    for name in ("demo_train_27.JPG", "demo_train_34.JPG"):
        so = []
        for size in (900, 1600):
            bgr, face, mc = _fx(name, size)
            sel = makeup.teeth_mask(mc) > 0.5
            out = makeup.apply(bgr, face, _rang(100, 100), _T, mc)
            l0, l1 = core.to_lab(bgr)[sel], core.to_lab(out)[sel]
            so.append((float(np.median(l1[:, 0]) - np.median(l0[:, 0])),
                       float(np.median(l1[:, 2]) - np.median(l0[:, 2])),
                       float(sel.sum()) / float(face.ipd) ** 2))
        assert abs(so[0][0] - so[1][0]) < 1.0, f"{name}: ΔL* {so[0][0]:+.2f} @900 vs {so[1][0]:+.2f} @1600"
        assert abs(so[0][1] - so[1][1]) < 1.0, f"{name}: Δb* {so[0][1]:+.2f} @900 vs {so[1][1]:+.2f} @1600"
        assert abs(so[0][2] - so[1][2]) <= 0.25 * so[1][2], f"{name}: diện tích mặt nạ {so[0][2]:.4f} @900 vs {so[1][2]:.4f} @1600 IPD²"


def test_7_no_segmentation_means_no_whitening():
    bgr, face, _ = _fx("demo_train_27.JPG")
    mc = masks.MaskCache(bgr, face, _T)
    mc._cache["parse"] = None                      # model phân vùng không dùng được
    assert float(makeup.teeth_mask(mc).max()) == 0.0, "không có model mà mặt nạ răng vẫn khác 0"
    out = makeup.apply(bgr, face, _rang(100, 100), _T, mc)
    assert np.array_equal(out, bgr), "không có model mà răng vẫn bị «làm trắng» — đang đoán bằng hình học"


# --------------------------------------------------------------------------------------

def main() -> int:
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    ok = 0
    for fn in tests:
        try:
            fn()
            print(f"  ✓ {fn.__name__}")
            ok += 1
        except Exception:
            print(f"  ✗ {fn.__name__}")
            traceback.print_exc()
    print(f"{ok}/{len(tests)} phép đạt")
    return 0 if ok == len(tests) else 1


if __name__ == "__main__":
    sys.exit(main())
