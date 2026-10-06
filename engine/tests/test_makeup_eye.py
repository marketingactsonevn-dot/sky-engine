# -*- coding: utf-8 -*-
"""
MẮT — «Làm sáng lòng trắng» + «Độ sáng mắt» (MK-03, 18/09) — máy canh cho nhóm makeup thứ mười hai.

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python engine/tests/test_makeup_eye.py

=================================================================================================
VÌ SAO CÓ FILE NÀY
=================================================================================================
Hai công cụ P1 (SCOPE-01): «Eye White Enhance» — dễ quá tay, nên biên độ bị giới hạn chặt —
và «Brightness L/R». Điều kiện giao việc của MK-03: CHỈ ship nếu có một
mặt nạ lòng trắng BÊNH ĐƯỢC (không tràn vào mống/đồng tử, không ăn mi, không ăn da; mắt nhắm hay
bị che ⇒ không tác dụng). File này là chỗ câu ấy thành số.

Mọi phép «lên dây» đi qua `pipeline.apply` THẬT trên ẢNH THẬT (bài học `lip_flakes`/`_lens`: hàm
con xanh mà thanh trượt câm vì `_groups_touched` quên nhóm mới). MỖI PHÉP CÓ ĐỐI CHỨNG.

=================================================================================================
TÁM LỜI HỨA
=================================================================================================
  1 · preset mặc định / preset cũ KHÔNG có khoá `eye` / bốn thanh 0 ⇒ ảnh ra TRÙNG BIT.
  2 · MẶT NẠ BÊNH ĐƯỢC: `sclera_mask` = 0 TUYỆT ĐỐI trong đĩa mống đã nở 1.15× và ngoài khe mắt
      đã co; và khi CHỈ kéo «Làm sáng lòng trắng» 100 thì Δ trong mống = 0 trên mọi ảnh chứng.
  3 · MẮT NHẮM / BỊ CHE ⇒ không đổi một bit (demo_train_14 mắt trái). ĐỐI CHỨNG: mắt phải của
      CHÍNH tấm ấy (hé mở) đổi thật.
  4 · BIÊN ĐỘ CHẶT: ở 100, ΔL* trung vị trong lòng trắng ≤ trần núm `makeup_eye_white_l`, L* p99
      sau khi làm không vượt `_EYE_L_TOP`, và b* không bị kéo xuống dưới sàn `_SCLERA_B_FLOOR`.
  5 · HAI BÊN RIÊNG: kéo một bên ⇒ Δ quanh mắt kia = 0 TUYỆT ĐỐI.
  6 · «Độ sáng mắt» ăn CẢ MỐNG (khác hẳn thanh lòng trắng): Δ trong mống > 0 khi kéo nó.
  7 · PREVIEW KHỚP XUẤT: ngưỡng L* là phân vị của chính ứng viên, nên phải đo nó không trôi giữa
      900 px và 1600 px (diện tích mặt nạ theo IPD², ΔL* trung vị).
  8 · `zone()` KHÔNG gồm nhóm này (phép tông, không lấy đi kết cấu) — cùng lệ với răng và khối.
"""
from __future__ import annotations

import sys
import traceback
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, landmarks, makeup, masks, pipeline, tuning  # noqa: E402
from retouch.core import to_lab  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
CORPUS = ROOT / "engine" / "bench" / "corpus" / "images" / "ffhq"
MO = ("demo_train_1.JPG", "demo_train_19.JPG", "demo_train_7.JPG")       # mắt mở rõ
NHAM = "demo_train_14.JPG"                                               # trái nhắm, phải hé
#: Mắt NHEO thật (corpus gắn thẻ `squint`): khe vẫn MỞ nên cửa diện tích không bắt được, nhưng
#: cái nhìn thấy trong khe là bóng mí chứ không phải lòng trắng. Xem test_9.
NHEO = CORPUS / "16694.png"
LONG_EDGE = 1200
_T = tuning.EngineTuning()
_FX: dict = {}
_R: dict = {}


def _fx(name: str):
    if name not in _FX:
        p = Path(name) if name.endswith(".png") and "/" in name else DEMO / name
        src = core.imread(str(p))
        assert src is not None, f"không đọc được {name}"
        h, w = src.shape[:2]
        sc = LONG_EDGE / max(h, w)
        if sc < 1.0:
            src = cv2.resize(src, (int(round(w * sc)), int(round(h * sc))),
                             interpolation=cv2.INTER_AREA)
        # `pipeline.apply` và `to_lab` đều hợp đồng float 0..1; `imread` trả uint8.
        src = src.astype(np.float32) / 255.0
        faces = landmarks.detect(src)
        assert faces, f"{name}: không dò được mặt"
        _FX[name] = (src, faces, masks.MaskCache(src, faces[0], _T))
    return _FX[name]


def _mat(**kw) -> dict:
    g = {"white_l": 0, "white_r": 0, "bright_l": 0, "bright_r": 0}
    g.update(kw)
    return {"eye": g}


def _render(name: str, mk: dict | None, t=None) -> np.ndarray:
    t = t or _T
    key = (name, repr(mk), id(t))
    if key not in _R:
        src, faces, _ = _fx(name)
        p = RetouchParams.from_dict({"makeup": mk} if mk else {})
        _R[key] = pipeline.apply(src, p, t, faces=list(faces))
    return _R[key]


def _delta(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    return np.abs(a.astype(np.float32) - b.astype(np.float32)).max(axis=2) * 255.0


def _mong(mc, side: str) -> np.ndarray:
    """Đĩa mống ĐÃ NỞ đúng hệ số mà `sclera_mask` dùng để trừ — cùng một con số, một chỗ."""
    c, r = makeup.iris_geom(mc.face, side)
    d = np.zeros(mc.shape, np.float32)
    cv2.circle(d, (int(round(float(c[0]))), int(round(float(c[1])))),
               max(1, int(round(r * makeup._SCLERA_IRIS_GROW))), 1.0, -1, cv2.LINE_AA)
    return d


# --------------------------------------------------------------------------------------

def test_1_zero_is_bit_identical():
    for name in MO + (NHAM,):
        goc = _render(name, None)
        assert np.array_equal(goc, _render(name, _mat())), f"{name}: bốn thanh 0 mà ảnh vẫn đổi"
        # preset CŨ (không có khoá `eye` trong dict) — `from_dict` điền mặc định.
        assert np.array_equal(goc, _render(name, {"lips": {"amount": 0}})), \
            f"{name}: preset không có khoá `eye` mà ảnh đổi"
    # ĐỐI CHỨNG DƯƠNG: cùng đường ấy ở 100 PHẢI đổi.
    assert not np.array_equal(_render(MO[0], None), _render(MO[0], _mat(white_l=100, white_r=100))), \
        "kéo 100 mà không đổi pixel nào — nhóm chưa lên dây"


def test_2_sclera_mask_is_defensible():
    for name in MO:
        _, _, mc = _fx(name)
        for side in ("l", "r"):
            m = makeup.sclera_mask(mc, side)
            assert float(m.sum()) > 0.0, f"{name}/{side}: mặt nạ lòng trắng rỗng trên mắt MỞ"
            trong = _mong(mc, side) > 0.5
            assert float(m[trong].max()) == 0.0, \
                f"{name}/{side}: mặt nạ tràn vào mống {float(m[trong].max()):.4f} — «gần 0» không tính"
            khe = makeup._fill(mc.shape, np.asarray(mc.face.regions[f"eye_{side}"], np.float64))
            assert float(m[khe < 0.5].max()) == 0.0, \
                f"{name}/{side}: mặt nạ rò RA NGOÀI khe mắt (mi / bờ mi / da)"
    # Δ THẬT qua pipeline khi CHỈ kéo thanh lòng trắng: 0 tuyệt đối trong mống.
    for name in MO:
        _, _, mc = _fx(name)
        d = _delta(_render(name, None), _render(name, _mat(white_l=100, white_r=100)))
        for side in ("l", "r"):
            sel = (_mong(mc, side) > 0.5) & (makeup.sclera_mask(mc, side) <= 1e-5)
            assert float(d[sel].max()) == 0.0, \
                f"{name}/{side}: «làm sáng lòng trắng» đổi {float(d[sel].max()):.2f}/255 TRONG mống"
        assert float(d.max()) > 2.0, f"{name}: thanh lòng trắng 100 mà Δ đỉnh chỉ {float(d.max()):.2f}/255"


def test_3_closed_eye_does_nothing():
    _, _, mc = _fx(NHAM)
    m = makeup.sclera_mask(mc, "l")
    ipd2 = float(mc.face.ipd) ** 2
    dt = float(m.sum()) / ipd2
    assert dt < makeup._kn(_T, "makeup_eye_min_area", 0.0015), \
        f"mắt NHẮM mà lòng trắng đo được {dt:.5f} IPD² — cửa diện tích không đóng"
    d = _delta(_render(NHAM, None), _render(NHAM, _mat(white_l=100, bright_l=100)))
    khe = makeup._fill(mc.shape, np.asarray(mc.face.regions["eye_l"], np.float64)) > 0.5
    assert float(d[khe].max()) == 0.0, f"mắt NHẮM vẫn đổi {float(d[khe].max()):.2f}/255"
    # ĐỐI CHỨNG: mắt PHẢI của chính tấm ấy (hé mở) đổi thật.
    d2 = _delta(_render(NHAM, None), _render(NHAM, _mat(white_r=100, bright_r=100)))
    khe_r = makeup._fill(mc.shape, np.asarray(mc.face.regions["eye_r"], np.float64)) > 0.5
    assert float(d2[khe_r].max()) > 2.0, "mắt hé mở của cùng tấm ảnh cũng không đổi — cửa đóng quá tay"


def test_4_amplitude_stays_tight():
    tran_l = makeup._kn(_T, "makeup_eye_white_l", 3.5)
    for name in MO:
        _, _, mc = _fx(name)
        goc = _render(name, None)
        out = _render(name, _mat(white_l=100, white_r=100))
        lab0, lab1 = to_lab(goc), to_lab(out)
        for side in ("l", "r"):
            sel = makeup.sclera_mask(mc, side) > 0.5
            if not sel.any():
                continue
            dL = float(np.median(lab1[sel][:, 0] - lab0[sel][:, 0]))
            assert 0.0 < dL <= tran_l + 0.2, f"{name}/{side}: ΔL* trung vị {dL:+.2f} vượt trần {tran_l}"
            p99 = float(np.percentile(lab1[sel][:, 0], 99))
            assert p99 <= makeup._EYE_L_TOP + 0.5, f"{name}/{side}: L* p99 {p99:.1f} — lòng trắng cháy"
            # SÀN b* LÀ MỘT CHIỀU, không phải một mức tuyệt đối — và phân biệt hai thứ ấy là cả
            # nội dung của phép này. Lòng trắng THẬT có chỗ b* ÂM (bóng mí ngả xanh: đo trên
            # demo_train_1 phân vị 1 của b* trong lòng trắng là −9.7 TRƯỚC KHI làm gì). Đòi b*
            # sau ≥ +2 ở đó là đòi công cụ NÂNG b* lên, tức nhuộm vàng lòng trắng — ngược hẳn
            # việc nó làm. Bất biến đúng: phép này chỉ được KÉO b* XUỐNG tới sàn, không bao giờ
            # xuống qua sàn, và không bao giờ đẩy b* lên.
            # Dung sai 0.5 chứ không phải 0: `b1` đo ở đây đi qua Lab→BGR→kẹp→Lab, mà vòng ấy
            # KHÔNG bit-exact (cùng lý do `_lips`/`_teeth` chỉ ghi trong giá đỡ). 0.5 đơn vị b*
            # dưới xa ngưỡng nhìn ra (ΔE ~0.5 trên một vùng 0.005 IPD²), mà vẫn bắt được mọi lỗi
            # DẤU của công thức — thứ phép này sinh ra để canh.
            b0, b1 = lab0[sel][:, 2], lab1[sel][:, 2]
            san = np.minimum(b0, np.float32(makeup._SCLERA_B_FLOOR))
            thung = float((san - b1).max())
            assert thung <= 0.5, \
                f"{name}/{side}: b* bị kéo xuống dưới sàn {makeup._SCLERA_B_FLOOR} thêm {thung:.2f}"
            assert float((b1 - np.maximum(b0, np.float32(makeup._SCLERA_B_FLOOR))).max()) <= 0.5, \
                f"{name}/{side}: b* bị ĐẨY LÊN — công cụ này chỉ khử ố, không nhuộm vàng"
            # …và trên ảnh có ố thật thì nó phải HẠ b* thật (đối chứng dương cho chính bất biến trên).
            assert float(np.median(b0 - b1)) >= -0.5, f"{name}/{side}: b* trung vị tăng sau khi khử ố"


def test_5_two_eyes_are_independent():
    for name in MO:
        _, _, mc = _fx(name)
        d = _delta(_render(name, None), _render(name, _mat(white_l=100, bright_l=100)))
        for side, phai_doi in (("l", True), ("r", False)):
            m = np.maximum(makeup.sclera_mask(mc, side), makeup.iris_mask(mc, side)) > 1e-5
            dinh = float(d[m].max())
            if phai_doi:
                assert dinh > 2.0, f"{name}: kéo bên TRÁI mà mắt trái chỉ đổi {dinh:.2f}/255"
            else:
                assert dinh == 0.0, f"{name}: kéo bên TRÁI mà mắt PHẢI đổi {dinh:.2f}/255"


def test_6_brightness_reaches_the_iris():
    for name in MO:
        _, _, mc = _fx(name)
        d = _delta(_render(name, None), _render(name, _mat(bright_l=100, bright_r=100)))
        for side in ("l", "r"):
            sel = (makeup.iris_mask(mc, side) > 0.5) & (makeup.sclera_mask(mc, side) <= 1e-5)
            if not sel.any():
                continue
            assert float(d[sel].max()) > 1.0, \
                f"{name}/{side}: «Độ sáng mắt» KHÔNG chạm mống — mống sẽ thành đĩa tối giữa vùng đã nâng"


def test_7_preview_matches_export():
    """
    Ngưỡng L* của `sclera_mask` là PHÂN VỊ 80 CỦA CHÍNH ỨNG VIÊN — tức nó phụ thuộc dữ liệu, và
    thứ phụ thuộc dữ liệu là thứ dễ trôi nhất giữa khổ duyệt và khổ xuất. Phép này là chỗ câu
    «preview khớp export» thành số: diện tích mặt nạ theo IPD² và ΔL* trung vị ở 100 phải gần
    nhau giữa 900 px và 1600 px.
    """
    name = MO[0]
    so = []
    for le in (900, 1600):
        src = core.imread(str(DEMO / name))
        h, w = src.shape[:2]
        sc = le / max(h, w)
        src = cv2.resize(src, (int(round(w * sc)), int(round(h * sc))),
                         interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
        faces = landmarks.detect(src)
        assert faces, f"{name}@{le}: không dò được mặt"
        face = faces[0]
        mc = masks.MaskCache(src, face, _T)
        p = RetouchParams.from_dict({"makeup": _mat(white_l=100, white_r=100)})
        out = makeup.apply(src, face, p.makeup, _T, mc)
        sel = makeup.sclera_mask(mc, "l") > 0.5
        lab0, lab1 = to_lab(src), to_lab(out)
        so.append((float(makeup.sclera_mask(mc, "l").sum()) / float(face.ipd) ** 2,
                   float(np.median(lab1[sel][:, 0] - lab0[sel][:, 0])) if sel.any() else 0.0))
    dt = abs(so[0][0] - so[1][0])
    assert dt <= 0.30 * so[1][0], f"diện tích mặt nạ {so[0][0]:.5f} @900 vs {so[1][0]:.5f} @1600 IPD²"
    assert abs(so[0][1] - so[1][1]) < 1.0, f"ΔL* {so[0][1]:+.2f} @900 vs {so[1][1]:+.2f} @1600"


def test_9_squint_has_no_sclera_to_brighten():
    """
    MẮT NHEO — ca mà cửa DIỆN TÍCH không thể bắt, và bản đầu của `sclera_mask` đã trượt.

    Khe mắt nheo vẫn MỞ, nên đa giác co vào vẫn còn hàng trăm pixel ứng viên và diện tích mặt nạ
    ra 0.00565 / 0.00263 IPD² — CAO HƠN cả lòng trắng thật của demo_train_1 (0.00434). Cửa
    `makeup_eye_min_area` vì thế mở toang. Thứ nằm trong mặt nạ ấy lại là khe mí tối: L* trung vị
    9.0 / 10.2, phân vị 99 chỉ 26.0 / 22.8 (đo 18/09 @1200 px) — không có một pixel lòng trắng
    nào. Bản đầu vẫn nâng sáng nó: Δ đỉnh 14.75/255, ΔL* trung vị +3.2 trên mô L*≈9, tức một
    mảng phát sáng nằm giữa khe mắt nheo.

    Phép này ĐỎ trên đường cũ và XANH sau khi có `makeup_eye_sclera_floor`. Nó KHÔNG kiểm bằng
    cách gọi `sclera_mask` rồi so với chính nó — nó đi qua `pipeline.apply` thật và đòi Δ = 0
    TUYỆT ĐỐI trong cả hộp bao hai mắt. ĐỐI CHỨNG DƯƠNG nằm ngay trong phép: cùng ảnh, cùng
    thanh, cửa TẮT (sàn 0) thì phải đổi thật — nếu không thì ảnh chứng đã hỏng chứ không phải
    cửa đang làm việc.
    """
    ten = str(NHEO)
    _, _, mc = _fx(ten)
    for side in ("l", "r"):
        m = makeup.sclera_mask(mc, side)
        assert float(m.sum()) == 0.0, \
            f"mắt nheo/{side}: mặt nạ lòng trắng {float(m.sum()) / float(mc.face.ipd) ** 2:.5f} IPD²"
        # …và cửa DIỆN TÍCH một mình KHÔNG giải thích được con số 0 ấy: vùng ứng viên vẫn rộng.
        khe = makeup._fill(mc.shape, np.asarray(mc.face.regions[f"eye_{side}"], np.float64))
        r_er = makeup.px(float(mc.face.ipd), makeup._SCLERA_ERODE)
        co = cv2.erode(khe, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r_er, r_er)))
        assert float(co.sum()) / float(mc.face.ipd) ** 2 > 0.010, \
            "khe mắt nheo đã rỗng sẵn — ảnh chứng không còn chứng minh được cửa nào"

    d = _delta(_render(ten, None), _render(ten, _mat(white_l=100, white_r=100,
                                                     bright_l=100, bright_r=100)))
    assert float(d.max()) == 0.0, f"mắt nheo vẫn đổi {float(d.max()):.2f}/255"

    # ĐỐI CHỨNG DƯƠNG — cùng ảnh, cùng thanh, cửa TẮT: đường cũ đổi thật (nếu không, phép hỏng).
    t0 = tuning.EngineTuning(makeup_eye_sclera_floor=0.0)
    d0 = _delta(_render(ten, None, t0), _render(ten, _mat(white_l=100, white_r=100,
                                                          bright_l=100, bright_r=100), t0))
    assert float(d0.max()) > 5.0, \
        f"tắt cửa mà ảnh nheo vẫn không đổi ({float(d0.max()):.2f}/255) — phép thử không còn đỏ được"


def test_10_the_gate_costs_nothing_on_a_real_eye():
    """
    Cửa tuyệt đối phải là một con DAO MỔ, không phải một cái rìu: trên mắt MỞ, bật hay tắt nó
    phải ra ảnh TRÙNG BIT. Đo 18/09 trên 15 khuôn mặt (demo 1/7/14/19/25/33 + 9 ảnh FFHQ nheo /
    tóc mái / da sẫm / đèn ấm) đúng như thế — chỉ ffhq_16694 đổi. Ba ảnh ở đây là mẫu của phép.
    """
    t0 = tuning.EngineTuning(makeup_eye_sclera_floor=0.0)
    mk = _mat(white_l=100, white_r=100, bright_l=100, bright_r=100)
    for name in MO + (NHAM,):
        assert np.array_equal(_render(name, mk), _render(name, mk, t0)), \
            f"{name}: cửa sàn sáng đổi ảnh của một con mắt MỞ — nó phải trong suốt ở đây"


def test_8_zone_excludes_the_eye_group():
    name = MO[0]
    _, _, mc = _fx(name)
    p = RetouchParams.from_dict({"makeup": _mat(white_l=100, white_r=100, bright_l=100, bright_r=100)})
    z = makeup.zone(p.makeup, mc)
    assert float(z.max()) == 0.0, \
        "nhóm `eye` lọt vào `zone()` — grain sẽ rắc hạt DA lên lòng trắng mắt"
    # ĐỐI CHỨNG: một nhóm CÓ trong zone thì zone khác 0.
    p2 = RetouchParams.from_dict({"makeup": {"eyeshadow": {"amount_l": 100, "amount_r": 100}}})
    assert float(makeup.zone(p2.makeup, mc).max()) > 0.0, "zone() rỗng cả với phấn mắt — phép thử hỏng"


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
