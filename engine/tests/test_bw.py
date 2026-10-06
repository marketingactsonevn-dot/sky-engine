#!/usr/bin/env python3
"""
GATE «ĐEN TRẮNG + LOOK CUỐI CHUỖI» — HM-RT-05 + HM-RT-31. Gom trong `npm run check:retouch:bw`.

`BwParams` (nhóm `bw`, `retouch/bw.py`) — đen trắng trộn sáu kênh kiểu Photoshop + phủ màu; `ColorParams.lut_stage`
("mau" | "cuoi") — look áp ở cuối chuỗi màu (như cũ) hay ở BƯỚC HOÀN THIỆN MUỘN. Cả hai chạy ở
`pipeline._hoan_thien_muon`: sau phông, trước làm nét; look trước, đen trắng sau.

NĂM VIỆC, MỖI VIỆC MỘT CÁCH HỎNG CÓ THẬT:

  A · IDENTITY. `bw.on = False` (mọi giá trị trọng số, kể cả rác) ⇒ `_hoan_thien_muon` trả NGUYÊN mảng vào và
      `pipeline.apply` trùng bit công thức không có nhóm `bw`; `lut_stage` vắng / "mau" / giá trị lạ ⇒
      `color.apply` trùng bit thân cũ (LUT là phép CUỐI — dựng lại = `apply_cube` sau chuỗi không LUT). Đối
      chứng dương mỗi lượt: bật đen trắng / "cuoi" thì ảnh ĐỔI (phép so không mù).
  B · ĐÚNG TOÁN. Sáu màu thuần ở bộ số Photoshop ⇒ 0,40/0,60/0,40/0,60/0,20/0,80 (đỏ thuần 102/255 — đặc tả);
      xám giữ nguyên ở MỌI bộ trọng số; so với bản tham chiếu VIẾT RIÊNG từng pixel theo `adjust_black_white`
      của Compositor (MIT) trên 4 000 pixel × 6 bộ (có phủ màu) ≤ 2e-6; phủ màu giữ lightness HSL = mức xám;
      liên tục qua ranh giới cung; NaN/rác ⇒ mặc định, không NaN ra.
  C · VỊ TRÍ TRONG CHUỖI (lý do tồn tại của mục). Ảnh mặt thật + son đỏ: đen trắng ⇒ môi xám (C* ≈ 0);
      LUT xám ở "mau" ⇒ môi còn đỏ (tái hiện lỗi đo 24/09), ở "cuoi" ⇒ xám. "cuoi" = áp LUT lên ảnh cuối TRÙNG
      BIT (không làm nét/hạt); look TRƯỚC đen trắng. Mốc tiến trình `hoanthien` bắn khi và chỉ khi có việc.
  D · Ô ĐỆM. Đổi `bw` KHÔNG đổi khoá PortraitCache (bước đứng sau điểm cắt) nhưng ĐỔI khoá GeomCache;
      đổi `lut_stage` đổi cả hai. Đường ROI đuôi (`_roi_duoi_manh`, cùng hàm `_hoan_thien_muon`) trùng bit
      khung đầy trên băng — kể cả khi làm nét bật (ruột băng).
  E · APP ↔ ENGINE. `BW_CHANNELS` (types.ts) == `bw.KENH`; `TEMPLATE.bw` == `BwParams()`; `LUT_STAGES` ==
      `color.GIAI_DOAN_LOOK`; `TEMPLATE.color.lut_stage` = phần tử đầu; sáu preset `BW_PRESETS` (ColorPanel) trong
      khoảng −200…300 và «Default» = bộ số Photoshop; cờ `/health` `hoanThienMuon` == `HOAN_THIEN_MUON_FEATURE`;
      `_BUOC_APPLY` có `hoanthien` ngay trước `sharpen`.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_bw.py -q
"""
from __future__ import annotations

import dataclasses
import math
import re
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from retouch import bw, color, core, grading, pipeline  # noqa: E402
from retouch.params import BwParams, ColorParams, RetouchParams  # noqa: E402
from retouch.tuning import DEFAULT  # noqa: E402

APP = ROOT.parent / "app" / "src"
PS = {"reds": 40, "yellows": 60, "greens": 40, "cyans": 60, "blues": 20, "magentas": 80}


# =================================================================================================
# Đồ nghề
# =================================================================================================

def _ngau_nhien(n: int, seed: int = 5) -> np.ndarray:
    rng = np.random.default_rng(seed)
    return rng.random((n, 1, 3), dtype=np.float32)


@pytest.fixture(scope="module")
def anh_that() -> np.ndarray:
    """`fixtures/mat_pd.jpg` (đã commit, TAY-C9) thu 480 px — thiếu thì FAIL, không skip."""
    p = Path(__file__).parent / "fixtures" / "mat_pd.jpg"
    if not p.exists():
        pytest.fail(f"mất fixture đã track {p}")
    bgr = core.imread(str(p))
    h, w = bgr.shape[:2]
    sc = 480 / max(h, w)
    return core.to_float(cv2.resize(bgr, (int(w * sc), int(h * sc)), interpolation=cv2.INTER_AREA))


@pytest.fixture(scope="module")
def lut_xam(tmp_path_factory) -> str:
    """LUT .cube 17³ biến mọi màu thành XÁM Rec.709 — «look đen trắng» tổng hợp, không phụ thuộc kho vendor."""
    n = 17
    dong = ["LUT_3D_SIZE 17"]
    for b in range(n):
        for g in range(n):
            for r in range(n):
                y = 0.2126 * r / (n - 1) + 0.7152 * g / (n - 1) + 0.0722 * b / (n - 1)
                dong.append(f"{y:.6f} {y:.6f} {y:.6f}")
    f = tmp_path_factory.mktemp("lut") / "xam.cube"
    f.write_text("\n".join(dong) + "\n", encoding="utf-8")
    return str(f)


def _tham_chieu(rgb: tuple[float, float, float], w: dict, tint_hue: float | None, tint_sat: float) -> tuple:
    """Bản tham chiếu VIẾT RIÊNG, từng pixel, theo nhánh if/else của `adjust_black_white` (Compositor, MIT)."""
    r, g, b = (min(1.0, max(0.0, v)) for v in rgb)
    mx, mn = max(r, g, b), min(r, g, b)
    md = r + g + b - mx - mn
    ws = [w["reds"], w["yellows"], w["greens"], w["cyans"], w["blues"], w["magentas"]]
    ws = [x / 100.0 for x in ws]
    if mx == r:
        pri, sec = 0, (1 if g >= b else 5)
    elif mx == g:
        pri, sec = 2, (1 if r >= b else 3)
    else:
        pri, sec = 4, (3 if g >= r else 5)
    gray = min(1.0, max(0.0, mn + (md - mn) * ws[sec] + (mx - md) * ws[pri]))
    if tint_hue is None or tint_sat <= 0:
        return gray, gray, gray
    c = (1.0 - abs(2.0 * gray - 1.0)) * tint_sat
    hp = (tint_hue % 360.0) / 60.0
    x = c * (1.0 - abs(hp % 2.0 - 1.0))
    r1 = g1 = b1 = 0.0
    if hp < 1:
        r1, g1 = c, x
    elif hp < 2:
        r1, g1 = x, c
    elif hp < 3:
        g1, b1 = c, x
    elif hp < 4:
        g1, b1 = x, c
    elif hp < 5:
        r1, b1 = x, c
    else:
        r1, b1 = c, x
    m = gray - c / 2.0
    return tuple(min(1.0, max(0.0, v + m)) for v in (r1, g1, b1))


# =================================================================================================
# A · IDENTITY
# =================================================================================================

def test_tat_la_tra_nguyen_mang():
    x = _ngau_nhien(64)
    rac = BwParams(on=False, reds=float("nan"), yellows=999, tint_sat=80, amount=100)
    assert bw.apply(x, rac) is x
    assert not bw.touched(rac) and not bw.touched(BwParams()) and not bw.touched(None)
    assert not bw.touched(BwParams(on=True, amount=0))
    # NaN / rác ⇒ VỀ MẶC ĐỊNH của trường (100) — cùng luật `_so` cho mọi trường; app `coBuocMuon` cùng ý.
    assert bw.touched(BwParams(on=True, amount=float("nan")))
    p = RetouchParams()
    assert not pipeline.hoan_thien_muon_bat(p)
    assert pipeline._hoan_thien_muon(x, p, lambda s: pytest.fail(f"mốc {s} bắn khi tắt")) is x
    # Đối chứng dương: bật thì có việc.
    assert bw.touched(BwParams(on=True)) and not np.array_equal(bw.apply(x, BwParams(on=True)), x)


def test_pipeline_tat_trung_bit(anh_that):
    """Công thức màu thật + nhóm `bw` tắt (giá trị rác) ⇒ trùng bit công thức không khai nhóm; bật ⇒ đổi."""
    goc = {"color": {"exposure": 0.3, "vibrance": 25, "contrast": 15}, "noise": {"grain_amount": 20}}
    a = pipeline.apply(anh_that, RetouchParams.from_dict(goc), faces=[])
    b = pipeline.apply(anh_that, RetouchParams.from_dict(
        {**goc, "bw": {"on": False, "reds": 250, "tint_sat": 90, "amount": 55}}), faces=[])
    assert a.tobytes() == b.tobytes()
    c = pipeline.apply(anh_that, RetouchParams.from_dict({**goc, "bw": {"on": True}}), faces=[])
    assert float(np.abs(c - a).max()) > 0.05


def test_lut_stage_mau_trung_than_cu(anh_that, lut_xam):
    """LUT là phép CUỐI của `color.apply` cũ ⇒ thân cũ = `apply_cube` sau chuỗi không LUT. Vắng / "mau" / lạ
    ⇒ trùng bit; đối chứng: "cuoi" ⇒ `color.apply` KHÔNG áp LUT (bằng chuỗi không LUT)."""
    for kw in ({"exposure": 0.2, "contrast": 20}, {}, {"saturation": -30, "lut_amount": 60.0}):
        base = ColorParams(**kw)
        cu = grading.apply_cube(color.apply(anh_that, base, DEFAULT), grading.cube_for(lut_xam), base.lut_amount)
        for st in (None, "mau", "MAU", "", "cuối"):
            p = dataclasses.replace(base, lut_path=lut_xam, **({} if st is None else {"lut_stage": st}))
            assert color.apply(anh_that, p, DEFAULT).tobytes() == cu.tobytes(), (kw, st)
        cuoi = color.apply(anh_that, dataclasses.replace(base, lut_path=lut_xam, lut_stage="cuoi"), DEFAULT)
        assert cuoi.tobytes() == color.apply(anh_that, base, DEFAULT).tobytes()
        assert not np.array_equal(cuoi, cu)
    # `touched`: LUT «cuoi» một mình không mở bước màu; LUT «mau» thì mở (bản sửa 29/07 giữ nguyên).
    assert color.touched(ColorParams(lut_path=lut_xam)) is True
    assert color.touched(ColorParams(lut_path=lut_xam, lut_stage="cuoi")) is False
    assert color.touched(ColorParams(lut_path=lut_xam, lut_stage="cuoi", exposure=0.1)) is True


# =================================================================================================
# B · ĐÚNG TOÁN
# =================================================================================================

def test_sau_mau_thuan_bo_so_photoshop():
    # BGR: đỏ, vàng, lục, lục lam, lam, hồng tía, trắng, đen
    thuan = np.array([[[0, 0, 1], [0, 1, 1], [0, 1, 0], [1, 1, 0], [1, 0, 0], [1, 0, 1], [1, 1, 1], [0, 0, 0]]],
                     np.float32)
    ra = bw.apply(thuan, BwParams(on=True))[0]
    mong = [0.40, 0.60, 0.40, 0.60, 0.20, 0.80, 1.0, 0.0]
    for px, m in zip(ra, mong):
        assert np.allclose(px, m, atol=1e-6), (px, m)
    assert int(round(float(ra[0, 0]) * 255)) == 102          # đặc tả: đỏ thuần ra 102/255 ±1
    assert (ra == ra[:, :1]).all()                           # ba kênh bằng nhau — xám thật


def test_xam_bat_bien_moi_trong_so():
    xam = np.repeat(np.linspace(0, 1, 257, dtype=np.float32)[:, None, None], 3, axis=2)
    rng = np.random.default_rng(3)
    for _ in range(12):
        w = {k: float(rng.uniform(-200, 300)) for k in bw.KENH}
        ra = bw.apply(xam, BwParams(on=True, **w))
        assert float(np.abs(ra - xam).max()) <= 1e-6, w


def test_khop_ban_tham_chieu_tung_pixel():
    x = _ngau_nhien(4000, seed=11)
    # thêm ca hoà nhau (hai kênh bằng nhau) — nơi nhánh if/else đổi
    x[:200, 0, 1] = x[:200, 0, 2]
    x[200:400, 0, 0] = x[200:400, 0, 1]
    rng = np.random.default_rng(7)
    bo = [dict(PS, tint=None, s=0.0),
          dict({k: float(rng.uniform(-200, 300)) for k in bw.KENH}, tint=None, s=0.0),
          dict({k: float(rng.uniform(-200, 300)) for k in bw.KENH}, tint=None, s=0.0),
          dict(PS, tint=40.0, s=0.25),
          dict({k: float(rng.uniform(-50, 150)) for k in bw.KENH}, tint=213.0, s=0.6),
          dict(PS, tint=359.0, s=1.0)]
    for cf in bo:
        w = {k: cf[k] for k in bw.KENH}
        p = BwParams(on=True, **w, tint_hue=cf["tint"] or 40.0, tint_sat=cf["s"] * 100.0)
        ra = bw.apply(x, p)[:, 0]
        ref = np.array([_tham_chieu((float(v[2]), float(v[1]), float(v[0])), w, cf["tint"], cf["s"])
                        for v in x[:, 0]], np.float64)          # (r, g, b)
        lech = float(np.abs(ra[:, ::-1].astype(np.float64) - ref).max())
        assert lech <= 2e-6, (cf, lech)


def test_phu_mau_giu_lightness_hsl():
    x = _ngau_nhien(2000, seed=2)
    p0 = BwParams(on=True)
    for hue, sat in ((40, 25), (210, 60), (330, 100)):
        xam = bw.apply(x, p0)[:, 0, 0]
        ra = bw.apply(x, BwParams(on=True, tint_hue=hue, tint_sat=sat))[:, 0]
        light = (ra.max(axis=1) + ra.min(axis=1)) / 2.0
        assert float(np.abs(light - xam).max()) <= 2e-6, (hue, sat)
        assert float((ra.max(axis=1) - ra.min(axis=1)).max()) > 0.05       # có màu thật


def test_cuong_do_pha_tuyen_tinh():
    x = _ngau_nhien(500, seed=4)
    day = bw.apply(x, BwParams(on=True))
    nua = bw.apply(x, BwParams(on=True, amount=50))
    assert float(np.abs(nua - (0.5 * x + 0.5 * day)).max()) <= 1e-6


def test_lien_tuc_qua_ranh_gioi_cung():
    """Nhích 1e-4 qua mọi ranh giới max/min ⇒ xám nhảy ≤ 3·1e-4·max|w| — không có bậc thang."""
    rng = np.random.default_rng(9)
    w = {k: float(rng.uniform(-200, 300)) for k in bw.KENH}
    p = BwParams(on=True, **w)
    base = _ngau_nhien(3000, seed=8)
    base[:, 0, 1] = base[:, 0, 2]                    # g == r: ranh giới cung đỏ/lục
    d = np.float32(1e-4)
    a = bw.apply(base, p)
    b = bw.apply(base + np.array([0, d, 0], np.float32), p)
    assert float(np.abs(a - b).max()) <= 3 * 1e-4 * 3.0 + 1e-6


def test_gia_tri_rac_ve_mac_dinh():
    x = _ngau_nhien(100)
    rac = BwParams(on=True, reds=float("nan"), yellows="abc", greens=float("inf"), tint_sat=float("nan"),
                   tint_hue=float("nan"), amount=float("nan"))
    ra = bw.apply(x, rac)                       # amount NaN ⇒ mặc định 100
    assert np.isfinite(ra).all()
    assert np.array_equal(ra, bw.apply(x, dataclasses.replace(rac, amount=100.0)))
    ref = bw.apply(x, BwParams(on=True, cyans=rac.cyans, blues=rac.blues, magentas=rac.magentas))
    assert np.array_equal(ra, ref)
    assert bw.trong_so(BwParams(on=True, reds=1e6, blues=-1e6))[0] == 3.0
    assert bw.trong_so(BwParams(on=True, reds=1e6, blues=-1e6))[4] == -2.0


# =================================================================================================
# C · VỊ TRÍ TRONG CHUỖI
# =================================================================================================

@pytest.fixture(scope="module")
def mat(anh_that):
    from retouch import landmarks
    faces = landmarks.detect(core.to_u8(anh_that))
    if not faces:
        pytest.fail("fixture mat_pd.jpg phải dò được mặt")
    return faces


SON = {"makeup": {"lips": {"amount": 90.0, "color": [40 / 255, 30 / 255, 200 / 255]}}, "pipeline_version": 6}


def _cstar(bgr: np.ndarray) -> np.ndarray:
    lab = cv2.cvtColor(np.clip(bgr, 0, 1).astype(np.float32), cv2.COLOR_BGR2Lab)
    return np.hypot(lab[..., 1], lab[..., 2])


def test_son_do_tren_anh_den_trang(anh_that, mat, lut_xam):
    """Lỗi đo 24/09 tái hiện + chữa: LUT xám ở bước màu để lại môi đỏ; đen trắng/«cuoi» thì không."""
    khong = pipeline.apply(anh_that, RetouchParams.from_dict({"pipeline_version": 6}), faces=mat)
    son = pipeline.apply(anh_that, RetouchParams.from_dict(SON), faces=mat)
    moi = np.abs(son - khong).max(axis=2) > 0.03
    assert int(moi.sum()) > 50, "son phải đổi pixel môi — không thì phép đo mù"
    mau = pipeline.apply(anh_that, RetouchParams.from_dict({**SON, "color": {"lut_path": lut_xam}}), faces=mat)
    cuoi = pipeline.apply(anh_that, RetouchParams.from_dict(
        {**SON, "color": {"lut_path": lut_xam, "lut_stage": "cuoi"}}), faces=mat)
    den = pipeline.apply(anh_that, RetouchParams.from_dict({**SON, "bw": {"on": True}}), faces=mat)
    c_mau, c_cuoi, c_den = (float(_cstar(v)[moi].mean()) for v in (mau, cuoi, den))
    assert c_mau > 15.0, f"đối chứng: LUT ở bước màu phải để lại môi đỏ (C* {c_mau:.2f})"
    assert c_cuoi < 1.0 and c_den < 1.0, (c_cuoi, c_den)
    # «cuoi» = áp cùng LUT lên ảnh cuối, TRÙNG BIT (không làm nét / hạt / master)
    ref = grading.apply_cube(np.clip(son, 0, 1), grading.cube_for(lut_xam), 100.0)
    assert np.array_equal(np.clip(cuoi, 0, 1), ref)


def test_look_truoc_den_trang_va_moc_tien_trinh(anh_that, lut_xam):
    moc: list[str] = []
    p = RetouchParams.from_dict({"color": {"lut_path": lut_xam, "lut_stage": "cuoi", "lut_amount": 60.0},
                                 "bw": {"on": True, "tint_sat": 30}})
    x = anh_that.copy()
    ra = pipeline._hoan_thien_muon(x, p, moc.append)
    ref = bw.apply(color.ap_look(x, p.color), p.bw)
    assert np.array_equal(ra, ref) and moc == ["hoanthien"]
    dao = color.ap_look(bw.apply(x, p.bw), p.color)
    assert not np.array_equal(ra, dao), "đối chứng: đảo thứ tự phải khác"
    moc.clear()
    assert pipeline._hoan_thien_muon(x, RetouchParams.from_dict(
        {"color": {"lut_stage": "cuoi"}}), moc.append) is x and moc == []     # «cuoi» không LUT ⇒ không việc


@pytest.mark.parametrize("kind", ["film", "digital"])
def test_hat_don_sac_khi_den_trang(anh_that, kind):
    """Hạt rải SAU đen trắng phải là hạt bạc — không màu. Đo 24/09 trước vá: «film» 100 chênh kênh u8 TB 6,1 (max 44),
    «digital» 100 TB 17,5. Cường độ hạt giữ (trường chuẩn hoá sd = 1): độ lệch chuẩn phần hạt trên kênh sáng không
    đổi quá 15 % so với cùng hạt trên ảnh màu."""
    hat = {"noise": {"grain_amount": 100, "grain_kind": kind}}
    den = pipeline.apply(anh_that, RetouchParams.from_dict({**hat, "bw": {"on": True}}), faces=[])
    u = core.to_u8(den).astype(np.int16)
    assert int((u.max(axis=2) - u.min(axis=2)).max()) == 0, "hạt màu trên ảnh đen trắng"
    den0 = pipeline.apply(anh_that, RetouchParams.from_dict({"bw": {"on": True}}), faces=[])
    mau = pipeline.apply(anh_that, RetouchParams.from_dict(hat), faces=[])
    mau0 = pipeline.apply(anh_that, RetouchParams(), faces=[])
    sd_den = float((den - den0)[..., 1].std())
    sd_mau = float((mau - mau0)[..., 1].std())
    assert 0.85 <= sd_den / sd_mau <= 1.15, (sd_den, sd_mau)


# =================================================================================================
# D · Ô ĐỆM
# =================================================================================================

def test_khoa_o_dem():
    a = RetouchParams()
    b = RetouchParams.from_dict({"bw": {"on": True, "reds": 90}})
    c = RetouchParams.from_dict({"color": {"lut_stage": "cuoi"}})
    assert pipeline._portrait_key(a) == pipeline._portrait_key(b), "bw đứng SAU điểm cắt — không vào khoá chân dung"
    assert pipeline.GeomCache._key_of(a) != pipeline.GeomCache._key_of(b), "bw đổi ảnh trước hình học"
    assert pipeline._portrait_key(a) != pipeline._portrait_key(c)
    assert pipeline.GeomCache._key_of(a) != pipeline.GeomCache._key_of(c)


@pytest.mark.parametrize("net", [0.0, 60.0])
def test_roi_duoi_trung_khung_day(anh_that, lut_xam, net):
    p = RetouchParams.from_dict({"bw": {"on": True, "reds": 110, "tint_sat": 20},
                                 "color": {"lut_path": lut_xam, "lut_stage": "cuoi", "lut_amount": 70.0},
                                 "sharpen": {"amount": net}})
    vao = anh_that
    H, W = vao.shape[:2]
    day = pipeline._after_portrait(vao, vao, p, DEFAULT, lambda s: None, quality="exact", faces=[],
                                   backdrop=None, subject_alpha=None, skin_field=None, reshape_caches=None,
                                   detect_subject=False)
    y0, y1 = H // 3, H // 3 + 120
    manh = pipeline._roi_duoi_manh(vao, vao, p, lambda s: None, (y0, y1, 0, W))
    le = 0 if net == 0 else 32
    assert np.array_equal(manh[le:y1 - y0 - le], day[y0 + le:y1 - le])


S1 = {"group": "sharpen", "points": [0.3, 0.5, 0.35, 0.52], "radius": 0.03, "enabled": True, "erase": False}
S2 = {"group": "sharpen", "points": [0.6, 0.3, 0.62, 0.33], "radius": 0.03, "enabled": True, "erase": False}


def _hai_luot_roi(anh, mat, them: dict) -> tuple[np.ndarray, np.ndarray, bool]:
    """Phiên preview thật: dựng khung với MỘT nét cọ Làm nét, rồi thêm nét thứ hai (đường ROI đuôi) — so với khung
    đầy không đệm. Trả (roi, đầy, ROI có chạy không)."""
    def p(net):
        return RetouchParams.from_dict({"sharpen": {"amount": 60}, "pipeline_version": 6, **them,
                                        "local": {"strokes": net}})
    gc, pc = pipeline.GeomCache(), pipeline.PortraitCache()
    pipeline.apply(anh, p([S1]), faces=mat, geom_cache=gc, portrait_cache=pc, detect_subject=False)
    goi: list[int] = []
    goc = pipeline._roi_duoi_manh

    def spy(*a, **k):
        goi.append(1)
        return goc(*a, **k)
    pipeline._roi_duoi_manh = spy
    try:
        roi = pipeline.apply(anh, p([S1, S2]), faces=mat, geom_cache=gc, portrait_cache=pc, detect_subject=False)
    finally:
        pipeline._roi_duoi_manh = goc
    day = pipeline.apply(anh, p([S1, S2]), faces=mat, detect_subject=False)
    return roi, day, bool(goi)


def test_roi_duoi_phien_that_voi_den_trang(anh_that, mat):
    roi, day, dung = _hai_luot_roi(anh_that, mat, {"bw": {"on": True, "tint_sat": 25}})
    assert dung, "đối chứng: kịch bản phải thật sự đi đường ROI đuôi"
    assert np.array_equal(roi, day)


def test_roi_duoi_bo_cuoc_khi_anh_sang_3d(anh_that, mat):
    """Lỗi SỐNG đo 24/09 (có trước mục này): Ánh sáng 3D đứng giữa ô chân dung và node 29 mà điều kiện 4 không hỏi
    ⇒ băng ROI mất phần chỉnh sáng (mat_demo @900: 17 581 px, max 11,6/255)."""
    roi, day, dung = _hai_luot_roi(anh_that, mat, {"light": {"neutralize": 60.0}})
    assert not dung, "Ánh sáng 3D bật ⇒ ROI đuôi phải bỏ cuộc"
    assert np.array_equal(roi, day)


# =================================================================================================
# E · APP ↔ ENGINE
# =================================================================================================

def _doc(ten: str) -> str:
    return (APP / ten).read_text(encoding="utf-8")


def test_app_khop_engine():
    ts = _doc("lib/types.ts")
    kenh = re.search(r"export const BW_CHANNELS = \[([^\]]*)\] as const;", ts)
    assert kenh and tuple(re.findall(r"'(\w+)'", kenh.group(1))) == bw.KENH
    giai = re.search(r"export const LUT_STAGES = \[([^\]]*)\] as const;", ts)
    assert giai and tuple(re.findall(r"'(\w+)'", giai.group(1))) == color.GIAI_DOAN_LOOK
    assert re.search(r"lut_stage: '" + color.GIAI_DOAN_LOOK[0] + "',", ts)
    khoi = re.search(r"\n  bw: \{([^}]*)\},", ts)
    assert khoi, "TEMPLATE.bw"
    ts_bw = {k: v for k, v in re.findall(r"(\w+): ([\w.]+)", khoi.group(1))}
    for f in dataclasses.fields(BwParams):
        v = getattr(BwParams(), f.name)
        assert f.name in ts_bw, f"TEMPLATE.bw thiếu {f.name}"
        assert (ts_bw[f.name] == "false") if v is False else math.isclose(float(ts_bw[f.name]), float(v)), f.name
    assert "'bw'," in ts.split("export const PARAM_GROUPS")[1].split("] as const")[0]
    co = re.search(r"export const HOAN_THIEN_MUON_FEATURE = '(\w+)';", ts)
    sv = (ROOT / "server" / "service.py").read_text(encoding="utf-8")
    assert co and f'"{co.group(1)}"' in sv


def test_preset_app_hop_le():
    cp = _doc("components/panels/ColorPanel.tsx")
    than = cp.split("export const BW_PRESETS")[1].split("\n];")[0]
    bo = re.findall(r"w: \{ (reds: [^}]*) \}", than)
    assert len(bo) == 6, "sáu preset nhanh: mặc định · da sáng · tương phản · kính lọc đỏ/cam/vàng"
    for i, dong in enumerate(bo):
        w = {k: float(v) for k, v in re.findall(r"(\w+): (-?\d+)", dong)}
        assert tuple(w) == bw.KENH, dong
        assert all(bw.TRONG_SO_MIN <= v <= bw.TRONG_SO_MAX for v in w.values()), dong
        if i == 0:
            assert w == {k: float(v) for k, v in PS.items()}, "preset đầu phải là bộ số Photoshop"


def test_moc_tien_trinh_dung_cho():
    b = pipeline._BUOC_APPLY
    assert b.index("hoanthien") == b.index("background") + 1 == b.index("sharpen") - 1


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
