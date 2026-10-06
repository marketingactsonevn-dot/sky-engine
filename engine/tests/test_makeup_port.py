# -*- coding: utf-8 -*-
"""
PORT GPUPixel VÀO SON · MÁ HỒNG (05/09, lệnh «dùng mã mở, đừng tự code») — máy canh.

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python engine/tests/test_makeup_port.py

=================================================================================================
VÌ SAO CÓ FILE NÀY
=================================================================================================
A measured survey showed two places where open source does BETTER than ours:
  · LIPS — the old path kept L* unchanged, so brick red (L* 41) at amount 100 gave lips at L* 55
    with brick-red a*/b*: the eye reads CORAL ORANGE, ΔE to swatch 16–17. GPUPixel multiplies, so
    lightness follows the lipstick — but whole-block multiply kills texture (gradient correlation
    0.50–0.80). Only the low-frequency part of multiply is ported (`makeup._lips`, knob
    `makeup_lum_follow`).
  · BLUSH — their powder spot fades in EVERY direction; ours had only a vertical Gaussian window, so
    powder ran to the nose wing and stopped at the cheek-region edge. A horizontal Gaussian is ported
    (`makeup.blush_field`, `makeup_blush_spread_u`).

Mọi phép có CHỨNG ĐỐI CHIẾU (một ca 0, một ca khác 0), và các phép «qua pipeline» gọi
`pipeline.apply` THẬT — bài học `lip_flakes`: hàm con xanh mà thanh trượt câm.

=================================================================================================
TÁM LỜI HỨA
=================================================================================================
  1 · preset mặc định / son amount 0 ⇒ ảnh ra TRÙNG BIT qua pipeline (núm mới không rò).
  2 · `makeup_lum_follow` = 0 is EXACTLY the old L*-preserving path: core lip median L* moves < 0.5
      at amount 100.
  3 · follow mặc định, đỏ gạch 100: ΔE tới swatch THẤP hơn follow=0 ≥ 3, L* trung vị lõi hạ ≥ 4;
      hồng đào (#EF9E8A) 100: L* trung vị hạ < 6 — son nhạt KHÔNG tối đi (multiply với màu sáng
      gần như là phép đồng nhất, đó là toàn bộ lý do chọn multiply chứ không phải «kéo L* về L*
      của swatch»).
  4 · vân môi sống: trong lõi ĐÃ CO, tương quan gradient L* ≥ 0.95 và tần cao ≥ 0.90 ở amount 100
      (gate 4 canh 0.98 ở amount 70 — đây là trần).
  5 · răng Δ = 0 TUYỆT ĐỐI (demo_train_27, răng lộ nhiều nhất bộ) — đổi L* không được đụng
      lớp khoá răng; và Δ ngoài `makeup.zone` = 0 qua pipeline.
  6 · má hồng: `spread_u` mặc định cho mép THOAI HƠN `spread_u` = 0 (bản 02/08) — độ dốc mép
      max|∇Δ|/maxΔ nhỏ hơn — mà vẫn phủ ≥ 85 % vùng má, Δ lòng mắt = 0, kết cấu má giữ (Laplacian
      corr ≥ 0.95), và Δ ngoài `zone` = 0 qua pipeline.
  7 · preview 900 vs xuất 1600: L* trung vị lõi hạ (follow) lệch nhau < 1.5 L* — bán kính theo
      IPD nên hai khổ phải ra cùng một đôi môi.
  8 · MK-01 — son TRẦM ở 100 đòi màu ngoài gam sRGB ở khe môi/khoé miệng; đường cũ kẹp
      TỪNG KÊNH ⇒ L* khe môi bị nâng và sắc độ trượt. Trên đúng những pixel «đòi» ngoài gam: ảnh ra
      phải giữ L* (|ΔL*| tb ≤ 0.6) và sắc độ (lệch tb ≤ 1.0°); ĐỐI CHỨNG DƯƠNG cùng pixel, núm = 0:
      |ΔL*| tb ≥ 1.0 — máy đo thấy được lỗi cũ. Son nhạt (hồng đào) ≥ 97 % lõi không đổi quá
      0.5/255; núm 0 KHÔNG gọi bộ giới hạn (đường cũ từng bit); amount 1 lệch đường cũ ≤ 1/255
      (liên tục về ảnh gốc); ngoài giá đỡ son Δ = 0.
"""
from __future__ import annotations

import sys
import traceback
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, faceparse, faceregions, landmarks, makeup, masks, pipeline, tuning  # noqa: E402
from retouch.params import MakeupParams, RetouchParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
IMGS = ("demo_train_1.JPG", "demo_train_19.JPG", "demo_train_27.JPG")
_T = tuning.EngineTuning()
_FX: dict = {}
DO_GACH = [47 / 255, 64 / 255, 168 / 255]       # BGR #A8402F — mặc định LipsParams
HONG_DAO = [138 / 255, 158 / 255, 239 / 255]    # BGR #EF9E8A — swatch má, dùng làm son nhạt


def _fx(name: str, size: int = 900):
    key = (name, size)
    if key not in _FX:
        src = core.imread(str(DEMO / name))
        assert src is not None, f"thiếu ảnh demo: {name}"
        h, w = src.shape[:2]
        sc = min(1.0, size / max(h, w))
        bgr = core.to_float(cv2.resize(src, (max(1, round(w * sc)), max(1, round(h * sc))),
                                       interpolation=cv2.INTER_AREA))
        faces = landmarks.detect(bgr, oval_points=_T.oval_points)
        assert faces, f"không dò được mặt: {name}"
        _FX[key] = (bgr, faces[0], masks.MaskCache(bgr, faces[0], _T))
    return _FX[key]


def _t(**kw) -> tuning.EngineTuning:
    t = tuning.EngineTuning()
    for k, v in kw.items():
        setattr(t, k, v)
    return t


def _son(amount: float, color=None) -> MakeupParams:
    p = MakeupParams()
    p.lips.amount = amount
    if color is not None:
        p.lips.color = list(color)
    return p


def _ma(amount: float) -> MakeupParams:
    p = MakeupParams()
    p.blush.amount_l = p.blush.amount_r = amount
    return p


def _delta(a, b) -> np.ndarray:
    return np.abs(a.astype(np.float32) - b.astype(np.float32)).max(axis=2) * 255.0


def _core_er(mc) -> np.ndarray:
    # Co ≥ 2 px để mép mask không lọt vào chân Sobel 3×3 — cùng lý do `_lip_core_eroded` ở gate 4.
    core_ = makeup.lip_mask(mc) > 0.5
    r = max(2 * core.px(mc.face.ipd, float(_T.makeup_lip_feather)), 2)
    er = cv2.erode(core_.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))) > 0
    return er if int(er.sum()) >= 200 else core_


def _L(bgr) -> np.ndarray:
    return core.to_lab(bgr)[:, :, 0]


def _dE_swatch(out, sel, color) -> float:
    lab = core.to_lab(out)
    tgt = cv2.cvtColor(np.asarray(color, np.float32).reshape(1, 1, 3), cv2.COLOR_BGR2Lab)[0, 0]
    d = lab[sel] - tgt[None, :]
    return float(np.sqrt((d * d).sum(axis=1)).mean())


def _grad_corr(b0, b1, sel) -> float:
    def g(x):
        L = _L(x)
        return np.hypot(cv2.Sobel(L, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(L, cv2.CV_32F, 0, 1, ksize=3))
    a, b = g(b0)[sel], g(b1)[sel]
    return float(np.corrcoef(a, b)[0, 1]) if a.std() > 1e-6 and b.std() > 1e-6 else 1.0


def _hf_ratio(b0, b1, sel, r) -> float:
    def hf(x):
        L = _L(x)
        return (L - core.blur(L, r))[sel]
    return float(hf(b1).std() / max(float(hf(b0).std()), 1e-6))


def _poly(shape, pts) -> np.ndarray:
    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.round(np.asarray(pts)).astype(np.int32)], 255)
    return m > 0


def _mep_doc(d: np.ndarray) -> float:
    """Độ dốc mép của trường Δ: max|∇(blur Δ)| / max Δ — cao là mép nhìn ra."""
    ds = core.blur(d, 5)
    gd = np.hypot(cv2.Sobel(ds, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(ds, cv2.CV_32F, 0, 1, ksize=3))
    return float(gd.max() / max(float(d.max()), 1e-6))


# --------------------------------------------------------------------------------------


def test_1_default_and_zero_amount_are_bit_perfect():
    for name in IMGS:
        bgr, face, _ = _fx(name)
        base = pipeline.apply(bgr, RetouchParams.from_dict({}), _T, faces=[face])
        assert np.array_equal(bgr, base), f"{name}: preset mặc định đổi pixel"
        khong = pipeline.apply(bgr, RetouchParams.from_dict(
            {"makeup": {"lips": {"amount": 0}, "blush": {"amount_l": 0, "amount_r": 0}}}), _T, faces=[face])
        assert np.array_equal(bgr, khong), f"{name}: amount 0 vẫn đổi pixel"


def test_2_follow_zero_is_the_v230_path():
    for name in IMGS:
        bgr, face, mc = _fx(name)
        sel = _core_er(mc)
        out = makeup.apply(bgr, face, _son(100), _t(makeup_lum_follow=0.0), mc)
        dL = float(np.median(_L(out)[sel]) - np.median(_L(bgr)[sel]))
        assert abs(dL) < 0.5, f"{name}: follow=0 mà L* trung vị lõi đổi {dL:+.2f}"
        assert float(_delta(bgr, out).max()) > 20.0, f"{name}: đối chứng — son 100 không đổi gì?"


def test_3_luminance_follows_the_swatch_but_pale_shades_stay_bright():
    for name in IMGS:
        bgr, face, mc = _fx(name)
        sel = _core_er(mc)
        L0 = float(np.median(_L(bgr)[sel]))
        cu = makeup.apply(bgr, face, _son(100), _t(makeup_lum_follow=0.0), mc)
        moi = makeup.apply(bgr, face, _son(100), _T, mc)
        de_cu, de_moi = _dE_swatch(cu, sel, DO_GACH), _dE_swatch(moi, sel, DO_GACH)
        # Đo 05/09 @900px: ΔE 17.4/17.2/16.1 → 10.7/10.4/11.6 (lệch 4.5–6.8) — sàn 3.
        assert de_moi <= de_cu - 3.0, f"{name}: ΔE tới swatch {de_cu:.1f} → {de_moi:.1f}, chưa gần swatch hơn"
        dL = float(np.median(_L(moi)[sel])) - L0
        # Đo: −11.4 / −11.3 / −9.7 L* — sàn 4.
        assert dL <= -4.0, f"{name}: đỏ gạch 100 mà L* lõi chỉ đổi {dL:+.2f}"
        nhat = makeup.apply(bgr, face, _son(100, HONG_DAO), _T, mc)
        dL_nhat = float(np.median(_L(nhat)[sel])) - L0
        # Đo: −4.6 / −4.6 / −3.4 L* — trần 6. Multiply với màu sáng gần như là đồng nhất.
        assert -6.0 < dL_nhat <= 0.5, f"{name}: hồng đào 100 làm môi tối {dL_nhat:+.2f} L* — son nhạt phải sáng"


def test_4_lip_texture_lives_at_full_amount():
    for name in IMGS:
        bgr, face, mc = _fx(name)
        sel = _core_er(mc)
        out = makeup.apply(bgr, face, _son(100), _T, mc)
        c = _grad_corr(bgr, out, sel)
        hf = _hf_ratio(bgr, out, sel, core.px(face.ipd, 0.03))
        # Đo 05/09 @900px, amount 100: corr 0.980–0.999, tần cao 0.975–1.000 (lõi đã co ≥ 2 px).
        assert c >= 0.95, f"{name}: vân môi chết ở 100 — corr {c:.4f}"
        assert hf >= 0.90, f"{name}: tần cao môi còn {100 * hf:.1f} % ở 100"


def test_5_teeth_untouched_and_nothing_outside_zone():
    for name in IMGS:
        bgr, face, mc = _fx(name)
        h, w = mc.shape
        p = RetouchParams.from_dict({"makeup": {"lips": {"amount": 100}}})
        out = pipeline.apply(bgr, p, _T, faces=[face])
        d = _delta(bgr, out)
        par = mc.parse
        if par is not None:
            teeth = par.alpha((h, w), faceparse.TEETH, guide=bgr, ipd=float(face.ipd)) > 0.5
            if teeth.any():
                assert float(d[teeth].max()) == 0.0, f"{name}: son dính răng {float(d[teeth].max()):.3f}/255"
        box = pipeline._crop_for(bgr.shape[:2], face, _T, p)
        sub, sub_face = pipeline._crop(bgr, face, box)
        z = np.zeros((h, w), np.float32)
        z[box[0], box[1]] = makeup.zone(p.makeup, masks.MaskCache(sub, sub_face, _T))
        assert float(d[z <= 1e-5].max()) == 0.0, f"{name}: son rò ngoài zone {float(d[z <= 1e-5].max()):.3f}/255"
        assert float(d.max()) > 20.0, f"{name}: đối chứng — son 100 qua pipeline không đổi gì?"
    # Ảnh có răng thật sự phải có mặt trong bộ — nếu không phép «răng = 0» là phép rỗng.
    _, _, mc27 = _fx("demo_train_27.JPG")
    t27 = mc27.parse.alpha(mc27.shape, faceparse.TEETH, guide=mc27.bgr, ipd=float(mc27.face.ipd)) > 0.5
    assert int(t27.sum()) > 100, "demo_train_27 mất lớp răng — phép 5 thành phép rỗng"


def test_6_blush_fades_in_every_direction():
    for name in IMGS:
        bgr, face, mc = _fx(name)
        h, w = mc.shape
        eyes = _poly((h, w), faceregions.region_polygon(face, "eye_l")) | _poly((h, w), faceregions.region_polygon(face, "eye_r"))
        sel = np.maximum(mc.frame_region("cheek_l", 0.35), mc.frame_region("cheek_r", 0.35)) > 0.5
        cu = makeup.apply(bgr, face, _ma(100), _t(makeup_blush_spread_u=0.0), mc)
        moi = makeup.apply(bgr, face, _ma(100), _T, mc)
        d_cu, d_moi = _delta(bgr, cu), _delta(bgr, moi)
        # Đo 05/09: độ dốc mép 0.889/1.205/1.280 → 0.550/0.835/1.145.
        assert _mep_doc(d_moi) < _mep_doc(d_cu), f"{name}: mép má không thoai hơn ({_mep_doc(d_cu):.3f} → {_mep_doc(d_moi):.3f})"
        phu = float((d_moi > 4.0).sum() / max(int(sel.sum()), 1))
        assert phu >= 0.85, f"{name}: phấn chỉ phủ {100 * phu:.0f} % vùng má"       # đo 94–96 %
        assert float(d_moi[eyes].max()) == 0.0, f"{name}: má hồng rơi vào lòng mắt"
        g0 = cv2.Laplacian(_L(bgr), cv2.CV_32F)[sel]
        g1 = cv2.Laplacian(_L(moi), cv2.CV_32F)[sel]
        corr = float(np.corrcoef(g0, g1)[0, 1])
        assert corr >= 0.95, f"{name}: kết cấu má không còn khớp ({corr:.4f})"        # đo 0.994–0.996
        # Qua pipeline: Δ ngoài zone = 0 (zone phải đọc cùng `spread_u`).
        p = RetouchParams.from_dict({"makeup": {"blush": {"amount_l": 100, "amount_r": 100}}})
        out = pipeline.apply(bgr, p, _T, faces=[face])
        box = pipeline._crop_for(bgr.shape[:2], face, _T, p)
        sub, sub_face = pipeline._crop(bgr, face, box)
        z = np.zeros((h, w), np.float32)
        z[box[0], box[1]] = makeup.zone(p.makeup, masks.MaskCache(sub, sub_face, _T))
        dp = _delta(bgr, out)
        assert float(dp[z <= 1e-5].max()) == 0.0, f"{name}: má rò ngoài zone {float(dp[z <= 1e-5].max()):.3f}/255"
        assert float(dp[z > 0.5].mean()) >= 2.0, f"{name}: đối chứng — má 100 qua pipeline gần như không đổi"


def test_7_preview_and_export_darken_the_same_lip():
    for name in IMGS:
        drops = []
        for size in (900, 1600):
            bgr, face, mc = _fx(name, size)
            sel = _core_er(mc)
            out = makeup.apply(bgr, face, _son(100), _T, mc)
            drops.append(float(np.median(_L(out)[sel]) - np.median(_L(bgr)[sel])))
        assert abs(drops[0] - drops[1]) < 1.5, f"{name}: L* hạ {drops[0]:+.2f} @900 vs {drops[1]:+.2f} @1600"


DO_RUOU = [49 / 255, 34 / 255, 123 / 255]      # BGR #7B2231 — «Wine Red» trong APP_LIP_COLORS


def _doi_va_ra(bgr, face, mc, p):
    """(Lab «đòi» trên giá đỡ son, ảnh ra đường MỚI, ảnh ra đường CŨ núm 0, số lần bộ giới hạn bị gọi ở núm 0)."""
    that = makeup._gamut_limit
    so = {"doi": None, "goi": 0}

    def rinh(lab_new, lab_src, knee):
        so["doi"] = lab_new.copy()
        so["goi"] += 1
        return that(lab_new, lab_src, knee)

    makeup._gamut_limit = rinh
    try:
        moi = makeup.apply(bgr, face, p, _T, mc)
        so["goi"] = 0
        cu = makeup.apply(bgr, face, p, _t(makeup_gamut_knee=0.0), mc)
    finally:
        makeup._gamut_limit = that
    return so["doi"], moi, cu, so["goi"]


def _ngoai_gam(lab_n3) -> np.ndarray:
    L = lab_n3[:, 0]
    low = L <= 7.9996248
    fy = np.where(low, 7.787 * (L / 903.3) + 16.0 / 116.0, (L + 16.0) / 116.0).astype(np.float32)
    Y = np.where(low, L / 903.3, fy ** 3).astype(np.float32)
    return ~makeup._lab_in_gamut(fy, Y, lab_n3[:, 1], lab_n3[:, 2])


def _lech_sac(g, w) -> np.ndarray:
    d = np.degrees(np.arctan2(g[:, 2], g[:, 1]) - np.arctan2(w[:, 2], w[:, 1]))
    return np.abs((d + 180.0) % 360.0 - 180.0)


def test_8_dark_shades_keep_crease_depth_and_hue():
    da_do = 0
    for name in IMGS:
        bgr, face, mc = _fx(name)
        # CÙNG giá đỡ mà `_lips` ghi lên (gồm vành lan `edge_soft` mặc định) — Lab «đòi» rình được
        # là mảng N×3 xếp theo đúng mặt nạ này.
        sel = makeup.lip_mask_soft(mc, MakeupParams().lips.edge_soft) > 1e-5
        loi = (makeup.lip_mask(mc) > 0.5)[sel]
        for ten, mau in (("đỏ rượu", DO_RUOU), ("đỏ gạch", DO_GACH)):
            doi, moi, cu, goi_o_0 = _doi_va_ra(bgr, face, mc, _son(100, mau))
            assert goi_o_0 == 0, f"{name}/{ten}: núm 0 mà bộ giới hạn gam vẫn chạy — không còn là đường cũ từng bit"
            ng = _ngoai_gam(doi) & loi
            # Đo 18/09 @900px: 2.7–4.7 % lõi (158–270 px) «đòi» màu ngoài gam ở 100.
            assert int(ng.sum()) >= 40, f"{name}/{ten}: chỉ {int(ng.sum())} px ngoài gam — phép 8 thành phép rỗng"
            w = doi[ng]
            g_moi, g_cu = core.to_lab(moi)[sel][ng], core.to_lab(cu)[sel][ng]
            dL_moi = float(np.abs(g_moi[:, 0] - w[:, 0]).mean())
            dL_cu = float(np.abs(g_cu[:, 0] - w[:, 0]).mean())
            sac_moi = float(_lech_sac(g_moi, w).mean())
            # Đo: |ΔL*| cũ 1.82–2.26 → mới 0.07–0.25; lệch sắc cũ 2.4–5.2° → mới 0.14–0.52°.
            assert dL_cu >= 1.0, f"{name}/{ten}: đối chứng dương — đường cũ chỉ lệch {dL_cu:.2f} L*, máy đo mù?"
            assert dL_moi <= 0.6, f"{name}/{ten}: khe môi vẫn bị nâng {dL_moi:.2f} L* (cũ {dL_cu:.2f})"
            assert sac_moi <= 1.0, f"{name}/{ten}: sắc độ lệch {sac_moi:.2f}° ở vùng ngoài gam"
            d = _delta(moi, cu)
            assert float(d[~sel].max()) == 0.0, f"{name}/{ten}: bộ giới hạn gam rò ngoài giá đỡ son"
            da_do += 1
        # Son NHẠT: gần như không pixel nào đổi (đo 0.9–2.1 % lõi — toàn pixel khe miệng L* < 10).
        _, nhat_moi, nhat_cu, _ = _doi_va_ra(bgr, face, mc, _son(100, HONG_DAO))
        doi_nhat = float((_delta(nhat_moi, nhat_cu)[sel][loi] > 0.5).mean())
        assert doi_nhat <= 0.03, f"{name}: hồng đào 100 mà {100 * doi_nhat:.1f} % lõi đổi vì bộ giới hạn gam"
        # Liên tục về ảnh gốc: amount 1 — bộ giới hạn không được tự tạo một bậc ở mép thang.
        _, it_moi, it_cu, _ = _doi_va_ra(bgr, face, mc, _son(1, DO_RUOU))
        assert float(_delta(it_moi, it_cu).max()) <= 1.0, \
            f"{name}: amount 1 mà đường mới lệch đường cũ {float(_delta(it_moi, it_cu).max()):.2f}/255"
    assert da_do == 2 * len(IMGS)


def test_9_every_notch_of_the_gamut_knob_does_something():
    """
    KHÔNG ĐƯỢC CÓ VỊ TRÍ CHẾT TRÊN MỘT CÁI NÚM. `makeup_gamut_knee` khai 0.0–1.0 bước 0.05, nên
    Control Center vẽ 21 nấc. Bản đầu kẹp `np.clip(knee, 0.5, 1.0)` ngay đầu `_gamut_limit`: chín
    nấc 0.05–0.45 ra ảnh TRÙNG BIT với 0.50 — người sửa máy kéo qua chín nấc thấy ảnh đứng yên rồi
    bất ngờ gặp một vách ở đúng 0.05 (từ đường cũ sang gối 0.5). Help của núm còn đi MÔ TẢ cái tật
    ấy («0 < núm < 0.5 được coi là 0.5») thay vì sửa.

    Phép này ĐỎ trên bản kẹp và XANH sau khi bỏ kẹp. Nó đòi ba điều, vì «khác nhau» chưa đủ:
      1. các nấc 0.05 · 0.15 · 0.30 · 0.45 · 0.50 đôi một KHÁC nhau (không nấc nào chết);
      2. ĐƠN ĐIỆU: núm càng thấp, chroma trung vị trong lõi môi càng thấp — núm phải có một
         nghĩa, không phải một mớ số ngẫu nhiên;
      3. núm 0 vẫn là đường CŨ từng bit (`_gamut_limit` không được gọi) — cửa A/B còn nguyên.
    """
    bgr, face, mc = _fx(IMGS[0])
    sel = makeup.lip_mask(mc) > 0.5
    nam = (0.05, 0.15, 0.30, 0.45, 0.50)
    anh, chroma = {}, {}
    for k in nam:
        out = makeup.apply(bgr, face, _son(100, DO_RUOU), _t(makeup_gamut_knee=k), mc)
        anh[k] = out
        lab = core.to_lab(out)[sel]
        chroma[k] = float(np.median(np.hypot(lab[:, 1], lab[:, 2])))
    for i, a in enumerate(nam):
        for b in nam[i + 1:]:
            assert not np.array_equal(anh[a], anh[b]), \
                f"núm {a} và {b} ra ảnh TRÙNG BIT — nấc chết trên núm (chroma {chroma[a]:.3f})"
    truoc = None
    for k in nam:
        if truoc is not None:
            assert chroma[k] >= truoc - 1e-4, \
                f"núm {k}: chroma {chroma[k]:.3f} < nấc thấp hơn {truoc:.3f} — núm không đơn điệu"
        truoc = chroma[k]
    # …và cả DẢI phải đi được một quãng NHÌN THẤY ĐƯỢC, không chỉ khác bit. Đo 18/09 (demo_train_1,
    # đỏ rượu 100, so với chính nấc 0.50): Δ đỉnh 4.3/255 ở núm 0.05 · 1.1 ở 0.45 · 5.1 ở 0.70 ·
    # 12.2 ở 1.00. Ghi thẳng giới hạn đã đo: dưới ~0.25 núm TIỆM CẬN chứ không tắt — sàn-theo-pixel
    # (chroma gốc của chính pixel ấy) đã nắm quyền, nên hạ tiếp gần như không đổi thêm. Đó là một
    # đường cong bão hoà, khác hẳn cái kẹp cũ biến chín nấc thành BẢN SAO BIT của 0.50.
    xa = makeup.apply(bgr, face, _son(100, DO_RUOU), _t(makeup_gamut_knee=1.0), mc)
    gan = makeup.apply(bgr, face, _son(100, DO_RUOU), _t(makeup_gamut_knee=0.25), mc)
    bien = float(_delta(xa, gan).max())
    assert bien > 5.0, f"cả dải 0.25→1.00 chỉ lệch {bien:.2f}/255 — núm vẫn gần như chết"
    # Núm 0 = đường CŨ từng bit: bộ giới hạn không được gọi lần nào.
    _, _, _, goi_o_0 = _doi_va_ra(bgr, face, mc, _son(100, DO_RUOU))
    assert goi_o_0 == 0, "núm 0 mà bộ giới hạn gam vẫn chạy"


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
