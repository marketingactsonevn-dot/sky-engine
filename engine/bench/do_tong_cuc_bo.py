#!/usr/bin/env python3
"""
BÀN ĐO TÔNG CỤC BỘ (HM-RT-07, 24/09) — `retouch/tong_cuc_bo.py`. Bàn đo, không phải cổng (cổng:
`tests/test_tong_cuc_bo.py`, `npm run check:retouch:tonglocal`).

    engine/.venv/bin/python -u engine/bench/do_tong_cuc_bo.py --nac          # đối chứng dương bậc thang xám
    engine/.venv/bin/python -u engine/bench/do_tong_cuc_bo.py --khoi [N]     # khối mặt + quầng, quét bán kính × eps
    engine/.venv/bin/python -u engine/bench/do_tong_cuc_bo.py --khop [N]     # xem trước 1600 ↔ xuất khổ gốc
    engine/.venv/bin/python -u engine/bench/do_tong_cuc_bo.py --gio          # thời gian 1600 / 45 MP

Ba thước đo của `--khoi`, tính trên log2 độ sáng (khẩu), ảnh 1600 px, cùng giá trị thanh +60 cho bản CỤC BỘ
(`local_shadows`) và bản CŨ (`shadows` toàn cục — cùng mặt nạ, cùng biên độ):
  · nâng TB   — ΔS trung bình trên vùng tối (S_nền < −1,5 khẩu từ xám): hai bản phải nâng cùng cỡ;
  · giữ khối  — std(S − mờ(S)) SAU / TRƯỚC trên vùng ấy (mờ = Gauss σ 1 % cạnh dài): 1,0 = khối nguyên vẹn,
                < 1 = mặt/vest bị làm phẳng. Bản cũ < 1 theo định nghĩa (mặt nạ từng pixel nâng chỗ tối
                nhiều hơn chỗ sáng); bản cục bộ phải gần 1;
  · quầng     — ΔS TB của pixel SÁNG (S > +0,5) nằm sát vùng tối (≤ bán kính nền) trừ ΔS TB của pixel sáng
                xa vùng tối (> 3 × bán kính): phông trắng sát tóc bị nâng theo tóc. Bản cũ ≈ 0 theo định
                nghĩa; ngưỡng thấy được 0,25 khẩu (cùng mốc `color._BRIL_EPS`).
"""
from __future__ import annotations

import argparse
import dataclasses
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch import color, core, tong_cuc_bo  # noqa: E402
from retouch.params import ColorParams  # noqa: E402
from retouch.tuning import EngineTuning  # noqa: E402

DEMO = ENGINE.parent / "Demo" / "Ảnh Raw demo"
#: Sáu ảnh KHÁC NHAU từng byte (BCPP_09072026_L1_12 và demo_train_12 là CÙNG một file — đã kiểm md5).
ANH = ("BCPP_03062026_L3_8.JPG", "BCPP_09072026_L1_12.JPG", "BCPP_16062026_L1_11.JPG",
       "demo_train_1.JPG", "demo_train_13.JPG", "demo_train_2.JPG")


def _doc(ten: str, canh: int | None) -> np.ndarray:
    img = core.imread(str(DEMO / ten), cv2.IMREAD_COLOR)
    if img is None:
        raise SystemExit(f"không đọc được {ten}")
    if canh:
        h, w = img.shape[:2]
        k = canh / max(h, w)
        if k < 1:
            img = cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    return core.to_float(img)


def _S(bgr_gamma: np.ndarray) -> np.ndarray:
    lum = color.luminance(core.linear(bgr_gamma))
    return np.log2(np.maximum(lum, 1e-5) / color.MID_GRAY)


def _ap(bgr: np.ndarray, t: EngineTuning, **kw) -> np.ndarray:
    color._MEMO = color._DoanMemo()
    return color.apply(bgr, ColorParams(**kw), t)


# =================================================================================================
# --nac · đối chứng dương: bậc thang xám
# =================================================================================================


def nac() -> None:
    """Mỗi bậc là MỘT ảnh xám PHẲNG 64×64 (phương sai 0 ⇒ S_nền = S đúng tuyệt đối, không lệ thuộc bán kính);
    đo ΔEV so với bảng `bang_do_loi` (lý thuyết), bỏ bậc mà ảnh ra vượt trắng (kẹp khi về gamma)."""
    t = EngineTuning()
    ev = np.arange(-12.0, 1.01, 0.5)                                # EV tính từ trắng
    print("bậc thang xám — ΔEV đo so với bảng `bang_do_loi` (lý thuyết)")
    for k in tong_cuc_bo.TRUONG_EQ + tong_cuc_bo.TRUONG_SH:
        for v in (50.0, -50.0):
            p = ColorParams(**{k: v})
            x, g = tong_cuc_bo.bang_do_loi(p, t)
            do, lt = [], []
            for e in ev:
                anh = core.gamma(np.full((64, 64, 3), 2.0 ** e, np.float32))
                do.append(float((_S(_ap(anh, t, **{k: v})) - _S(anh)).mean()))
                xg = e - np.log2(color.MID_GRAY)
                lt.append(float(np.interp(np.clip(xg, x[0], x[-1]), x, g)))
            do, lt = np.array(do), np.array(lt)
            m = (ev + np.maximum(lt, 0.0)) <= -0.05
            i = int(np.argmax(np.abs(do[m])))
            print(f"  {k:17s} {v:+5.0f}: đỉnh ở {ev[m][i]:+5.1f} EV · ΔEV đỉnh {do[m][i]:+.3f}"
                  f" · lệch lý thuyết max {np.abs(do[m] - lt[m]).max():.4f} khẩu ({int(m.sum())} bậc)")


# =================================================================================================
# --khoi · giữ khối + quầng, quét bán kính × eps
# =================================================================================================


def _thuoc(s0: np.ndarray, s1: np.ndarray, s_cu: np.ndarray, nen: np.ndarray,
           r_px: int) -> tuple[float, float, float, float]:
    """(nâng TB, giữ khối σ1 %, giữ khối σ5 %, quầng) — xem docstring đầu file. `s_cu` = bản cũ cùng thanh."""
    canh = max(s0.shape)
    vung = nen < -1.5
    nang = float((s1 - s0)[vung].mean())
    kh = []
    for sig in (0.01 * canh, 0.05 * canh):
        hp0 = s0 - cv2.GaussianBlur(s0, (0, 0), sig)
        hp1 = s1 - cv2.GaussianBlur(s1, (0, 0), sig)
        kh.append(float(hp1[vung].std() / max(hp0[vung].std(), 1e-6)))
    # QUẦNG = vượt của bản cục bộ so với bản cũ ở pixel KHÔNG tối (S > −0,5) sát vùng rất tối (S < −2,5,
    # ≤ bán kính nền): bản cũ nâng đúng theo chính pixel, phần hơn là nền bị tóc kéo tối ⇒ phông sáng lên.
    toi = (s0 < -2.5).astype(np.uint8)
    kc = cv2.distanceTransform(1 - toi, cv2.DIST_L2, 5)
    gan = (s0 > -0.5) & (kc <= r_px) & (kc > 0)
    if gan.sum() < 200:
        return nang, kh[0], kh[1], float("nan")
    return nang, kh[0], kh[1], float(np.percentile((s1 - s_cu)[gan], 99))


def khoi(n_anh: int) -> None:
    anh = [(_ten, _doc(_ten, 1600)) for _ten in ANH[:n_anh]]
    t0 = EngineTuning()
    cu = {ten: _S(_ap(a, t0, shadows=60.0)) for ten, a in anh}
    print("vùng tối nâng +60 — BẢN CŨ (shadows toàn cục)")
    for ten, a in anh:
        s0 = _S(a)
        nen = tong_cuc_bo.do_sang_nen(core.linear(a), t0)
        r_px = color._radius(a.shape, t0.color_tcb_radius)
        n, k1, k5, _ = _thuoc(s0, cu[ten], cu[ten], nen, r_px)
        print(f"  {ten:26s} nâng TB {n:+.3f} · giữ khối σ1% {k1:.3f} · σ5% {k5:.3f}")
    print("BẢN CỤC BỘ (local_shadows +60) — quét color_tcb_radius × color_tcb_eps; quầng = p99 vượt bản cũ (khẩu)")
    for r in (0.02, 0.04, 0.06, 0.10):
        for eps in (0.25, 0.5, 1.0, 2.0, 4.0):
            t = dataclasses.replace(EngineTuning(), color_tcb_radius=r, color_tcb_eps=eps)
            hang = []
            for ten, a in anh:
                s0 = _S(a)
                nen = tong_cuc_bo.do_sang_nen(core.linear(a), t)
                r_px = color._radius(a.shape, r)
                hang.append(_thuoc(s0, _S(_ap(a, t, local_shadows=60.0)), cu[ten], nen, r_px))
            h = np.array(hang)
            q = h[:, 3][np.isfinite(h[:, 3])]
            print(f"  r={r:.2f} eps={eps:4.2f}: nâng {h[:, 0].mean():+.3f} · khối σ1% {h[:, 1].mean():.3f}"
                  f" (tệ {h[:, 1].min():.3f}) · σ5% {h[:, 2].mean():.3f} (tệ {h[:, 2].min():.3f}) · quầng TB"
                  f" {q.mean() if q.size else float('nan'):+.3f} tệ {q.max() if q.size else float('nan'):+.3f}"
                  f" ({q.size} ảnh)")


# =================================================================================================
# --khop · xem trước ↔ xuất
# =================================================================================================


def khop(n_anh: int) -> None:
    """Hiệu ứng (có − không) ở 1600 so với hiệu ứng ở khổ gốc thu về 1600, đơn vị u8."""
    t = EngineTuning()
    bo = {"local_shadows": 60.0, "local_highlights": -40.0, "toneeq_m6": 40.0, "toneeq_m2": -30.0}
    for ten in ANH[:n_anh]:
        full = _doc(ten, None)
        nho = _doc(ten, 1600)
        h, w = nho.shape[:2]
        t0 = time.perf_counter()
        eff_full = _ap(full, t, **bo) - full
        dt = time.perf_counter() - t0
        eff_full = cv2.resize(eff_full, (w, h), interpolation=cv2.INTER_AREA)
        eff_nho = _ap(nho, t, **bo) - nho
        d = np.abs(eff_full - eff_nho) * 255.0
        tb = np.abs(eff_nho).mean() * 255.0
        print(f"  {ten:26s} {full.shape[1]}×{full.shape[0]}: hiệu ứng TB {tb:.2f}/255 · lệch xem↔xuất TB "
              f"{d.mean():.3f} · p99 {np.percentile(d, 99):.2f} · max {d.max():.2f} /255 · xuất {dt:.1f} s")


# =================================================================================================
# --gio · thời gian
# =================================================================================================


def gio() -> None:
    t = EngineTuning()
    for canh in (1600, None):
        a = _doc("demo_train_1.JPG", canh)
        lin = core.linear(a)
        p = ColorParams(local_shadows=60.0, toneeq_m4=30.0, toneeq_0=-20.0)
        ms = []
        for _ in range(3 if canh else 1):
            t0 = time.perf_counter()
            tong_cuc_bo.apply(lin, p, t)
            ms.append((time.perf_counter() - t0) * 1000)
        c = []
        for _ in range(3 if canh else 1):
            t0 = time.perf_counter()
            color._raw_cham(ColorParams(shadows=10.0))
            c.append((time.perf_counter() - t0) * 1e6)
        print(f"  {a.shape[1]}×{a.shape[0]}: bước tông cục bộ min {min(ms):.0f} ms · cổng `_raw_cham` {min(c):.1f} µs")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--nac", action="store_true")
    ap.add_argument("--khoi", type=int, nargs="?", const=6)
    ap.add_argument("--khop", type=int, nargs="?", const=2)
    ap.add_argument("--gio", action="store_true")
    a = ap.parse_args()
    if a.nac:
        nac()
    if a.khoi:
        khoi(a.khoi)
    if a.khop:
        khop(a.khop)
    if a.gio:
        gio()
