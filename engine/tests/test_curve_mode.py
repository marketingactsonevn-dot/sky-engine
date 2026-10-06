#!/usr/bin/env python3
"""
GATE «CHẾ ĐỘ ÁP ĐƯỜNG CONG» — HM-RT-04. Gom trong `npm run check:retouch:curve:mode`.

`CurveParams.mode`: "standard" (mặc định — từng kênh, như mọi bản trước) · "filmlike" (giữ sắc độ) ·
"luminance" (chỉ đổi độ sáng). Xem khối «CHẾ ĐỘ ÁP ĐƯỜNG CONG» trong `retouch/tonecurve.py`.

SÁU VIỆC, MỖI VIỆC MỘT CÁCH HỎNG CÓ THẬT:

  A · IDENTITY. Mode vắng / "standard" / giá trị lạ ⇒ `apply_tone` TRÙNG BIT thân cũ (`build_lut` →
      `apply_lut`, chép nguyên văn ngay dưới) trên 60 bộ Levels + Curves ngẫu nhiên. Đối chứng dương mỗi
      lượt: cùng phép so với "filmlike" LỆCH ở mọi bộ có đường tông ≠ đường chéo (phép so không mù). Đường
      tông là đường chéo (chỉ Levels / chỉ R-G-B) ⇒ ba chế độ trùng bit (đi thẳng đường một bảng).
  B · ĐÚNG TOÁN, so với bản tham chiếu VIẾT RIÊNG (float64, từng pixel): filmlike = RGBTone của RawTherapee
      (sắp max/med/min, med' nội suy); luminance = SetLum + ClipColor TUẦN TỰ của W3C. Filmlike giữ tỉ số sắc
      độ HSV (med−min)/(max−min) — đối chứng: "standard" làm lệch nó. Luminance: độ sáng ra = f(Y), chênh lệch
      kênh giữ nguyên khi trong gam. Ảnh xám: ba chế độ TRÙNG BIT (đặc tả đòi ±1e-6).
  C · MATTE (đường nhấc chân đen — look cưới hay dùng): luminance KHÔNG nhân nhiễu vùng tối thành màu.
      Đối chứng: công thức nhân Y'/Y của RawTherapee nhân chênh lệch kênh của cùng pixel lên > 30×.
  D · CHUỖI: thứ tự ba nấc; `pipeline.apply` ĐỌC trường (filmlike ≠ standard); xem thử (`quality="fast"`) =
      xuất (`"exact"`) từng bit ở cả ba chế độ; khối LUT kéo (`lut_keo.khoi_mau`) đọc trường.
  E · KÉO TRÊN ẢNH (HM-RT-09): ba điểm cắt theo chế độ (đầu vào HSL = đúng `apply_tone`); `truocCurve.x` =
      độ sáng Rec.709 ở "luminance", trung bình ba kênh ở hai chế độ kia.
  F · APP ↔ ENGINE: `CURVE_MODES` của `CurveEditor.tsx` == `tonecurve.CURVE_MODES` (cùng thứ tự); union
      `CurveMode` của `types.ts`; `TEMPLATE.curve.mode` = phần tử đầu; `CURVE_MODE_LABEL` của `ColorPanel` đủ
      khoá; ba nhãn có bản Việt trong `i18n.retouch.ts`.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_curve_mode.py -q
"""
from __future__ import annotations

import dataclasses
import re
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT.parent / "app" / "src"
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import color, lay_mau, lut_keo, pipeline, tonecurve  # noqa: E402
from retouch.params import CurveParams, RetouchParams  # noqa: E402

S_CURVE = [0.0, 0.0, 0.25, 0.18, 0.75, 0.84, 1.0, 1.0]
MATTE = [0.0, 0.10, 0.25, 0.26, 1.0, 0.97]


def _cu(bgr: np.ndarray, lv, cv_) -> np.ndarray:
    """`tonecurve.apply_tone` VERBATIM as before HM-RT-04 — the bit-identical ruler."""
    lut = tonecurve.build_lut(lv, cv_)
    if lut is None:
        return bgr
    return tonecurve.apply_lut(bgr, lut)


def _cong(mode: str = "standard", **kw) -> CurveParams:
    return dataclasses.replace(CurveParams(), mode=mode, **kw)


@pytest.fixture(scope="module")
def anh() -> np.ndarray:
    """Ảnh thử 160×96: quét sắc độ × ba mức bão hoà × tám mức sáng + dải xám + vài pixel gần đen/gần trắng."""
    n = 160
    hsv = np.zeros((72, n, 3), np.float32)
    hsv[..., 0] = np.linspace(0.0, 360.0, n, endpoint=False, dtype=np.float32)[None, :]
    hang = np.arange(72)
    hsv[..., 1] = (0.15 + 0.35 * ((hang // 8) % 3))[:, None]
    hsv[..., 2] = (0.04 + 0.95 * (hang % 8) / 7.0)[:, None]
    mau = cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)
    xam = np.repeat(np.linspace(0.0, 1.0, 24 * n, dtype=np.float32).reshape(24, n)[..., None], 3, axis=2)
    return np.ascontiguousarray(np.clip(np.vstack([mau, xam]), 0.0, 1.0))


def _bo_ngau_nhien(rng: np.random.Generator) -> RetouchParams:
    d: dict = {}
    if rng.random() < 0.5:
        d["levels"] = {"in_black": float(rng.integers(0, 40)), "in_white": float(rng.integers(215, 256)),
                       "gamma": round(float(rng.uniform(0.7, 1.4)), 2),
                       "channel": str(rng.choice(["rgb", "rgb", "r", "g", "b"]))}
    c: dict = {}
    if rng.random() < 0.75:
        x = float(rng.uniform(0.2, 0.8))
        c["rgb"] = [0.0, float(rng.uniform(0, 0.1)), round(x, 3), round(float(np.clip(x + rng.normal(0, 0.1), 0, 1)), 3), 1.0, 1.0]
    if rng.random() < 0.35:
        c.update({f: float(rng.integers(-100, 101)) for f in ("para_highlights", "para_lights", "para_darks", "para_shadows")})
    for k in ("r", "g", "b"):
        if rng.random() < 0.25:
            c[k] = [0.0, 0.0, 0.5, round(float(rng.uniform(0.4, 0.6)), 3), 1.0, 1.0]
    d["curve"] = c
    return RetouchParams.from_dict(d)


def _co_duong_tong(cv_: CurveParams) -> bool:
    cheo = [0.0, 0.0, 1.0, 1.0]
    return tonecurve.build_lut(None, dataclasses.replace(cv_, r=cheo, g=list(cheo), b=list(cheo))) is not None


# =================================================================================================
# A · IDENTITY
# =================================================================================================


def test_mac_dinh_la_standard_va_gia_tri_la_ve_standard():
    assert CurveParams().mode == "standard" == tonecurve.CURVE_MODES[0]
    assert RetouchParams.from_dict({}).curve.mode == "standard"
    for la in ("Film-like", "LUMINANCE", "", None, 3):
        assert tonecurve.curve_mode(_cong(mode=la)) == "standard", la          # type: ignore[arg-type]
    assert tonecurve.curve_mode(None) == "standard"
    # Công thức cũ (không có khoá mode trong JSON) mở ra đúng mặc định.
    assert RetouchParams.from_dict({"curve": {"rgb": S_CURVE}}).curve.mode == "standard"


def test_standard_trung_bit_than_cu_va_doi_chung_duong(anh):
    rng = np.random.default_rng(2604)
    so, co_tong, lech_film = 0, 0, 0
    for _ in range(60):
        p = _bo_ngau_nhien(rng)
        cu = _cu(anh, p.levels, p.curve).tobytes()
        for m in (None, "standard", "khong-co-che-do-nay"):
            cv_ = p.curve if m is None else dataclasses.replace(p.curve, mode=m)
            moi = tonecurve.apply_tone(anh, p.levels, cv_)
            assert moi.tobytes() == cu, f"mode={m!r} lệch thân cũ: {dataclasses.asdict(p.curve)}"
            so += 1
        buoc = tonecurve.build_tone(p.levels, p.curve)
        lut = tonecurve.build_lut(p.levels, p.curve)
        assert (buoc == () and lut is None) or (len(buoc) == 1 and buoc[0][0] == "lut"
                                                 and buoc[0][1].tobytes() == lut.tobytes())
        # ĐỐI CHỨNG DƯƠNG: phép so trên không mù — filmlike lệch ở mọi bộ có đường tông.
        if _co_duong_tong(p.curve):
            co_tong += 1
            film = tonecurve.apply_tone(anh, p.levels, dataclasses.replace(p.curve, mode="filmlike"))
            lech_film += int(film.tobytes() != cu)
    assert so == 180 and co_tong >= 30 and lech_film == co_tong, (so, co_tong, lech_film)


def test_duong_tong_cheo_thi_ba_che_do_trung_bit(anh):
    """Chỉ Levels / chỉ đường kênh / điểm giữa nằm trên đường chéo ⇒ không có gì để «giữ màu» — một bảng."""
    lv = RetouchParams.from_dict({"levels": {"in_black": 20, "gamma": 1.3, "channel": "g"}}).levels
    for cv_kw in ({"r": [0.0, 0.0, 0.5, 0.6, 1.0, 1.0]}, {"rgb": [0.0, 0.0, 0.5, 0.5, 1.0, 1.0]}, {}):
        chuan = tonecurve.apply_tone(anh, lv, _cong(**cv_kw)).tobytes()
        for m in ("filmlike", "luminance"):
            assert tonecurve.build_tone(lv, _cong(m, **cv_kw))[0][0] == "lut"
            assert tonecurve.apply_tone(anh, lv, _cong(m, **cv_kw)).tobytes() == chuan, (m, cv_kw)


# =================================================================================================
# B · ĐÚNG TOÁN — bản tham chiếu viết riêng, float64, từng pixel
# =================================================================================================


def _hang(rgb_pts) -> np.ndarray:
    lut = tonecurve.build_lut(None, _cong(rgb=list(rgb_pts)))
    assert lut is not None
    return lut[0]


def _f(v: np.ndarray, hang: np.ndarray) -> np.ndarray:
    """f(v) qua CÙNG hàng bảng + cùng phép làm tròn — phần duy nhất dùng chung với mã thật."""
    return tonecurve._tra_hang(np.ascontiguousarray(v, dtype=np.float32), hang).astype(np.float64)


def _ref_filmlike(x: np.ndarray, hang: np.ndarray) -> np.ndarray:
    """RGBTone (RawTherapee curves.h): max' = f(max), min' = f(min), med' = min' + (max'−min')·(med−min)/(max−min)."""
    px = x.reshape(-1, 3).astype(np.float64)
    thu_tu = np.argsort(px, axis=1)                       # [min, med, max] theo chỉ số kênh
    s = np.take_along_axis(px, thu_tu, axis=1)
    lo, me, hi = s[:, 0], s[:, 1], s[:, 2]
    f_lo, f_hi = _f(lo, hang), _f(hi, hang)
    rong = hi - lo
    f_me = np.where(rong > 0, f_lo + (f_hi - f_lo) * (me - lo) / np.where(rong > 0, rong, 1.0), f_lo)
    ra = np.empty_like(px)
    np.put_along_axis(ra, thu_tu, np.stack([f_lo, f_me, f_hi], axis=1), axis=1)
    return ra.reshape(x.shape)


def _luma(px: np.ndarray) -> np.ndarray:
    """Rec.709 từng hàng (N, 3) BGR, float64. Nhân-cộng tay thay cho `@`: matmul float64 của numpy trên
    Accelerate (macOS) bắn cảnh báo giả «divide by zero/overflow» ở vài hình dạng mảng."""
    w = color._LUMA_BGR.astype(np.float64)
    return (np.asarray(px, np.float64) * w).sum(axis=-1)


def _ref_setlum(x: np.ndarray, hang: np.ndarray) -> np.ndarray:
    """W3C Compositing §9.3: C = C + (L' − L); ClipColor: n < 0 ⇒ co về L; rồi x > 1 ⇒ co về L (TUẦN TỰ)."""
    px = x.reshape(-1, 3).astype(np.float64)
    lum = _luma(px)
    l2 = _f(lum, hang)
    c = px + (l2 - lum)[:, None]
    lc = _luma(c)[:, None]
    n = c.min(axis=1, keepdims=True)
    c = np.where(n < 0, lc + (c - lc) * lc / np.where(lc - n > 0, lc - n, 1.0), c)
    mx = c.max(axis=1, keepdims=True)
    c = np.where(mx > 1, lc + (c - lc) * (1 - lc) / np.where(mx - lc > 0, mx - lc, 1.0), c)
    return c.reshape(x.shape)


def test_filmlike_dung_cong_thuc_rgbtone_va_giu_sac_do(anh):
    hang = _hang(S_CURVE)
    ra = tonecurve.apply_tone(anh, None, _cong("filmlike", rgb=S_CURVE))
    lech = float(np.abs(ra.astype(np.float64) - _ref_filmlike(anh, hang)).max())
    assert lech <= 1e-6, f"filmlike lệch bản tham chiếu RGBTone {lech:.3g}"

    def ti_so(v):
        p = v.reshape(-1, 3).astype(np.float64)
        lo, hi = p.min(axis=1), p.max(axis=1)
        me = p.sum(axis=1) - lo - hi
        return (me - lo) / np.maximum(hi - lo, 1e-12), hi - lo

    t0, rong0 = ti_so(anh)
    t1, rong1 = ti_so(ra)
    xet = (rong0 > 0.02) & (rong1 > 1e-3)
    assert xet.sum() > 5000
    assert float(np.abs(t1 - t0)[xet].max()) <= 1e-4
    # ĐỐI CHỨNG: standard làm trôi đúng tỉ số ấy (đó là «da ngả cam»).
    t2, _ = ti_so(tonecurve.apply_tone(anh, None, _cong(rgb=S_CURVE)))
    assert float(np.abs(t2 - t0)[xet].max()) >= 0.05


def test_luminance_dung_setlum_clipcolor_w3c(anh):
    hang = _hang(S_CURVE)
    ra = tonecurve.apply_tone(anh, None, _cong("luminance", rgb=S_CURVE)).astype(np.float64)
    ref = _ref_setlum(anh, hang)
    # Y bên mã thật viết theo HIỆU (G + kr(R−G) + kb(B−G)) ⇒ ô bảng có thể lệch MỘT nấc so với tích vô hướng.
    lech = float(np.abs(ra - ref).max())
    assert lech <= 1e-4, f"luminance lệch W3C tuần tự {lech:.3g}"
    assert float(ra.min()) >= 0.0 and float(ra.max()) <= 1.0
    y_vao = _luma(anh.reshape(-1, 3))
    y_ra = _luma(ra.reshape(-1, 3))
    assert float(np.abs(y_ra - _f(y_vao, hang)).max()) <= 1e-4          # độ sáng ra = f(Y), cả pixel tràn gam
    # Trong gam (không kênh nào chạm 0/1): chênh lệch kênh GIỮ NGUYÊN.
    vao = anh.reshape(-1, 3).astype(np.float64)
    trong = (ra.reshape(-1, 3).min(axis=1) > 1e-4) & (ra.reshape(-1, 3).max(axis=1) < 1 - 1e-4)
    d_vao = vao - vao.mean(axis=1, keepdims=True)
    d_ra = ra.reshape(-1, 3) - ra.reshape(-1, 3).mean(axis=1, keepdims=True)
    assert trong.sum() > 5000 and float(np.abs(d_ra - d_vao)[trong].max()) <= 1e-5


def test_anh_xam_ba_che_do_trung_bit():
    xam = np.repeat(np.linspace(0.0, 1.0, 4096, dtype=np.float32).reshape(64, 64, 1), 3, axis=2)
    for pts in (S_CURVE, MATTE):
        chuan = tonecurve.apply_tone(xam, None, _cong(rgb=pts)).tobytes()
        for m in ("filmlike", "luminance"):
            assert tonecurve.apply_tone(xam, None, _cong(m, rgb=pts)).tobytes() == chuan, (m, pts)
    # ĐỐI CHỨNG: trên ảnh MÀU ba chế độ khác nhau thật.
    mau = np.ascontiguousarray(np.stack([xam[..., 0] * 0.5, xam[..., 0], xam[..., 0] * 0.8], axis=-1))
    ra = [tonecurve.apply_tone(mau, None, _cong(m, rgb=S_CURVE)) for m in tonecurve.CURVE_MODES]
    assert ra[0].tobytes() != ra[1].tobytes() != ra[2].tobytes() and ra[0].tobytes() != ra[2].tobytes()


# =================================================================================================
# C · MATTE — nhiễu vùng tối không thành màu
# =================================================================================================


def test_matte_khong_nhan_nhieu_vung_toi_thanh_mau():
    hang = _hang(MATTE)
    px = np.array([[[0.0, 0.0, 0.003]], [[0.002, 0.0, 0.0]], [[0.0, 0.004, 0.001]]], np.float32)   # BGR
    ra = tonecurve.apply_tone(px, None, _cong("luminance", rgb=MATTE)).reshape(-1, 3)
    rong_vao = px.reshape(-1, 3).max(axis=1) - px.reshape(-1, 3).min(axis=1)
    rong_ra = ra.max(axis=1) - ra.min(axis=1)
    assert np.all(rong_ra <= rong_vao + 1e-6), (rong_vao, rong_ra)          # SetLum: chênh lệch không nở
    assert np.all(ra.min(axis=1) >= 0.09)                                    # chân đen vẫn được nhấc
    # ĐỐI CHỨNG: công thức nhân Y'/Y (RawTherapee LuminanceToneCurve) trên cùng pixel.
    y = _luma(px.reshape(-1, 3))
    nhan = np.clip(px.reshape(-1, 3) * (_f(y, hang) / np.maximum(y, 1e-5))[:, None], 0, 1)
    assert float((nhan.max(axis=1) - nhan.min(axis=1)).min() / rong_vao.max()) > 30.0


# =================================================================================================
# D · CHUỖI — thứ tự ba nấc, pipeline đọc trường, xem thử = xuất, khối LUT kéo
# =================================================================================================


def test_thu_tu_ba_nac():
    lv = RetouchParams.from_dict({"levels": {"in_black": 12, "channel": "g"}}).levels
    cv_ = _cong("filmlike", rgb=S_CURVE, r=[0.0, 0.0, 0.5, 0.6, 1.0, 1.0], para_darks=-30.0)
    assert [b[0] for b in tonecurve.build_tone(lv, cv_)] == ["lut", "filmlike", "lut"]
    assert [b[0] for b in tonecurve.build_tone(None, dataclasses.replace(cv_, mode="luminance"))] == ["luminance", "lut"]
    assert [b[0] for b in tonecurve.build_tone(None, _cong("luminance", rgb=S_CURVE))] == ["luminance"]
    # Đường tham số ĐI CÙNG đường RGB vào nấc giữ màu (không rơi xuống nấc kênh).
    hang = dict(tonecurve.build_tone(None, cv_))["filmlike"]
    tong = tonecurve.build_lut(None, _cong(rgb=S_CURVE, para_darks=-30.0))[0]
    assert hang.tobytes() == tong.tobytes()


def _pipe(anh: np.ndarray, d: dict, quality: str) -> np.ndarray:
    return np.asarray(pipeline.apply(anh.copy(), RetouchParams.from_dict(d), faces=[], detect_subject=False,
                                     quality=quality), dtype=np.float32)


def test_pipeline_doc_truong_va_xem_thu_bang_xuat(anh):
    ra = {}
    for m in tonecurve.CURVE_MODES:
        d = {"levels": {"in_black": 6}, "curve": {"rgb": S_CURVE, "mode": m}, "hsl": {"orange": {"saturation": 20}}}
        nhanh, dung = _pipe(anh, d, "fast"), _pipe(anh, d, "exact")
        assert nhanh.tobytes() == dung.tobytes(), f"{m}: xem thử ≠ xuất"
        ra[m] = dung
    assert ra["filmlike"].tobytes() != ra["standard"].tobytes() != ra["luminance"].tobytes()


def test_khoi_lut_keo_doc_truong():
    t = pipeline._tuning()
    khoi = {m: lut_keo.khoi_mau({"curve": {"rgb": S_CURVE, "mode": m}}, t)[0] for m in tonecurve.CURVE_MODES}
    assert len(set(khoi.values())) == 3
    assert khoi["standard"] == lut_keo.khoi_mau({"curve": {"rgb": S_CURVE}}, t)[0]


# =================================================================================================
# E · KÉO TRÊN ẢNH — ba điểm cắt theo chế độ
# =================================================================================================


def test_tat_ba_diem_cat_theo_che_do(anh):
    lay_mau._BANG_TAT["khoa"] = None
    lv = {"in_black": 10, "gamma": 1.1}
    for m in tonecurve.CURVE_MODES:
        p = RetouchParams.from_dict({"levels": lv, "curve": {"rgb": S_CURVE, "g": [0, 0, 0.5, 0.45, 1, 1], "mode": m}})
        x, y, r = 0.37, 0.21, 0.02
        kq = lay_mau.mau_tat(anh, p, x, y, r)
        o = lay_mau._o_tron(anh, x, y, r).reshape(-1, 1, 3)
        tb = lambda v: np.asarray(v, np.float64).reshape(-1, 3).mean(axis=0)[::-1]     # noqa: E731
        vao_rgb = tb(tonecurve.apply_tone(o, p.levels, None))
        vao_kenh = tb(tonecurve.apply_tone(o, p.levels, dataclasses.replace(p.curve, g=[0.0, 0.0, 1.0, 1.0])))
        het = tb(tonecurve.apply_tone(o, p.levels, p.curve))
        assert np.allclose(kq["truocCurve"]["rgb"], vao_rgb, atol=1e-5), m
        assert np.allclose(kq["truocCurve"]["kenh"], vao_kenh, atol=1e-5), m
        assert np.allclose(kq["truocHsl"], het, atol=1e-5), m
        rgb = kq["truocCurve"]["rgb"]
        if m == "luminance":
            kb, kg, kr = (float(a) for a in color._LUMA_BGR)
            assert abs(kq["truocCurve"]["x"] - (kr * rgb[0] + kg * rgb[1] + kb * rgb[2])) <= 2e-5
        else:
            assert abs(kq["truocCurve"]["x"] - sum(rgb) / 3.0) <= 2e-5
    # ĐỐI CHỨNG: ô có màu rõ ⇒ ở filmlike, đầu vào HSL KHÁC bảng một-lượt kiểu standard (cắt theo chế độ là có thật).
    p = RetouchParams.from_dict({"curve": {"rgb": S_CURVE, "mode": "filmlike"}})
    kq = lay_mau.mau_tat(anh, p, 0.37, 0.21, 0.02)
    o = lay_mau._o_tron(anh, 0.37, 0.21, 0.02).reshape(-1, 1, 3)
    chuan = np.asarray(_cu(o, None, p.curve), np.float64).reshape(-1, 3).mean(axis=0)[::-1]
    assert float(np.abs(np.asarray(kq["truocHsl"]) - chuan).max()) > 1e-3


# =================================================================================================
# F · APP ↔ ENGINE
# =================================================================================================


def _doc(ten: str) -> str:
    return (APP / ten).read_text(encoding="utf-8")


def test_app_cung_bo_che_do_voi_engine():
    m = re.search(r"export const CURVE_MODES: readonly CurveMode\[\] = \[([^\]]*)\];", _doc("components/panels/CurveEditor.tsx"))
    assert m, "không thấy CURVE_MODES trong CurveEditor.tsx"
    assert tuple(re.findall(r"'(\w+)'", m.group(1))) == tonecurve.CURVE_MODES
    kieu = re.search(r"export type CurveMode = ([^;]*);", _doc("lib/types.ts"))
    assert kieu and set(re.findall(r"'(\w+)'", kieu.group(1))) == set(tonecurve.CURVE_MODES)
    mau = re.search(r"split_highlight: 0\.75, mode: '(\w+)'", _doc("lib/types.ts"))
    assert mau and mau.group(1) == tonecurve.CURVE_MODES[0] == CurveParams().mode
    panel = _doc("components/panels/ColorPanel.tsx")
    khoi = re.search(r"const CURVE_MODE_LABEL: Record<CurveMode, \{ label: string; title: string \}> = \{(.*?)\n\};", panel, re.S)
    assert khoi
    nhan = dict(re.findall(r"\n  (\w+): \{\n    label: '([^']+)'", khoi.group(1)))
    assert set(nhan) == set(tonecurve.CURVE_MODES), nhan
    vi = _doc("lib/i18n.retouch.ts")
    for chu in nhan.values():
        assert re.search(rf"^  '{re.escape(chu)}': '", vi, re.M), f"thiếu bản Việt cho nhãn {chu!r}"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
