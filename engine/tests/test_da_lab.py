#!/usr/bin/env python3
"""
BỘ NHẬN DA THEO Lab cho Vibrance/Saturation — HM-RT-06. Gate `npm run check:retouch:skinprotect`.

Bốn lời hứa, mỗi lời một nhóm phép:
  A · IDENTITY — núm `color_skin_lab_mix` = 0 và «Bảo vệ da & đỏ» = 0 (mặc định) ⇒ `color.saturation` TRÙNG BIT
      thân trước HM-RT-06 (chép nguyên văn ở `_cu`); trường phụ khi trường chủ không cho nó tác dụng (Saturation ≤ 0)
      và núm khi Vibrance = 0 cũng trùng bit. Trường phụ một mình không mở đoạn tuyến tính.
      Đối chứng dương: bật mix / bảo vệ (đúng chỗ có tác dụng) thì ảnh ĐỔI.
  B · TRỌNG SỐ ĐÚNG — xa mọi biên, trọng số = đúng mức của `Color::SkinSat` RawTherapee viết lại độc lập ở
      `_skinsat_rt` (bậc thang 0,3/0,4/0,6 ⇒ 1 · 6/7 · 4/7 · 0); bảng tra khớp bản tính thẳng float64; LIÊN TỤC (không
      bậc — đối chứng: bậc thang RT thật bị phép này bắt); đường dàn lại cho mảng có cạnh ≥ 32 767 trùng bit.
  C · HÀNH VI — Saturation +60 «bảo vệ 100»: da (lõi hộp) gần như đứng yên, đỏ rực ngoài hộp lên y như không bảo vệ;
      Saturation âm không bảo vệ. Vibrance mix 1: màu ngoài hộp da mà thước cũ nhận nhầm (vàng ánh kim) lên nhiều hơn
      hẳn, da được chừa nhiều hơn.
  D · MỘT CÂU HỎI CHO HAI ĐƯỜNG — `color_gpu.du_dieu_kien` rơi CPU đúng khi `color.can_da_lab`; khối LUT kéo và
      pipeline (xem thử = xuất) đọc trường. E · APP ↔ ENGINE — TEMPLATE, hàng con dưới Saturation, `disabledWhen` của
      hàng con được đọc, bản Việt, bản khai loại phép.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_da_lab.py -q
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

from retouch import color, color_gpu, core, da_lab, lut_keo, pipeline  # noqa: E402
from retouch.params import ColorParams, RetouchParams  # noqa: E402
from retouch.tuning import EngineTuning  # noqa: E402

T = EngineTuning()


def _t(**kw) -> EngineTuning:
    return dataclasses.replace(T, **kw)


# =================================================================================================
# Thước đo cũ + bản tham chiếu độc lập
# =================================================================================================


def _cu(bgr: np.ndarray, vibrance_amount: float, saturation_amount: float, t: EngineTuning) -> np.ndarray:
    """`color.saturation` VERBATIM as before HM-RT-06 — the bit-identical ruler."""
    v, s = core.bipolar(vibrance_amount), core.bipolar(saturation_amount)
    if v == 0.0 and s == 0.0:
        return bgr

    def band(a: np.ndarray) -> np.ndarray:
        lum = color.luminance(a)[..., None]
        chroma = a - lum
        factor = 1.0 + s
        if v != 0.0:
            mx = np.abs(chroma[..., 0])
            np.maximum(mx, np.abs(chroma[..., 1]), out=mx)
            np.maximum(mx, np.abs(chroma[..., 2]), out=mx)
            level = np.clip(mx / np.maximum(lum[..., 0], 1e-4), 0.0, 1.0)
            weight = 1.0 - level
            b, g, r = a[..., 0], a[..., 1], a[..., 2]
            skin = np.clip((r - b) / np.maximum(r + 1e-4, 1e-4), 0.0, 1.0)
            weight = weight * (1.0 - t.color_skin_protect * skin)
            factor = factor + v * t.color_vibrance_strength * weight[..., None]
        chroma *= factor
        chroma += lum
        return chroma

    return core.pmap(band, bgr)


def _skinsat_rt(lum: float, hue: float, chrom: float) -> float:
    """`Color::SkinSat` (RawTherapee `rtengine/color.cc`, GPL-3) viết lại ĐỘC LẬP từ mã gốc — nhánh if/elif bậc
    thang, KHÔNG đọc bảng `da_lab.DAI_L` — để phép B so bảng của SKY với chính logic của RT. Trả hệ số giảm
    (1 = không phải da)."""
    R, E, E2 = 0.3, 0.4, 0.6
    C9, C8, C7, C4, C3, C2, C1 = 8.0, 15.0, 12.0, 7.0, 5.0, 5.0, 5.0
    H9, H8, H7, H4, H3, H2, H1, H10, H11 = 0.05, 0.25, 0.1, 0.02, 0.02, 0.1, 0.1, -0.2, -0.2

    def o(h0, h1, c0, c1):
        return h0 < hue < h1 and c0 < chrom < c1

    if lum >= 85.0:
        if o(0.78 - H9, 1.18 + H9, 8.0, 14.0 + C9):
            return R
        if lum >= 92.0:
            if o(0.8, 1.65, 7.0, 15.0):
                return E
            if o(-0.1, 1.65, 7.0, 18.0):
                return E2
            return 1.0
        if o(0.7, 1.4, 7.0, 26.0 + C9):
            return E
        if o(0.0, 1.65, 7.0, 35.0 + C9):
            return E2
        return 1.0
    giua = ((0.02 + H11, 1.5, 7.0, 48.0 + C9, E), (0.02 + H11, 1.65, 7.0, 55.0 + C9, E2))
    toi = ((0.02 + H11, 1.0, 7.0, 35.0 + C1, E), (0.02 + H11, 1.6, 7.0, 45.0 + C1, E2))
    if lum >= 70.0:
        loi, con = (0.4, 1.04 + H8, 8.0, 35.0 + C8), giua
    elif lum >= 52.0:
        loi, con = (0.3, 1.27 + H7, 11.0, 35.0 + C7), giua
    elif lum >= 35.0:
        loi, con = (0.3, 1.25 + H4, 13.0, 37.0 + C4), giua
    elif lum >= 20.0:
        loi, con = (0.3, 1.2 + H3, 7.0, 35.0 + C3), giua
    elif lum > 10.0:
        loi, con = (0.0 + H10, 0.95 + H2, 8.0, 23.0 + C2), toi
    else:
        loi, con = (0.02 + H10, 0.9 + H1, 8.0, 23.0 + C1), toi
    if o(*loi):
        return R
    for h0, h1, c0, c1, m in con:
        if o(h0, h1, c0, c1):
            return m
    return 1.0


def _w_rt(L: float, h: float, c: float) -> float:
    return (1.0 - _skinsat_rt(L, h, c)) / 0.7


def _tham_chieu(lab: np.ndarray) -> np.ndarray:
    """Bản tính THẲNG float64 của `skin_weight_lab` (không bảng tra): hộp mềm từng dải × độ thuộc dải theo L*."""
    L, a, b = (lab[..., i].astype(np.float64) for i in range(3))
    h, c = np.arctan2(b, a), np.hypot(a, b)
    bien = [d[0] for d in da_lab.DAI_L]
    ra = np.zeros_like(L)
    for i, (_, hop) in enumerate(da_lab.DAI_L):
        tren = 1.0 if i == 0 else da_lab.beta_l(L, bien[i])
        duoi = 0.0 if i == len(bien) - 1 else da_lab.beta_l(L, bien[i + 1])
        ra += (tren - duoi) * da_lab.trong_so_dai(hop, h, c)
    return ra


def _lab_diem(L: float, h: float, c: float) -> np.ndarray:
    return np.array([L, c * np.cos(h), c * np.sin(h)], np.float32)


def _anh_lab(dsach: list[tuple[float, float, float]], n: int = 8) -> np.ndarray:
    """Các mảng n×n màu Lab cho trước → BGR TUYẾN TÍNH (đầu vào của `color.saturation`)."""
    lab = np.concatenate([np.tile(_lab_diem(*x), (n, n, 1)) for x in dsach], axis=1)
    return core.linear(core.from_lab(lab))


def _C(lin: np.ndarray) -> np.ndarray:
    lab = core.to_lab(core.gamma(np.clip(lin, 0.0, 1.0)))
    return np.hypot(lab[..., 1], lab[..., 2])


@pytest.fixture(scope="module")
def anh_that() -> np.ndarray:
    """Ảnh mặt thật đã commit (`fixtures/mat_pd.jpg`, TAY-C9) thu 320 px, TUYẾN TÍNH — thiếu thì FAIL, không skip."""
    p = Path(__file__).parent / "fixtures" / "mat_pd.jpg"
    if not p.exists():
        pytest.fail(f"mất fixture đã track {p}")
    src = core.imread(str(p))
    h, w = src.shape[:2]
    sc = 320 / max(h, w)
    return core.linear(core.to_float(cv2.resize(src, (int(w * sc), int(h * sc)), interpolation=cv2.INTER_AREA)))


# =================================================================================================
# A · IDENTITY
# =================================================================================================

CAP = [(v, s) for v in (0.0, 35.0, -60.0, 100.0) for s in (0.0, 25.0, -45.0, 100.0)]


def test_mac_dinh_trung_bit_than_cu_va_doi_chung_duong(anh_that):
    so = 0
    for v, s in CAP:
        cu = _cu(anh_that, v, s, T)
        bien_the = [color.saturation(anh_that, v, s, T), color.saturation(anh_that, v, s, T, 0.0)]
        if s <= 0.0:
            bien_the.append(color.saturation(anh_that, v, s, T, 80.0))           # trường phụ vô tác dụng
        if v == 0.0:
            bien_the.append(color.saturation(anh_that, v, s, _t(color_skin_lab_mix=0.8)))
        for moi in bien_the:
            assert np.asarray(moi).tobytes() == np.asarray(cu).tobytes(), (v, s)
            so += 1
    assert so >= 40, so
    # ĐỐI CHỨNG DƯƠNG — đúng chỗ có tác dụng thì ảnh PHẢI đổi (phép so trên không mù).
    lech_mix = np.abs(color.saturation(anh_that, 35.0, 0.0, _t(color_skin_lab_mix=0.5)) - _cu(anh_that, 35.0, 0.0, T))
    lech_bv = np.abs(color.saturation(anh_that, 0.0, 25.0, T, 60.0) - _cu(anh_that, 0.0, 25.0, T))
    assert float(lech_mix.max()) * 255.0 > 0.5 and float(lech_bv.max()) * 255.0 > 0.5


def test_mix_1_hay_nan_hay_ngoai_thang_deu_co_nghia():
    """Núm kẹp 0..1 (ngoài thang ⇒ biên), NaN ⇒ 0 = công thức cũ (không ném, không đổi ảnh)."""
    assert color._mix_da_lab(_t(color_skin_lab_mix=float("nan"))) == 0.0
    assert color._mix_da_lab(_t(color_skin_lab_mix=-3.0)) == 0.0
    assert color._mix_da_lab(_t(color_skin_lab_mix=7.0)) == 1.0
    assert not color.can_da_lab(40.0, 0.0, 0.0, _t(color_skin_lab_mix=float("nan")))


def test_truong_phu_khai_dung_va_mot_minh_khong_doi_anh(anh_that):
    ten = {f.name: f for f in dataclasses.fields(ColorParams)}
    assert color.TRUONG_PHU, "bảng trường phụ rỗng"
    for phu, chu in color.TRUONG_PHU.items():
        assert phu in ten and chu in ten, (phu, chu)
        assert ten[phu].default == 0.0, f"trường phụ {phu}: mặc định phải là 0 (= hành vi cũ)"
    g = core.gamma(anh_that)
    p = ColorParams(saturation_skin_protect=70.0)
    assert not color._raw_cham(p) and not color.touched(p)
    color._MEMO = color._DoanMemo()
    assert np.asarray(color.apply(g, p, T)).tobytes() == np.asarray(color.apply(g, ColorParams(), T)).tobytes()


# =================================================================================================
# B · TRỌNG SỐ
# =================================================================================================


def test_xa_bien_dung_muc_skinsat_rawtherapee():
    """Điểm ngẫu nhiên mà logic RT cho CÙNG một mức trên cả khối lân cận ±2 lần bề mềm ⇒ trọng số SKY = đúng mức ấy.
    Bắt: chép sai một hằng của bảng, sai thứ tự ưu tiên hộp, sai biên dải L*."""
    rng = np.random.default_rng(606)
    dh, dc, dl = 2 * da_lab._MEM_H + 0.01, 2 * da_lab._MEM_C + 0.1, 2 * da_lab._MEM_L + 0.1
    diem, muc = [], []
    while len(diem) < 3000:
        L, h, c = rng.uniform(0, 100), rng.uniform(-0.6, 2.0), rng.uniform(0, 75)
        w0 = _w_rt(L, h, c)
        if all(_w_rt(L + x, h + y, c + z) == w0 for x in (-dl, 0, dl) for y in (-dh, 0, dh) for z in (-dc, 0, dc)):
            diem.append(_lab_diem(L, h, c))
            muc.append(w0)
    w = da_lab.skin_weight_lab(np.array(diem, np.float32)[None])[0]
    muc = np.array(muc)
    loi = np.abs(w - muc)
    assert float(loi.max()) <= 1e-3, f"lệch mức RT tối đa {loi.max():.4f} tại {np.array(diem)[loi.argmax()]}"
    # Mẫu phải phủ đủ bốn mức, không thì phép trên không chứng minh gì cho mức thiếu.
    for m in (1.0, 6 / 7, 4 / 7, 0.0):
        assert np.sum(np.isclose(muc, m)) >= 30, (m, np.sum(np.isclose(muc, m)))


def test_bang_tra_khop_ban_tinh_thang():
    rng = np.random.default_rng(1)
    n = 200_000
    lab = np.stack([rng.uniform(0, 100, n), rng.uniform(-25, 85, n), rng.uniform(-30, 85, n)], -1)
    lab = lab.astype(np.float32).reshape(400, 500, 3)
    d = np.abs(da_lab.skin_weight_lab(lab) - _tham_chieu(lab))
    # Đo 24/09: max 0,063 (sườn biên sắc ở C* ~ 7–10 — lưới 0,25 đơn vị), p99 0,0022. Miền thử cố ý VƯỢT lưới
    # (a*/b* tới 85): trước khi kẹp b* trong tấm, điểm b* > 72 đọc sang tấm kế bên ⇒ lệch 0,21 — phép này bắt được.
    assert float(d.max()) <= 0.08 and float(np.percentile(d, 99)) <= 0.005, (float(d.max()), float(np.percentile(d, 99)))


def _buoc_lon_nhat(ham, rng: np.random.Generator) -> float:
    """Đi 400 đoạn thẳng ngẫu nhiên qua miền da, bước 0,02 đơn vị Lab — bước nhảy trọng số lớn nhất."""
    lon = 0.0
    for _ in range(400):
        p0 = np.array([rng.uniform(5, 95), rng.uniform(-10, 60), rng.uniform(-10, 60)])
        huong = rng.normal(size=3)
        huong /= np.linalg.norm(huong)
        t = np.arange(0, 12, 0.02)[:, None]
        duong = (p0 + t * huong).astype(np.float32)[None]
        w = ham(duong)
        lon = max(lon, float(np.abs(np.diff(w, axis=-1)).max()))
    return lon


def test_lien_tuc_khong_bac_va_doi_chung_bac_thang_rt():
    rng = np.random.default_rng(7)
    buoc = _buoc_lon_nhat(lambda x: da_lab.skin_weight_lab(x)[0], rng)
    assert buoc <= 0.06, f"trọng số nhảy {buoc:.3f} trong một bước 0,02 — có bậc"

    def rt(x):
        L, a, b = x[0, :, 0], x[0, :, 1], x[0, :, 2]
        return np.array([_w_rt(float(l_), float(np.arctan2(b_, a_)), float(np.hypot(a_, b_)))
                         for l_, a_, b_ in zip(L, a, b)])
    bac = _buoc_lon_nhat(rt, np.random.default_rng(7))
    assert bac >= 0.2, f"đối chứng: bậc thang RT chỉ nhảy {bac:.3f} — phép đo liên tục mù"


def test_duong_dan_lai_khi_canh_cham_tran_remap():
    """`cv2.remap` ném với cạnh ≥ 32 767 (đo 24/09) — mảng dài đi đường dàn lại, TRÙNG BIT đường thường."""
    rng = np.random.default_rng(3)
    lab = np.stack([rng.uniform(0, 100, 40_000), rng.uniform(-20, 70, 40_000), rng.uniform(-20, 70, 40_000)], -1)
    lab = lab.astype(np.float32)
    vuong = da_lab.skin_weight_lab(lab.reshape(200, 200, 3)).ravel()
    for dang in ((1, 40_000, 3), (40_000, 1, 3), (40_000, 3)):
        w = da_lab.skin_weight_lab(lab.reshape(dang))
        assert w.shape == dang[:-1]
        assert w.ravel().tobytes() == vuong.tobytes(), dang


# =================================================================================================
# C · HÀNH VI
# =================================================================================================

DA_LOI = (65.0, 0.70, 22.0)        # da trung bình, lõi hộp dải 52–70
DA_SANG = (80.0, 0.65, 17.0)       # da sáng, lõi hộp dải 70–85
DO_RUC = (50.0, 0.60, 75.0)        # áo dài đỏ — C* ngoài mọi hộp (trong gam sRGB: đo lại Lab 49,9/74,9)
LAM = (70.0, -1.8, 30.0)           # trời/phông lam
VANG = (80.0, 1.85, 45.0)          # hoa vàng / ánh kim — h ngoài hộp da, thước cũ (r−b)/r = 0,71 coi là da


def test_saturation_bao_ve_da_va_do_ruc_len_du():
    lin = _anh_lab([DA_LOI, DA_SANG, DO_RUC, LAM])
    c0 = _C(lin)
    k = 8

    def dc(o, i):
        return float((_C(o) - c0)[:, i * k:(i + 1) * k].mean())

    khong = color.saturation(lin, 0.0, 60.0, T, 0.0)
    bv = color.saturation(lin, 0.0, 60.0, T, 100.0)
    for i in (0, 1):
        assert dc(khong, i) > 5.0, f"đối chứng: Saturation +60 phải nâng da ({dc(khong, i):.2f})"
        assert abs(dc(bv, i)) < 0.3, f"da (mẫu {i}) vẫn lên {dc(bv, i):.2f} C* ở «bảo vệ 100»"
    for i in (2, 3):
        assert abs(dc(bv, i) - dc(khong, i)) < 0.05, f"màu ngoài hộp da (mẫu {i}) bị giữ lại"
    # Âm: không bảo vệ — trùng bit «bảo vệ 0».
    assert np.asarray(color.saturation(lin, 0.0, -60.0, T, 100.0)).tobytes() == \
        np.asarray(color.saturation(lin, 0.0, -60.0, T, 0.0)).tobytes()


def test_vibrance_lab_tha_mau_ngoai_da_va_chua_da_nhieu_hon():
    """Vibrance vốn không nâng màu đã rực (đỏ C* 75: cả hai thước đều ~0) — chỗ thước Lab khác là màu Ở GIỮA bị thước
    cũ nhận nhầm là da (vàng ánh kim: (r−b)/r = 0,71) và da thật (thước cũ chỉ 0,43–0,57, Lab 1). Đo 24/09: vàng
    ΔC* 7,59 → 15,98; da lõi 4,06 → 2,02."""
    lin = _anh_lab([DA_LOI, DA_SANG, VANG])
    c0 = _C(lin)

    def dc(o, i):
        return float((_C(o) - c0)[:, i * 8:(i + 1) * 8].mean())

    cu = color.saturation(lin, 50.0, 0.0, T)
    lab_ = color.saturation(lin, 50.0, 0.0, _t(color_skin_lab_mix=1.0))
    assert dc(lab_, 2) > 1.5 * dc(cu, 2) and dc(lab_, 2) > 5.0, (dc(cu, 2), dc(lab_, 2))
    for i in (0, 1):
        assert dc(lab_, i) < 0.7 * dc(cu, i), (i, dc(cu, i), dc(lab_, i))
        assert dc(lab_, i) < 2.5, f"da vẫn lên {dc(lab_, i):.2f} C* với Vibrance +50"


# =================================================================================================
# D · MỘT CÂU HỎI CHO HAI ĐƯỜNG · khối LUT kéo · xem thử = xuất
# =================================================================================================


def test_gpu_roi_cpu_dung_khi_can_da_lab():
    ca = [
        (ColorParams(vibrance=40.0), T, ""),
        (ColorParams(vibrance=40.0), _t(color_skin_lab_mix=0.3), "da-lab-chua-port"),
        (ColorParams(saturation=30.0), _t(color_skin_lab_mix=1.0), ""),
        (ColorParams(saturation=30.0, saturation_skin_protect=50.0), T, "da-lab-chua-port"),
        (ColorParams(saturation=-30.0, saturation_skin_protect=50.0), T, ""),
        (ColorParams(saturation_skin_protect=50.0), T, ""),
    ]
    for p, t, ly_do in ca:
        assert color_gpu.du_dieu_kien(p, t, False, (256, 256, 3)) == ly_do, (p, t.color_skin_lab_mix)
        assert color.can_da_lab(p.vibrance, p.saturation, p.saturation_skin_protect, t) is bool(ly_do)


def test_khoi_lut_keo_va_pipeline_doc_truong():
    t = pipeline._tuning()
    a = lut_keo.khoi_mau({"color": {"saturation": 50}}, t)[0]
    b = lut_keo.khoi_mau({"color": {"saturation": 50, "saturation_skin_protect": 90}}, t)[0]
    assert a != b, "khối LUT kéo mù với «Bảo vệ da & đỏ»"
    lin = _anh_lab([DA_LOI, DO_RUC, LAM], n=16)
    g = np.ascontiguousarray(core.gamma(lin))
    d = {"color": {"saturation": 45, "saturation_skin_protect": 80, "vibrance": 20}}
    ra = [np.asarray(pipeline.apply(g.copy(), RetouchParams.from_dict(d), faces=[], detect_subject=False,
                                    quality=q), np.float32) for q in ("fast", "exact")]
    assert ra[0].tobytes() == ra[1].tobytes(), "xem thử ≠ xuất"


# =================================================================================================
# E · APP ↔ ENGINE
# =================================================================================================


def _doc(ten: str) -> str:
    return (APP / ten).read_text(encoding="utf-8")


def test_app_khai_truong_hang_con_va_ban_viet():
    kieu = _doc("lib/types.ts")
    # Trong khối `interface ColorParams` (không đòi đứng CUỐI — HM-RT-31 thêm `lut_stage` sau nó).
    khoi_cp = kieu.split("export interface ColorParams {", 1)[1].split("\n}", 1)[0]
    assert re.search(r"\n  saturation_skin_protect: number;\n", khoi_cp + "\n"), "ColorParams (app) thiếu trường"
    m = re.search(r"\n    saturation_skin_protect: ([\d.]+),\n", kieu)
    assert m and float(m.group(1)) == ColorParams().saturation_skin_protect, "TEMPLATE lệch mặc định engine"
    panel = _doc("components/panels/ColorPanel.tsx")
    khoi = re.search(r"path: 'color\.saturation',(.*?)\n      \},\n    \],\n  \},", panel, re.S)
    assert khoi, "không thấy hàng Saturation có hàng con"
    con = khoi.group(1)
    assert "nest: [" in con and "path: 'color.saturation_skin_protect'" in con
    assert "disabledWhen: (get) => !(Number(get('color.saturation') ?? 0) > 0)" in con
    nhan = re.search(r"label: '([^']+)',\n            path: 'color\.saturation_skin_protect'", con).group(1)
    title = re.search(r"title: '([^']+)'", con).group(1)
    info = re.search(r"info: '([^']+)'", con).group(1)
    assert len(title) <= 80, "title > 80 ký tự — câu dài đặt vào info"
    vi = _doc("lib/i18n.retouch.ts")
    for chu in (nhan, title, info):
        assert re.search(rf"^  '{re.escape(chu)}':", vi, re.M), f"thiếu bản Việt cho {chu[:40]!r}"
    assert "disabled={nestDisabled || (child.disabledWhen?.(ctx.get) ?? false)}" in _doc("components/panels/Group.tsx")
    assert re.search(r"saturation_skin_protect: 'diem'", _doc("lib/khaiLoaiPhep.ts")), "khaiLoaiPhep.ts chưa sinh lại"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
