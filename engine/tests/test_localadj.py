#!/usr/bin/env python3
"""
LỚP CHỈNH CỤC BỘ (HM-RT-08 pha 1) — máy canh cho `retouch/localadj.py` + móc ở `pipeline._portrait`.

  1 IDENTITY    · công thức cũ (không `layers`) đọc lên `layers == []`; lớp tắt / mọi thanh 0 / loại lạ / hình suy
                  biến ⇒ `touched` False; `pipeline.apply` với các lớp ấy TRÙNG BIT bản không lớp và bước `localadj`
                  KHÔNG được gọi; khoá đoạn chân dung của công thức không lớp == khoá kiểu cũ (chỉ nét).
  2 HÌNH HỌC    · elip: tâm = 1, ngoài bán trục = 0, giữa dải mềm = 0,5, tròn vẫn tròn trên ảnh dọc (bán trục theo cạnh
                  dài), góc 90° đổi trục; gradient: phía A = 1, sau B = 0, giữa = 0,5; `invert` = 1 − m.
  3 PHÉP MÀU    · (đối chứng dương, cùng nguồn với thanh toàn cục) trong lõi mặt nạ = 1: phơi sáng +1 ⇒ độ sáng tuyến
                  tính ×2; nhiệt độ/sắc thái == `color.white_balance`; bão hoà == `color.saturation`; giữa gradient −2 EV
                  ⇒ −1 EV (nội suy theo khẩu); NGOÀI mặt nạ trùng bit ảnh vào.
  4 KHOÁ ĐỆM    · đổi một thanh của lớp ⇒ khoá `PortraitCache`, khoá neo «trước da» và khoá `GeomCache` đều đổi;
                  `PortraitCache` trượt (không trả ảnh cũ). ĐỎ trên `_local_key_prefix` cũ (chỉ đông lạnh `strokes`).
  4b ROI ĐUÔI   · chỉ nét sharpen đổi (có/không lớp) ⇒ đường ROI đuôi vẫn được thử; lớp đổi ⇒ không (đối chứng).
  5 XEM = XUẤT  · cùng cảnh ở 800 và 3200 px: IoU mặt nạ (> 0,5) ≥ 0,99, hiệu ứng lệch TB ≤ 0,5/255 sau thu về 800.
  6 CHIA DẢI    · `apply` qua `core.pmap` == bản chạy một dải (mặt nạ trùng bit theo dải VÀ theo cột cắt).
  7 DÂY         · `_BUOC_APPLY` có `localadj` ngay sau `color`; bước được gọi khi có lớp; cờ `/health` `localAdj`;
                  JSON app → `from_dict` dựng `LocalLayer` thật.
  8 THỜI GIAN   · hai lớp @1600 — ghi số, trần rộng (máy có thể đang chạy việc khác song song).

Chạy:  engine/.venv/bin/python engine/tests/test_localadj.py      (hoặc pytest / run_all)
Gate:  npm run check:retouch:localadj
"""
from __future__ import annotations

import dataclasses
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
for _p in (str(ROOT), str(ROOT / "server")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from retouch import color, core, localadj, localmask, pipeline  # noqa: E402
from retouch.localadj import LocalLayer  # noqa: E402
from retouch.localmask import LocalParams, MaskStroke  # noqa: E402
from retouch.params import ColorParams, RetouchParams  # noqa: E402
from retouch.tuning import EngineTuning  # noqa: E402

T = EngineTuning()
DEMO = ROOT / "tests" / "fixtures" / "mat_pd.jpg"


def _canh(w: int, h: int | None = None) -> np.ndarray:
    """Cảnh tổng hợp float32 gamma 0..1: dốc ngang + dốc dọc + vân tần giữa — có màu để bão hoà/WB thấy."""
    h = h or int(round(w * 0.75))
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = (xs + 0.5) / w, (ys + 0.5) / h
    b = 0.25 + 0.5 * u
    g = 0.30 + 0.4 * v
    r = 0.55 - 0.25 * u + 0.1 * np.sin(2 * np.pi * 6 * v)
    return np.clip(np.stack([b, g, r], axis=-1), 0.02, 0.98).astype(np.float32)


def _p(*layers: LocalLayer, **color_kw) -> RetouchParams:
    p = RetouchParams()
    if color_kw:
        p.color = ColorParams(**color_kw)
    p.local = LocalParams(strokes=[], layers=list(layers))
    return p


def _apply(img: np.ndarray, p: RetouchParams, goi: list | None = None) -> np.ndarray:
    def step(ten: str) -> None:
        if goi is not None:
            goi.append(ten)
    out, _ = pipeline._portrait(img, p, T, step, quality="exact", faces=[], caches=None, skin_field=None)
    return out


def _lum(bgr_gamma: np.ndarray) -> np.ndarray:
    return color.luminance(core.linear(bgr_gamma))


# ─────────────────────────────────────────────────────────────────────────────────────────────────
def test_1_identity() -> None:
    p = RetouchParams.from_dict({"local": {"strokes": []}})
    assert p.local.layers == [] and not localadj.touched(p.local)
    im = _canh(640)
    base_p = _p(exposure=0.3, temperature=12.0)
    base = _apply(im.copy(), base_p)
    nam_im = [
        LocalLayer(kind="radial", enabled=False, exposure=1.0),
        LocalLayer(kind="radial"),                                   # mọi thanh 0
        LocalLayer(kind="brush", exposure=1.0),                      # loại lạ (bản sau)
        LocalLayer(kind="radial", rx=0.0, exposure=1.0),             # suy biến
        LocalLayer(kind="linear", x0=0.4, y0=0.4, x1=0.4, y1=0.4, exposure=1.0),
    ]
    for ly in nam_im:
        pp = _p(ly, exposure=0.3, temperature=12.0)
        goi: list = []
        out = _apply(im.copy(), pp, goi)
        assert np.array_equal(out, base), ly
        assert "localadj" not in goi, ly
    # Khoá của công thức không lớp == khoá kiểu cũ (chỉ nét lọc đuôi) — công thức cũ không đổi một phần tử khoá.
    st = [MaskStroke(group="skin", radius=0.03, points=[0.1, 0.1, 0.2, 0.2]),
          MaskStroke(group="sharpen", radius=0.03, points=[0.3, 0.3])]
    pl = RetouchParams()
    pl.local = LocalParams(strokes=st)
    cu = pipeline._freeze([s for s in st if s.group not in pipeline.DOAN_PORTRAIT.net_duoi])
    assert pipeline._local_key_prefix(pl.local, pipeline.DOAN_PORTRAIT.net_duoi) == cu


def test_2_hinh_hoc() -> None:
    h, w = 400, 600
    L = max(h, w)
    ly = LocalLayer(kind="radial", cx=0.5, cy=0.5, rx=0.2, ry=0.2, feather=50.0)
    m = localadj.mask((h, w), ly)
    cy, cx = h // 2, w // 2
    assert m[cy, cx] > 0.999
    r_px = 0.2 * L                                              # 120 px — cùng cỡ hai trục
    assert m[cy, int(cx + r_px + 2)] == 0.0 and m[int(cy + r_px + 2), cx] == 0.0
    assert m[cy, int(cx + 0.5 * r_px) - 2] > 0.999               # lõi (d ≤ 1 − feather)
    # Giữa dải mềm (d = 0,75) ⇒ 0,5.
    x_mid = cx + 0.75 * r_px - 0.5
    got = float(m[cy, int(round(x_mid))])
    assert abs(got - 0.5) < 0.03, got
    # Tròn vẫn tròn: bề ngang = bề dọc (ảnh dọc).
    md = localadj.mask((w, h), LocalLayer(kind="radial", rx=0.2, ry=0.2, feather=0.0))
    cot = (md > 0.5).any(axis=0).sum()
    hang = (md > 0.5).any(axis=1).sum()
    assert abs(int(cot) - int(hang)) <= 2, (cot, hang)
    assert abs(int(cot) - 2 * 0.2 * 600) <= 2, cot                # bán kính theo CẠNH DÀI (600), không theo W (400)
    # Góc 90° đổi trục.
    e0 = localadj.mask((h, w), LocalLayer(kind="radial", rx=0.3, ry=0.08, feather=0.0))
    e90 = localadj.mask((h, w), LocalLayer(kind="radial", rx=0.3, ry=0.08, angle=90.0, feather=0.0))
    assert (e0 > 0.5).any(axis=0).sum() > 3 * (e0 > 0.5).any(axis=1).sum()
    assert (e90 > 0.5).any(axis=1).sum() > 3 * (e90 > 0.5).any(axis=0).sum()
    # Gradient: A ở trên (y 0,2) đầy, B (y 0,6) hết, giữa 0,5.
    g = localadj.mask((h, w), LocalLayer(kind="linear", x0=0.5, y0=0.2, x1=0.5, y1=0.6))
    assert g[int(0.1 * h), 10] == 1.0 and g[int(0.7 * h), 10] == 0.0
    assert abs(float(g[int(0.4 * h), 300]) - 0.5) < 0.02
    assert np.all(np.diff(g[:, 300]) <= 1e-7)                     # đơn điệu giảm theo hướng A→B
    gi = localadj.mask((h, w), LocalLayer(kind="linear", x0=0.5, y0=0.2, x1=0.5, y1=0.6, invert=True))
    assert np.allclose(gi, 1.0 - g, atol=1e-6)


def test_3_phep_mau() -> None:
    h, w = 300, 400
    im = _canh(w, h)
    lin = core.linear(im)
    lop = dict(kind="radial", cx=0.5, cy=0.5, rx=0.2, ry=0.2, feather=0.0)
    m = localadj.mask((h, w), LocalLayer(**lop))
    loi = cv2.erode((m >= 1.0).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    ngoai = m <= 0.0
    assert loi.sum() > 5000 and ngoai.sum() > 50000

    def ra(**kw) -> np.ndarray:
        return localadj.apply(im.copy(), LocalParams(layers=[LocalLayer(**lop, **kw)]))

    o = ra(exposure=1.0)
    k = _lum(o)[loi] / np.maximum(color.luminance(lin)[loi], 1e-6)
    assert abs(float(np.median(k)) - 2.0) < 0.01, float(np.median(k))
    assert np.array_equal(o[ngoai], im[ngoai])

    o = ra(temperature=40.0, tint=-25.0)
    ref = np.clip(core.gamma(np.clip(color.white_balance(lin, 40.0, -25.0), 0, 1)), 0, 1)
    assert float(np.abs(o[loi] - ref[loi]).max()) < 2e-5
    assert np.array_equal(o[ngoai], im[ngoai])

    o = ra(saturation=60.0)
    ref = np.clip(core.gamma(np.clip(color.saturation(lin, 0.0, 60.0, T), 0, 1)), 0, 1)
    assert float(np.abs(o[loi] - ref[loi]).max()) < 2e-5

    # Gradient ND −2 EV: giữa hai đường (m = 0,5) phải là −1 EV (nội suy theo khẩu), không −0,68 (trộn tuyến tính).
    gl = LocalLayer(kind="linear", x0=0.5, y0=0.0, x1=0.5, y1=1.0, exposure=-2.0)
    o = localadj.apply(im.copy(), LocalParams(layers=[gl]))
    y = h // 2
    ev = np.log2(_lum(o)[y] / np.maximum(color.luminance(lin)[y], 1e-6))
    assert abs(float(np.median(ev)) + 1.0) < 0.03, float(np.median(ev))

    # Hai lớp nối tiếp: lớp sau thấy kết quả lớp trước (+1 rồi +1 ⇒ ×4 ở lõi chung).
    o = localadj.apply(im.copy(), LocalParams(layers=[LocalLayer(**lop, exposure=1.0),
                                                      LocalLayer(**lop, exposure=1.0)]))
    k = _lum(o)[loi] / np.maximum(color.luminance(lin)[loi], 1e-6)
    kk = k[color.luminance(lin)[loi] < 0.2]                       # tránh pixel kẹp trắng
    assert abs(float(np.median(kk)) - 4.0) < 0.03, float(np.median(kk))


def test_4_khoa_dem() -> None:
    a = _p(LocalLayer(kind="radial", exposure=0.5))
    b = _p(LocalLayer(kind="radial", exposure=0.6))
    assert pipeline._portrait_key(a) != pipeline._portrait_key(b), "khoá chân dung bỏ sót local.layers"
    assert pipeline.khoa_truoc_da(a) != pipeline.khoa_truoc_da(b), "khoá neo «trước da» bỏ sót local.layers"
    assert pipeline.GeomCache._key_of(a, None) != pipeline.GeomCache._key_of(b, None)
    pc = pipeline.PortraitCache()
    arr = np.zeros((8, 8, 3), np.float32)
    pc.put(a, arr)
    assert pc.get(a) is not None
    assert pc.get(b) is None, "kéo thanh của lớp mà ô chân dung TRÚNG ⇒ ảnh đứng im"
    # Tắt lớp cũng phải trượt (khoá giữ TRỌN, kể cả lớp nằm im).
    c = _p(LocalLayer(kind="radial", exposure=0.5, enabled=False))
    assert pipeline._portrait_key(a) != pipeline._portrait_key(c)


def test_4b_duong_roi_duoi() -> None:
    """Đường ROI đuôi (nét sharpen/hạt chỉ vẽ lại hộp nét) vẫn được THỬ khi chỉ nét đuôi đổi — có lớp hay không.
    Pixel không đổi dù đường ấy tắt (nó rơi về toàn khung), nên chỉ phép canh điều kiện này bắt được việc mất tăng tốc."""
    i = pipeline.ten_thanh_phan(pipeline.DOAN_GEOM).index("local")
    for lops in ([], [LocalLayer(kind="radial", exposure=0.4)]):
        a, b = _p(*lops), _p(*lops)
        a.local.strokes = [MaskStroke(group="sharpen", radius=0.03, points=[0.2, 0.2])]
        b.local.strokes = [MaskStroke(group="sharpen", radius=0.03, points=[0.2, 0.2, 0.3, 0.3])]
        ka, kb = pipeline.GeomCache._key_of(a, None), pipeline.GeomCache._key_of(b, None)
        assert pipeline._local_chi_lech_net(ka[i], kb[i]), f"ROI đuôi bị tắt khi {len(lops)} lớp"
    # Đối chứng: lớp đổi ⇒ KHÔNG được đi ROI đuôi (lớp chạy trước điểm cắt).
    a, b = _p(LocalLayer(kind="radial", exposure=0.4)), _p(LocalLayer(kind="radial", exposure=0.5))
    ka, kb = pipeline.GeomCache._key_of(a, None), pipeline.GeomCache._key_of(b, None)
    assert not pipeline._local_chi_lech_net(ka[i], kb[i])


def test_5_xem_bang_xuat() -> None:
    lops = [LocalLayer(kind="radial", cx=0.42, cy=0.47, rx=0.18, ry=0.11, angle=25.0, feather=60.0,
                       exposure=0.8, temperature=-20.0, saturation=30.0),
            LocalLayer(kind="linear", x0=0.3, y0=0.0, x1=0.45, y1=0.55, exposure=-1.2, tint=15.0)]
    nho, lon = _canh(800), _canh(3200)
    iou_min = 1.0
    for ly in lops:
        mn = localadj.mask(nho.shape[:2], ly) > 0.5
        ml = cv2.resize(localadj.mask(lon.shape[:2], ly), (800, 600), interpolation=cv2.INTER_AREA) > 0.5
        iou = (mn & ml).sum() / max((mn | ml).sum(), 1)
        iou_min = min(iou_min, float(iou))
    assert iou_min >= 0.99, iou_min
    p = LocalParams(layers=lops)
    hn = localadj.apply(nho.copy(), p) - nho
    hl = cv2.resize(localadj.apply(lon.copy(), p) - lon, (800, 600), interpolation=cv2.INTER_AREA)
    lech = float(np.abs(hn - hl).mean() * 255)
    tac = float(np.abs(hn).mean() * 255)
    assert tac > 5.0 and lech <= 0.5, (tac, lech)
    print(f"      IoU mặt nạ min {iou_min:.4f} · hiệu ứng TB {tac:.2f}/255 · lệch xem↔xuất TB {lech:.4f}/255")


def test_6_chia_dai() -> None:
    im = _canh(900, 1400)
    p = LocalParams(layers=[LocalLayer(kind="radial", cx=0.5, cy=0.3, rx=0.15, ry=0.2, exposure=0.7),
                            LocalLayer(kind="linear", x0=0.1, y0=0.9, x1=0.2, y1=0.5, saturation=-40.0)])
    song = localadj.apply(im.copy(), p)
    core._IN_BAND.on = True
    try:
        mot = localadj.apply(im.copy(), p)
    finally:
        core._IN_BAND.on = False
    # Mặt nạ + phép lớp trùng bit theo dải; phần lệch còn lại là của `core.linear`/`core.gamma` (cv2.pow ở đuôi
    # SIMD lệch ≤ 1 ULP theo cách chia — đo 24/09: linear 3,0e-8 · gamma 1,19e-7 trên chính cảnh này, CÓ SẴN trước
    # HM-RT-08). Trần 2 ULP của 1,0; không một pixel 8-bit nào đổi.
    assert float(np.abs(song - mot).max()) <= 2.4e-7
    assert np.array_equal(core.to_u8(song), core.to_u8(mot))
    for ly in p.layers:
        hn = localadj._hinh(ly, 900, 1400)
        ca = localadj._mask_rows(hn, 0, 1400, 900)
        ghep = np.concatenate([localadj._mask_rows(hn, a, b - a, 900) if localadj._mask_rows(hn, a, b - a, 900)
                               is not None else np.zeros((b - a, 900), np.float32)
                               for a, b in ((0, 333), (333, 700), (700, 1400))])
        assert np.array_equal(ca, ghep), ly.kind
        assert np.array_equal(ca[:, 211:517], localadj._mask_rows(hn, 0, 1400, 900, 211, 517)), ly.kind   # cắt cột


def test_7_day() -> None:
    i = pipeline._BUOC_APPLY.index("localadj")
    assert pipeline._BUOC_APPLY[i - 1] == "color" and pipeline._BUOC_APPLY[i + 1] == "noise"
    goi: list = []
    out = _apply(_canh(320), _p(LocalLayer(kind="radial", exposure=0.5)), goi)
    assert "localadj" in goi and out.dtype == np.float32
    src = (ROOT / "server" / "service.py").read_text(encoding="utf-8")
    assert '"localAdj"' in src
    p = RetouchParams.from_dict({"local": {"strokes": [], "layers": [
        {"id": "a", "kind": "linear", "x0": 0.2, "y0": 0.1, "x1": 0.2, "y1": 0.5, "exposure": -1,
         "khoa_la": 3}, "rac"]}})
    assert len(p.local.layers) == 1 and isinstance(p.local.layers[0], LocalLayer)
    assert p.local.layers[0].exposure == -1 and localadj.touched(p.local)
    # Lược đồ trường lớp khớp bản sao TS (`types.ts` · `LocalAdjLayer`) — tên nào thiếu bên kia là lớp câm.
    ts = (ROOT.parent / "app" / "src" / "lib" / "types.ts").read_text(encoding="utf-8")
    khoi = ts[ts.index("export interface LocalAdjLayer"):]
    khoi = khoi[:khoi.index("\n}\n")]
    for f in dataclasses.fields(LocalLayer):
        assert f"  {f.name}:" in khoi or f"  {f.name}?:" in khoi, f.name


def test_8_thoi_gian() -> None:
    im = _canh(1600, 1067)
    p = LocalParams(layers=[LocalLayer(kind="radial", exposure=0.6, temperature=10.0),
                            LocalLayer(kind="linear", exposure=-1.0, saturation=-20.0)])
    localadj.apply(im, p)
    ts = []
    for _ in range(5):
        t0 = time.perf_counter()
        localadj.apply(im, p)
        ts.append((time.perf_counter() - t0) * 1000)
    ms = float(np.median(ts))
    print(f"      hai lớp @1600×1067: {ms:.1f} ms (trung vị 5 lượt)")
    assert ms < 400.0, ms


TESTS = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]


def main() -> int:
    hong = 0
    for ten, fn in TESTS:
        t0 = time.time()
        try:
            fn()
            print(f"  ✓ {ten}  ({time.time() - t0:.2f}s)")
        except Exception as e:  # noqa: BLE001
            hong += 1
            print(f"  ✗ {ten}: {type(e).__name__}: {e}")
    print(f"\n{len(TESTS) - hong}/{len(TESTS)} phép xanh")
    return 1 if hong else 0


if __name__ == "__main__":
    raise SystemExit(main())
