#!/usr/bin/env python3
"""
BÀN ĐO LỚP CHỈNH CỤC BỘ (HM-RT-08 pha 1, 24/09) — `retouch/localadj.py`. Bàn đo, không phải cổng (cổng:
`tests/test_localadj.py`, `npm run check:retouch:localadj`).

    engine/.venv/bin/python -u engine/bench/do_localadj.py --ca [N]     # hai ca thật: gradient trời · tròn sáng mặt
    engine/.venv/bin/python -u engine/bench/do_localadj.py --khop [N]   # xem 1600 ↔ xuất khổ gốc thu về 1600
    engine/.venv/bin/python -u engine/bench/do_localadj.py --gio        # thời gian bước + chi phí đường TẮT

Thước đo (log2 độ sáng tuyến tính, «khẩu»):
  · `--ca`   gradient −1 EV từ mép trên (A = 0 %, B = 45 % chiều cao): ΔEV TB dải trên A (phải −1,000), dải giữa
             (m ≈ 0,5 ⇒ −0,5), dưới B (phải trùng BIT ảnh vào). Tròn +0,5 EV quanh tâm ảnh (mềm 50): ΔEV lõi, ngoài
             elip trùng bit; ΔE00 TB trong lõi khi thêm nhiệt độ +25 (WB theo `color.wb_gain`).
  · `--khop` hiệu ứng (có − không lớp) ở khung 1600 so với khổ gốc chạy RỒI thu về 1600 (INTER_AREA): lệch TB/p99.
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch import color, core, localadj, pipeline  # noqa: E402
from retouch.localadj import LocalLayer  # noqa: E402
from retouch.localmask import LocalParams, MaskStroke  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

DEMO = ENGINE.parent / "Demo" / "Ảnh Raw demo"
#: Ảnh KHÁC NHAU từng byte (BCPP_09072026_L1_12 ≡ demo_train_12 — không lấy cả hai).
ANH = ["BCPP_03062026_L3_8.JPG", "demo_train_1.JPG", "BCPP_16062026_L1_11.JPG", "demo_train_13.JPG",
       "BCPP_24062026_L1 - 22.JPG", "demo_train_19.JPG"]


def _doc(ten: str, canh: int | None) -> np.ndarray:
    im = cv2.imread(str(DEMO / ten), cv2.IMREAD_COLOR)
    if im is None:
        raise SystemExit(f"không đọc được {ten}")
    if canh:
        h, w = im.shape[:2]
        k = canh / max(h, w)
        im = cv2.resize(im, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    return core.to_float(im)


def _ev(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    la = color.luminance(core.linear(a))
    lb = color.luminance(core.linear(b))
    return np.log2(np.maximum(lb, 1e-5) / np.maximum(la, 1e-5))


def ca(n: int) -> None:
    for ten in ANH[:n]:
        im = _doc(ten, 1600)
        h = im.shape[0]
        g = LocalParams(layers=[LocalLayer(kind="linear", x0=0.5, y0=0.0, x1=0.5, y1=0.45, exposure=-1.0)])
        o = localadj.apply(im, g)
        ev = _ev(im, o)
        khong_kep = color.luminance(core.linear(im)) < 0.9
        tren = ev[:max(2, h // 100)][khong_kep[:max(2, h // 100)]]
        giua = ev[int(0.22 * h):int(0.23 * h)]
        duoi_trung = bool(np.array_equal(o[int(0.46 * h):], im[int(0.46 * h):]))
        r = LocalParams(layers=[LocalLayer(kind="radial", cx=0.5, cy=0.4, rx=0.12, ry=0.16, feather=50.0,
                                           exposure=0.5, temperature=25.0)])
        o2 = localadj.apply(im, r)
        m = localadj.mask(im.shape[:2], r.layers[0])
        loi = m >= 1.0
        ngoai = m <= 0.0
        ev2 = _ev(im, o2)[loi & (color.luminance(core.linear(im)) < 0.45)]
        lab_a = cv2.cvtColor(np.clip(im, 0, 1), cv2.COLOR_BGR2LAB)
        lab_b = cv2.cvtColor(np.clip(o2, 0, 1), cv2.COLOR_BGR2LAB)
        de_b = float(np.median((lab_b[..., 2] - lab_a[..., 2])[loi]))     # b*: + = vàng/ấm
        print(f"{ten:28s} gradient −1 EV: trên A {np.median(tren):+.4f} · giữa {np.median(giua):+.3f} · dưới B trùng bit "
              f"{duoi_trung} | tròn +0,5 EV: lõi {np.median(ev2):+.4f} · Δb* lõi {de_b:+.2f} · ngoài trùng bit "
              f"{bool(np.array_equal(o2[ngoai], im[ngoai]))}")


def khop(n: int) -> None:
    lops = LocalParams(layers=[
        LocalLayer(kind="linear", x0=0.5, y0=0.0, x1=0.5, y1=0.45, exposure=-0.8, saturation=-20.0),
        LocalLayer(kind="radial", cx=0.5, cy=0.4, rx=0.12, ry=0.16, angle=15.0, feather=60.0, exposure=0.5,
                   temperature=20.0)])
    for ten in ANH[:n]:
        nho = _doc(ten, 1600)
        lon = _doc(ten, None)
        hn = localadj.apply(nho, lops) - nho
        hl = localadj.apply(lon, lops) - lon
        hl = cv2.resize(hl, (nho.shape[1], nho.shape[0]), interpolation=cv2.INTER_AREA)
        d = np.abs(hn - hl) * 255
        print(f"{ten:28s} {lon.shape[1]}×{lon.shape[0]} · hiệu ứng TB {np.abs(hn).mean() * 255:.2f}/255 · lệch TB "
              f"{d.mean():.4f} · p99 {np.percentile(d, 99):.3f} · max {d.max():.2f} /255")


def gio() -> None:
    im = _doc(ANH[1], 1600)
    lon = _doc(ANH[1], None)
    rong = LocalParams()
    t0 = time.perf_counter()
    for _ in range(100000):
        localadj.touched(rong)
    print(f"touched (không lớp): {(time.perf_counter() - t0) * 10:.3f} µs/lời")
    p = RetouchParams()
    p.local = LocalParams(strokes=[MaskStroke(group="skin", radius=0.03, points=[0.1, 0.1, 0.2, 0.2])] * 6)
    t0 = time.perf_counter()
    for _ in range(20000):
        pipeline._local_key_prefix(p.local, pipeline.DOAN_PORTRAIT.net_duoi)
    print(f"_local_key_prefix (6 nét, không lớp): {(time.perf_counter() - t0) * 50:.2f} µs/lời")
    for k in (1, 2, 4):
        lp = LocalParams(layers=[LocalLayer(kind="radial" if i % 2 else "linear", exposure=0.5, temperature=10.0,
                                            saturation=10.0) for i in range(k)])
        localadj.apply(im, lp)
        ts = []
        for _ in range(7):
            t0 = time.perf_counter()
            localadj.apply(im, lp)
            ts.append((time.perf_counter() - t0) * 1000)
        print(f"{k} lớp @{im.shape[1]}×{im.shape[0]}: {np.median(ts):.1f} ms (trung vị 7)")
    lp = LocalParams(layers=[LocalLayer(kind="linear", exposure=-0.8), LocalLayer(kind="radial", exposure=0.5)])
    ts = []
    for _ in range(3):
        t0 = time.perf_counter()
        localadj.apply(lon, lp)
        ts.append(time.perf_counter() - t0)
    print(f"2 lớp @{lon.shape[1]}×{lon.shape[0]}: {np.median(ts):.2f} s (trung vị 3)")
    lp = LocalParams(layers=[LocalLayer(kind="radial", cx=0.5, cy=0.4, rx=0.08, ry=0.1, exposure=0.5)])
    ts = []
    for _ in range(3):
        t0 = time.perf_counter()
        localadj.apply(lon, lp)
        ts.append(time.perf_counter() - t0)
    print(f"1 lớp tròn nhỏ @{lon.shape[1]}×{lon.shape[0]} (bỏ dải không chạm): {np.median(ts):.2f} s (trung vị 3)")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ca", type=int, nargs="?", const=6)
    ap.add_argument("--khop", type=int, nargs="?", const=3)
    ap.add_argument("--gio", action="store_true")
    a = ap.parse_args()
    if a.ca:
        ca(a.ca)
    if a.khop:
        khop(a.khop)
    if a.gio:
        gio()


if __name__ == "__main__":
    main()
