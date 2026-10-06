# -*- coding: utf-8 -*-
"""
CỬA CHE CHẮN CỦA PHẤN MẮT + KẺ MẮT, và mắt NHỎ (MK-03/G1+G2, 18/09).

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python engine/tests/test_makeup_occlusion.py

=================================================================================================
VÌ SAO CÓ FILE NÀY
=================================================================================================
`lid_mask` và `liner_mask` dựng hình HOÀN TOÀN bằng landmark, cắt theo `clip_mask` (viền mặt).
Không bước nào hỏi «chỗ ấy có thật là mí không» — mà tóc mái rủ qua mí nằm HẲN TRONG viền mặt.
Đo 18/09 ở 1200 px trên corpus FFHQ (ảnh THẬT, tag `occlusion: bangs`), phấn + kẻ kéo 100:

    ffhq_04100  mắt trái  39.69 % trọng số mask phấn nằm trên TÓC CHẮC (alpha tóc > 0.5),
                          mask kẻ 4.64 %; Δ đỉnh TRÊN TÓC 38.64/255, 1064 pixel Δ > 4
    ffhq_19916  mắt trái   4.25 % mask phấn trên tóc; Δ đỉnh trên tóc 23.97/255, 211 pixel

`makeup._eye_occluder` đóng cửa ấy. Núm `makeup_lid_occlude` = 0 trả lại ĐƯỜNG CŨ TỪNG BIT, nên
mọi phép dưới đây có ĐỐI CHỨNG hai chiều: tắt cửa phải ra lỗi, bật cửa phải sạch.

=================================================================================================
SÁU LỜI HỨA
=================================================================================================
  1 · ảnh KHÔNG có gì che mí (demo_train_1/19/33/7/14): bật cửa ⇒ ảnh ra TRÙNG BIT với tắt cửa.
      Đây là phép giữ HÀNG MI: mi thật không kích hoạt lớp tóc, và nếu có thì phép này đỏ ngay.
  2 · alpha tóc BƠM VÀO (không cần corpus): trên `_OCCLUDE_HI` ⇒ mask = 0 TUYỆT ĐỐI; dưới
      `_OCCLUDE_LO` ⇒ mask KHÔNG đổi một bit. ĐỐI CHỨNG: núm = 0 ⇒ bơm bao nhiêu cũng không đổi.
  3 · ảnh tóc mái THẬT (corpus, BỎ QUA nếu máy không có ảnh): tắt cửa ⇒ mask phấn trên tóc chắc
      > 20 % và mask kẻ > 2 % (đo 18/09: 39.69 % và 4.64 %); bật cửa ⇒ ĐÚNG 0.0 cả hai, và Δ của
      cả pipeline trên tóc = 0 (đo khi tắt: đỉnh 38.64/255, 1064 pixel Δ > 4).
  4 · không có segmenter ⇒ cửa trả `None` ⇒ mask giữ nguyên (suy giảm, không hỏng).
  5 · MẮT NHỎ (G2): thu demo_train_1 xuống IPD 40 và 29 px — nét kẻ KHÔNG tắt: đỉnh mask = 1.0,
      diện tích theo IPD² không sụt, Δ đỉnh qua pipeline ≥ 40/255. ĐỐI CHỨNG: thanh 0 ⇒ Δ = 0.
  6 · `zone()` vẫn phủ đúng giá đỡ SAU khi có cửa: Δ ngoài `makeup.zone` = 0 (gate 3 của son).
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
from retouch.params import RetouchParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
CORPUS = ROOT / "engine" / "bench" / "corpus" / "images" / "ffhq"
SACH = ("demo_train_1.JPG", "demo_train_19.JPG", "demo_train_33.JPG",
        "demo_train_7.JPG", "demo_train_14.JPG")
LONG_EDGE = 1200

_BAT = tuning.EngineTuning()                                   # cửa che chắn BẬT (mặc định 1.0)
_TAT = tuning.EngineTuning(makeup_lid_occlude=0.0)             # cửa TẮT = đường cũ từng bit
_FX: dict = {}
_R: dict = {}

MK100 = {"eyeshadow": {"amount_l": 100, "amount_r": 100},
         "eyeliner": {"amount_l": 100, "amount_r": 100, "wing": 0}}


def _anh(path: Path, long_edge: int = LONG_EDGE) -> np.ndarray:
    src = core.imread(str(path))
    assert src is not None, f"không đọc được {path}"
    h, w = src.shape[:2]
    sc = long_edge / max(h, w)
    if sc < 1.0:
        src = cv2.resize(src, (int(round(w * sc)), int(round(h * sc))),
                         interpolation=cv2.INTER_AREA)
    return src


def _fx(path: Path, long_edge: int = LONG_EDGE):
    key = (str(path), long_edge)
    if key not in _FX:
        src = _anh(path, long_edge)
        faces = landmarks.detect(src)
        assert faces, f"{path.name}: không dò được mặt"
        _FX[key] = (src, faces)
    return _FX[key]


def _render(path: Path, mk: dict, t, long_edge: int = LONG_EDGE) -> np.ndarray:
    key = (str(path), long_edge, repr(mk), id(t))
    if key not in _R:
        src, faces = _fx(path, long_edge)
        p = RetouchParams.from_dict({"makeup": mk} if mk else {})
        _R[key] = pipeline.apply(src, p, t, faces=list(faces))
    return _R[key]


def _toc_engine(src: np.ndarray, faces, t) -> np.ndarray:
    """Alpha tóc mà ENGINE thật sự thấy: pipeline chạy trên MẢNH CẮT quanh mặt, không trên khung."""
    face = faces[0]
    p = RetouchParams.from_dict({"makeup": MK100})
    box = pipeline._crop_for(src.shape[:2], face, t, p)
    sub, sub_face = pipeline._crop(src, face, box)
    mc = masks.MaskCache(sub, sub_face, t)
    toc = makeup.hair_alpha(sub, float(sub_face.ipd), t, cache=mc._cache)
    out = np.zeros(src.shape[:2], np.float32)
    if toc is not None:
        out[box[0], box[1]] = toc
    return out


def _masks_cua(mc, side: str, t):
    return (makeup.lid_mask(mc, side,
                            makeup._kn(t, "makeup_lid_reach", 0.22),
                            makeup._kn(t, "makeup_lid_wing", 0.55),
                            makeup._kn(t, "makeup_lid_feather", 0.030)),
            makeup.liner_mask(mc, side,
                              makeup._kn(t, "makeup_liner_width", 0.026),
                              makeup._kn(t, "makeup_liner_taper", 0.30),
                              0.0,
                              makeup._kn(t, "makeup_liner_feather", 0.006)))


# --------------------------------------------------------------------------------------
# 1 · ảnh sạch: cửa che chắn KHÔNG được đổi một bit (phép giữ hàng mi)
# --------------------------------------------------------------------------------------

def test_1_clean_photos_bit_identical():
    for name in SACH:
        path = DEMO / name
        if not path.exists():
            print(f"    · BỎ QUA {name} (không có ảnh)")
            continue
        a = _render(path, MK100, _TAT)
        b = _render(path, MK100, _BAT)
        d = float(np.abs(a.astype(np.float32) - b.astype(np.float32)).max()) * 255.0
        assert np.array_equal(a, b), (
            f"{name}: cửa che chắn đổi ảnh trên tấm KHÔNG có gì che mí (Δ đỉnh {d:.2f}/255) — "
            f"nghi lớp tóc đang ăn vào hàng mi hoặc vào bóng mí")
        # ĐỐI CHỨNG DƯƠNG: cùng đường render ấy PHẢI đổi ảnh so với preset rỗng.
        goc = _render(path, {}, _BAT)
        assert not np.array_equal(goc, b), f"{name}: phấn+kẻ 100 mà không đổi pixel nào"


# --------------------------------------------------------------------------------------
# 2 · hợp đồng của cửa, đo bằng alpha tóc BƠM VÀO — không cần ảnh corpus
# --------------------------------------------------------------------------------------

def _bom(mc, gia_tri: float, box) -> None:
    """Bơm một mảng alpha tóc giả vào ô memo CỦA ẢNH — đúng khoá `hair_alpha` ghi."""
    toc = np.zeros(mc.shape, np.float32)
    toc[box] = np.float32(gia_tri)
    mc._cache["makeup:hair_alpha"] = toc
    mc._cache.pop("makeup:eye_occluder", None)
    for k in [k for k in mc._cache if k.startswith(("makeup:lid:", "makeup:liner:"))]:
        mc._cache.pop(k)


def test_2_injected_hair_kills_absolutely_and_spares_below_floor():
    src, faces = _fx(DEMO / "demo_train_1.JPG")
    face = faces[0]
    # Dải ngang cắt qua mí trên của mắt trái — đúng hình một lọn tóc rủ.
    poly = np.asarray(face.regions["eye_l"], np.float32)
    cy = float(poly[:, 1].mean())
    h = float(face.ipd) * 0.06
    box = (slice(int(cy - h * 2.2), int(cy - h * 0.2)), slice(0, src.shape[1]))

    mc = masks.MaskCache(src, face, _BAT)
    lid0, lin0 = (m.copy() for m in _masks_cua(mc, "l", _BAT))
    assert float(lid0[box].sum()) > 0.0 and float(lin0[box].sum()) > 0.0, \
        "dải thử không cắt qua giá đỡ nào — phép thử vô nghĩa"

    # (a) alpha tóc TRÊN `_OCCLUDE_HI` ⇒ 0 TUYỆT ĐỐI trong dải, ngoài dải KHÔNG đổi.
    _bom(mc, float(makeup._OCCLUDE_HI) + 0.05, box)
    lid1, lin1 = _masks_cua(mc, "l", _BAT)
    for ten, m0, m1 in (("phấn", lid0, lid1), ("kẻ", lin0, lin1)):
        assert float(m1[box].max()) == 0.0, \
            f"{ten}: alpha tóc {makeup._OCCLUDE_HI + 0.05:.2f} mà mask còn {float(m1[box].max()):.4f} — cửa cấm «gần 0» không tính"
        ngoai = np.ones(mc.shape, bool)
        ngoai[box] = False
        assert np.array_equal(m0[ngoai], m1[ngoai]), f"{ten}: cửa đổi cả pixel NGOÀI vùng tóc"

    # (b) alpha tóc DƯỚI `_OCCLUDE_LO` ⇒ không đổi một bit.
    _bom(mc, float(makeup._OCCLUDE_LO) - 0.02, box)
    lid2, lin2 = _masks_cua(mc, "l", _BAT)
    assert np.array_equal(lid0, lid2), "phấn: alpha tóc dưới sàn mà mask vẫn đổi"
    assert np.array_equal(lin0, lin2), "kẻ: alpha tóc dưới sàn mà mask vẫn đổi"

    # (c) ĐỐI CHỨNG: núm = 0 ⇒ bơm bao nhiêu cũng KHÔNG đổi (đường cũ từng bit).
    mc_tat = masks.MaskCache(src, face, _TAT)
    lid_t0, lin_t0 = (m.copy() for m in _masks_cua(mc_tat, "l", _TAT))
    _bom(mc_tat, 1.0, box)
    lid_t1, lin_t1 = _masks_cua(mc_tat, "l", _TAT)
    assert np.array_equal(lid_t0, lid_t1) and np.array_equal(lin_t0, lin_t1), \
        "núm makeup_lid_occlude = 0 mà cửa vẫn chạy — không còn đường cũ để so A/B"
    # và đường cũ ấy phải TRÙNG BIT với mask chưa bơm của nhánh bật.
    assert np.array_equal(lid_t0, lid0) and np.array_equal(lin_t0, lin0), \
        "trên ảnh sạch, cửa bật và cửa tắt cho hai mask khác nhau"


# --------------------------------------------------------------------------------------
# 3 · ảnh tóc mái THẬT — BỎ QUA nếu máy không có corpus (ảnh corpus không nằm trong git)
# --------------------------------------------------------------------------------------

def test_3_real_bangs_photo():
    path = CORPUS / "04100.png"
    if not path.exists():
        print("    · BỎ QUA (không có engine/bench/corpus/images/ffhq/04100.png)")
        return
    src, faces = _fx(path)
    face = faces[0]

    # PHẦN 1 — ở tầng MASK. Lớp tóc phải đo trên CÙNG khung với mask (cả hai ở khung đầy đủ);
    # trộn lớp tóc của mảnh cắt với mask của khung đầy đủ là so hai thứ ở hai hệ toạ độ.
    for t, nhan, dong in ((_TAT, "cửa TẮT", False), (_BAT, "cửa BẬT", True)):
        mc = masks.MaskCache(src, face, t)
        chac = makeup.hair_alpha(src, float(face.ipd), t, cache=mc._cache)
        assert chac is not None, "segmenter không chạy — không đo được gì"
        chac = chac > 0.5
        assert chac.any(), "ảnh tóc mái mà lớp tóc rỗng"
        lid, lin = _masks_cua(mc, "l", t)
        # Ngưỡng dưới mức ĐÃ ĐO 18/09 (phấn 39.69 %, kẻ 4.64 %) một quãng an toàn: phép này canh
        # «ảnh chứng còn chứng minh được lỗi», không canh một con số cụ thể.
        for ten, m, san in (("phấn", lid, 20.0), ("kẻ", lin, 2.0)):
            phan = 100.0 * float((m * chac).sum()) / max(float(m.sum()), 1e-6)
            if not dong:
                assert phan > san, (
                    f"{nhan} {ten}: chỉ {phan:.2f} % mask nằm trên tóc (chờ > {san}) — ảnh chứng "
                    f"không còn chứng minh được lỗi, đổi ảnh khác")
            else:
                assert phan == 0.0, f"{nhan} {ten}: còn {phan:.2f} % mask nằm trên tóc chắc"

    # PHẦN 2 — ở tầng ẢNH RA. Ở đây lớp tóc phải là lớp của MẢNH CẮT, vì pipeline chạy trên đó.
    chac = _toc_engine(src, faces, _BAT) > 0.5
    a = _render(path, MK100, _TAT)
    b = _render(path, MK100, _BAT)
    da = np.abs(a.astype(np.float32) - _render(path, {}, _TAT).astype(np.float32)).max(axis=2) * 255.0
    db = np.abs(b.astype(np.float32) - _render(path, {}, _BAT).astype(np.float32)).max(axis=2) * 255.0
    assert float(da[chac].max()) > 8.0, f"cửa TẮT: Δ trên tóc chỉ {float(da[chac].max()):.2f}/255"
    assert float(db[chac].max()) == 0.0, f"cửa BẬT: Δ trên tóc còn {float(db[chac].max()):.2f}/255"
    # ĐỐI CHỨNG: ngoài vùng tóc, hai bên vẫn phải vẽ thật.
    assert float(db[~chac].max()) > 20.0, "cửa BẬT: phấn/kẻ tắt luôn cả ngoài vùng tóc"


# --------------------------------------------------------------------------------------
# 4 · thiếu model ⇒ suy giảm, không hỏng
# --------------------------------------------------------------------------------------

def test_4_no_segmenter_means_no_gate():
    src, faces = _fx(DEMO / "demo_train_1.JPG")
    face = faces[0]
    mc = masks.MaskCache(src, face, _BAT)
    mc._cache["makeup:hair_alpha"] = None              # segmenter không dùng được
    assert makeup._eye_occluder(mc) is None, "thiếu lớp tóc mà cửa vẫn trả một mảng"
    lid, lin = _masks_cua(mc, "l", _BAT)
    mc2 = masks.MaskCache(src, face, _TAT)
    lid0, lin0 = _masks_cua(mc2, "l", _TAT)
    assert np.array_equal(lid, lid0) and np.array_equal(lin, lin0), \
        "thiếu model mà mask vẫn khác đường cũ — đang đoán chỗ có tóc"


# --------------------------------------------------------------------------------------
# 5 · MẮT NHỎ (G2) — nét kẻ không được tắt ở IPD nhỏ
# --------------------------------------------------------------------------------------

def test_5_small_eye_line_survives():
    path = DEMO / "demo_train_1.JPG"
    moc = None
    for le in (900, 300, 220):
        src, faces = _fx(path, le)
        face = faces[0]
        ipd = float(face.ipd)
        mc = masks.MaskCache(src, face, _BAT)
        _, lin = _masks_cua(mc, "l", _BAT)
        dinh = float(lin.max())
        dt = float(lin.sum()) / ipd ** 2
        assert dinh >= 0.99, f"@{le}px (IPD {ipd:.0f}): đỉnh mask nét kẻ chỉ {dinh:.3f} — nét đã nhoè hết"
        if moc is None:
            moc = dt
        else:
            assert dt >= 0.6 * moc, (
                f"@{le}px (IPD {ipd:.0f}): diện tích nét kẻ {dt:.5f} IPD² so với {moc:.5f} ở 900px "
                f"— nét TEO theo khổ, `px()` sàn 1 không cứu nổi")
        b = _render(path, MK100, _BAT, le)
        g = _render(path, {}, _BAT, le)
        d = np.abs(b.astype(np.float32) - g.astype(np.float32)).max() * 255.0
        assert d >= 40.0, f"@{le}px (IPD {ipd:.0f}): Δ đỉnh chỉ {d:.1f}/255 — thanh kẻ câm ở mắt nhỏ"
    # ĐỐI CHỨNG: thanh 0 ở CHÍNH khổ nhỏ nhất ⇒ 0 pixel đổi.
    src, faces = _fx(path, 220)
    z = _render(path, {"eyeshadow": {"amount_l": 0, "amount_r": 0}}, _BAT, 220)
    assert np.array_equal(z, _render(path, {}, _BAT, 220)), "@220px: thanh 0 mà ảnh vẫn đổi"


# --------------------------------------------------------------------------------------
# 6 · `zone()` vẫn là giá đỡ ĐÚNG sau khi có cửa (gate 3 của son)
# --------------------------------------------------------------------------------------

def test_6_zone_still_covers_support():
    path = CORPUS / "04100.png"
    if not path.exists():
        path = DEMO / "demo_train_1.JPG"
    src, faces = _fx(path)
    face = faces[0]
    mc = masks.MaskCache(src, face, _BAT)
    p = RetouchParams.from_dict({"makeup": MK100})
    # Ngưỡng 1e-5 là ĐÚNG ngưỡng mà `test_makeup_eyeliner` gate 6 dùng — không được siết chặt hơn
    # ở đây: giá đỡ render là `mask × amount × makeup_lid_max`, tức luôn NHỎ HƠN `zone`, nên một
    # ngưỡng chặt hơn sẽ tố cáo chính vành mềm hợp lệ thành «rò ra ngoài».
    z = makeup.zone(p.makeup, mc) > 1e-5
    a = makeup.apply(src, face, p.makeup, _BAT, mc)
    d = np.abs(a.astype(np.float32) - src.astype(np.float32)).max(axis=2)
    assert float(d[~z].max()) == 0.0, f"Δ ngoài makeup.zone = {float(d[~z].max()) * 255:.2f}/255"
    assert float(d[z].max()) > 0.0, "zone rỗng hoặc không vẽ gì — phép thử vô nghĩa"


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
