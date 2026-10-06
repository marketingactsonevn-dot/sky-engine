#!/usr/bin/env python3
"""
HM-RT-22 — BÀN ĐO khử nhiễu MÀU wavelet (`noise.chroma_method = "wavelet"`) và khử ĐIỂM XUNG
(`noise.impulse`). Mọi con số trong docstring `retouch/noise_wavelet.py` và mục HM-RT-22 của
`retouch/noise.py` lấy từ đây; đổi thuật toán/hằng thì chạy lại và SỬA docstring.

    engine/.venv/bin/python -u engine/bench/do_nr_wavelet.py           # chất lượng + xung + giờ 1600
    engine/.venv/bin/python -u engine/bench/do_nr_wavelet.py --quet    # quét hằng (tầng, K, T_MAX, co ngót)
    engine/.venv/bin/python -u engine/bench/do_nr_wavelet.py --45mp    # giờ + RSS đỉnh ở 8192×5464
    engine/.venv/bin/python -u engine/bench/do_nr_wavelet.py --xung    # chỉ phần điểm xung
    engine/.venv/bin/python -u engine/bench/do_nr_wavelet.py --gio     # chỉ giờ ở 1600 px

=================================================================================================
ĐỐI CHỨNG DƯƠNG: ẢNH SẠCH + NHIỄU TỔNG HỢP ĐÃ BIẾT
=================================================================================================
Ảnh «sạch» = ảnh R5m2 45 MP (ISO 1000–1600) THU về 1600 px bằng INTER_AREA — phép trung bình ~26
pixel mỗi điểm đã xoá nhiễu cảm biến gốc, nên nó là đáp án. Nhiễu cộng vào ở miền TUYẾN TÍNH (đúng chỗ
cảm biến sinh ra nó): σ² = k_shot·lin + k_read², RIÊNG từng kênh (⇒ có cả nhiễu sáng lẫn nhiễu màu),
một nửa trắng + một nửa đã làm mờ σ 1,5 px (vệt loang do nội suy Bayer), rồi đưa về gamma. Ba mức:

    nhe   k_shot 0,0004  k_read 0,002       ~ ISO 3200 xem vừa khung
    vua   k_shot 0,0016  k_read 0,004       ~ ISO 6400
    nang  k_shot 0,0064  k_read 0,008       ~ ISO 12800 mô phỏng

Thước (so với ảnh sạch, Lab của `core.to_lab`):
    ΔE_màu   trung bình √(Δa² + Δb²) toàn ảnh — nhiễu màu còn lại + màu thật bị làm phẳng
    ΔE_viền  cùng thước, CHỈ trên 5% pixel có gradient màu THẬT mạnh nhất (nở 2 px) — «loang màu
             qua viền áo/tóc» (color bleeding): phương pháp nào san phẳng viền sẽ đỏ ở đây
    SSIM_ab  SSIM của a và b (trung bình hai kênh), `skimage.metrics`

Mỗi phương pháp được chấm ở MỨC TỐT NHẤT của nó (quét `color` 10…100, `color_detail` 50) theo ΔE_màu
trung bình trên 4 ảnh — so hai phương pháp ở cùng con số thanh trượt là so hai thang khác nhau.

=================================================================================================
ĐIỂM XUNG
=================================================================================================
    · giá trên ẢNH SẠCH: 6 ảnh 1600 px, số pixel `impulse_mask` bắt (mọi pixel bị bắt là báo nhầm)
    · tỉ lệ bắt: ảnh nhiễu (3 mức) + 300 xung (pixel nóng MỘT kênh; «mạnh» lệch 0,35–0,8, «yếu»
      0,12–0,3) rải ở vùng TỐI (L < 35), đếm bao nhiêu xung nằm trong mặt nạ

LẤY NHỎ NHẤT của các lần đo giờ (cùng lý do `do_noise.py`: tranh CPU chỉ làm số TO RA).
"""
from __future__ import annotations

import json
import os
import resource
import subprocess
import sys
import time
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))

from retouch import core, noise, noise_wavelet  # noqa: E402
from retouch.params import NoiseParams  # noqa: E402

DEMO = HERE.parents[2] / "Demo" / "Ảnh Raw demo"
ANH = ("demo_train_1.JPG", "demo_train_7.JPG", "BCPP_03062026_L3_8.JPG", "demo_train_30.JPG",
       "demo_train_12.JPG", "demo_train_44.JPG")
#: 4 ảnh đầu cho bàn chất lượng, cả 6 cho giá xung trên ảnh sạch.
SO_ANH_CL = 4
CANH = 1600
MUC = {"nhe": (0.0004, 0.002), "vua": (0.0016, 0.004), "nang": (0.0064, 0.008)}
QUET_COLOR = (10, 20, 30, 40, 50, 60, 70, 80, 90, 100)
_CACHE = Path(os.environ.get("TMPDIR", "/tmp")) / "sky-bench-nr-wavelet"


# ── ảnh ──────────────────────────────────────────────────────────────────────────────────────────


def _sach(ten: str, canh: int = CANH) -> np.ndarray:
    """Ảnh sạch float32 BGR 0..1, cạnh dài `canh`. Đệm PNG trong TMPDIR (giải mã 45 MP ~0,4 s/ảnh)."""
    _CACHE.mkdir(parents=True, exist_ok=True)
    p = _CACHE / f"{Path(ten).stem}_{canh}.png"
    if not p.exists():
        img = core.imread(DEMO / ten)
        if img is None:
            raise FileNotFoundError(DEMO / ten)
        h, w = img.shape[:2]
        k = canh / max(h, w)
        img = cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
        cv2.imwrite(str(p), img)
    return cv2.imread(str(p), cv2.IMREAD_COLOR).astype(np.float32) / 255.0


def _nhieu(sach: np.ndarray, muc: str, seed: int) -> np.ndarray:
    k_shot, k_read = MUC[muc]
    rng = np.random.default_rng(seed)
    lin = core.linear(np.clip(sach, 0.0, 1.0))
    trang = rng.standard_normal(sach.shape).astype(np.float32)
    mo = cv2.GaussianBlur(trang, (0, 0), 1.5)
    mo /= float(mo.std()) + 1e-9
    f = 0.5 * trang + 0.5 * mo
    f /= float(f.std()) + 1e-9
    sigma = np.sqrt(k_shot * lin + k_read * k_read)
    return core.gamma(np.clip(lin + sigma * f, 0.0, 1.0)).astype(np.float32)


def _mat_na_vien(lab_sach: np.ndarray) -> np.ndarray:
    """5% pixel có gradient màu THẬT mạnh nhất, nở 2 px."""
    g = np.zeros(lab_sach.shape[:2], np.float32)
    for c in (1, 2):
        gx = cv2.Sobel(lab_sach[:, :, c], cv2.CV_32F, 1, 0, ksize=3)
        gy = cv2.Sobel(lab_sach[:, :, c], cv2.CV_32F, 0, 1, ksize=3)
        g += gx * gx + gy * gy
    m = (g >= np.percentile(g, 95)).astype(np.uint8)
    return cv2.dilate(m, np.ones((5, 5), np.uint8)).astype(bool)


def _thuoc(ra: np.ndarray, lab_sach: np.ndarray, vien: np.ndarray) -> tuple[float, float, float]:
    from skimage.metrics import structural_similarity as ssim
    lab = core.to_lab(np.clip(ra, 0.0, 1.0))
    d = np.sqrt((lab[:, :, 1] - lab_sach[:, :, 1]) ** 2 + (lab[:, :, 2] - lab_sach[:, :, 2]) ** 2)
    s = np.mean([ssim(lab[:, :, c], lab_sach[:, :, c], data_range=255.0) for c in (1, 2)])
    return float(d.mean()), float(d[vien].mean()), float(s)


# ── chất lượng ───────────────────────────────────────────────────────────────────────────────────


def _bo_anh() -> list[tuple[np.ndarray, np.ndarray, dict[str, np.ndarray]]]:
    out = []
    for i, ten in enumerate(ANH[:SO_ANH_CL]):
        s = _sach(ten)
        lab = core.to_lab(s)
        out.append((lab, _mat_na_vien(lab), {m: _nhieu(s, m, 100 + i) for m in MUC}))
    return out


def _cham(bo, muc: str, method: str, color: float, detail: float = 50.0) -> tuple[float, float, float]:
    p = NoiseParams(color=color, color_detail=detail, chroma_method=method)
    r = [_thuoc(noise.reduce(n[muc], p), lab, vien) for lab, vien, n in bo]
    return tuple(float(np.mean([x[k] for x in r])) for k in range(3))  # type: ignore[return-value]


def _tot_nhat(bo, muc: str, method: str) -> tuple[int, tuple[float, float, float]]:
    best = None
    for c in QUET_COLOR:
        m = _cham(bo, muc, method, c)
        if best is None or m[0] < best[1][0]:
            best = (c, m)
    assert best is not None
    return best


def chat_luong(bo) -> None:
    print("CHẤT LƯỢNG — ΔE_màu / ΔE_viền / SSIM_ab, trung bình 4 ảnh 1600 px, mức tốt nhất mỗi cách")
    for muc in MUC:
        goc = [_thuoc(n[muc], lab, vien) for lab, vien, n in bo]
        g = tuple(float(np.mean([x[k] for x in goc])) for k in range(3))
        print(f"  [{muc:4s}] nhiễu nguyên     ΔE {g[0]:5.2f}  viền {g[1]:5.2f}  SSIM {g[2]:.3f}")
        for method in ("guided", "wavelet"):
            c, m = _tot_nhat(bo, muc, method)
            print(f"  [{muc:4s}] {method:8s} @{c:3d}  ΔE {m[0]:5.2f}  viền {m[1]:5.2f}  SSIM {m[2]:.3f}")


def quet(bo) -> None:
    """Quét hằng của `noise_wavelet` — mỗi cấu hình chấm ở mức `color` tốt nhất của nó."""
    goc = (noise_wavelet.TANG_REF, noise_wavelet.K_LUMA_REF, noise_wavelet.T_MAX, noise_wavelet._he_so_giu)

    def _rt_tron(x, am_nghich, e_l):
        # Cách làm mượt hệ số của `ShrinkAllAB`: f = 1 − e^(…) (KHÔNG bình phương), f̄ = hộp 3×3,
        # rồi (f̄² + f²)/(f̄ + f + 0,01).
        f = cv2.multiply(x, x, scale=-float(am_nghich))
        if e_l is not None:
            f += e_l
        f = 1.0 - cv2.exp(f)
        fb = cv2.blur(f, (3, 3))
        return (fb * fb + f * f) / (fb + f + np.float32(0.01))

    def _chay(nhan: str) -> None:
        dong = []
        for muc in MUC:
            c, m = _tot_nhat(bo, muc, "wavelet")
            dong.append(f"{muc} {m[0]:.2f}/{m[1]:.2f}@{c}")
        print(f"  {nhan:28s} " + " · ".join(dong))

    try:
        print("QUÉT HẰNG — ΔE_màu/ΔE_viền@color tốt nhất, ba mức nhiễu")
        for t in (3, 4, 5):
            noise_wavelet.TANG_REF = t
            _chay(f"TANG_REF {t}")
        noise_wavelet.TANG_REF = goc[0]
        for k in (9.0, 36.0, 144.0):
            noise_wavelet.K_LUMA_REF = k
            _chay(f"K_LUMA_REF {k:g}")
        noise_wavelet.K_LUMA_REF = goc[1]
        for tm in (5.0, 8.0, 10.0):
            noise_wavelet.T_MAX = tm
            _chay(f"T_MAX {tm:g}")
        noise_wavelet.T_MAX = goc[2]
        noise_wavelet._he_so_giu = _rt_tron
        _chay("co ngót kiểu ShrinkAllAB")
    finally:
        (noise_wavelet.TANG_REF, noise_wavelet.K_LUMA_REF, noise_wavelet.T_MAX,
         noise_wavelet._he_so_giu) = goc


# ── điểm xung ────────────────────────────────────────────────────────────────────────────────────


def xung() -> None:
    print("ĐIỂM XUNG — giá trên ảnh SẠCH (pixel bị bắt, 6 ảnh) · tỉ lệ bắt 300 xung vùng tối")
    sach = [_sach(t) for t in ANH]
    for s_ in (30, 60, 100):
        dem = [int(noise_wavelet.impulse_mask(core.to_lab(s), s_ / 100.0).sum()) for s in sach]
        print(f"  impulse {s_:3d}: ảnh sạch bị chạm {min(dem):6d}–{max(dem):6d} px "
              f"(tối đa {max(dem) / sach[0].shape[0] / sach[0].shape[1] * 100:.2f}%)")
    for ten_bien, bien in XUNG_BIEN.items():
        for muc in MUC:
            tl: dict[int, list[float]] = {30: [], 60: [], 100: []}
            for i, ten in enumerate(ANH[:SO_ANH_CL]):
                n = _nhieu(_sach(ten), muc, 200 + i)
                lab0 = core.to_lab(n)
                rng = np.random.default_rng(300 + i)
                ys, xs = np.nonzero(lab0[4:-4, 4:-4, 0] < 35.0)
                chon = rng.choice(len(ys), size=min(300, len(ys)), replace=False)
                y, x = ys[chon] + 4, xs[chon] + 4
                kenh = rng.integers(0, 3, size=len(y))
                n[y, x, kenh] = np.clip(n[y, x, kenh] + rng.uniform(*bien, size=len(y)), 0, 1)
                lab = core.to_lab(n)
                for s_ in tl:
                    m = noise_wavelet.impulse_mask(lab, s_ / 100.0)
                    tl[s_].append(float(m[y, x].mean()))
            print(f"  xung {ten_bien:4s} [{muc:4s}] bắt "
                  + " · ".join(f"impulse {s_}: {np.mean(v) * 100:4.0f}%" for s_, v in tl.items()))


# ── thời gian ────────────────────────────────────────────────────────────────────────────────────


def _gio(fn, lan: int) -> float:
    fn()
    best = 1e9
    for _ in range(lan):
        t0 = time.perf_counter()
        fn()
        best = min(best, time.perf_counter() - t0)
    return best


#: Biên độ xung cộng vào MỘT kênh (thang gamma 0..1): pixel nóng rõ, và đốm mờ khó bắt.
XUNG_BIEN = {"manh": (0.35, 0.8), "yeu": (0.12, 0.3)}


CA_GIO = {
    "guided color=60": dict(color=60.0),
    "wavelet color=60": dict(color=60.0, chroma_method="wavelet"),
    "impulse=50": dict(impulse=50.0),
    "wavelet + impulse": dict(color=60.0, chroma_method="wavelet", impulse=50.0),
    "guided + luminance": dict(color=60.0, luminance=60.0),
    "wavelet + luminance": dict(color=60.0, luminance=60.0, chroma_method="wavelet"),
}


def gio_1600() -> None:
    img = _nhieu(_sach(ANH[0]), "vua", 7)
    print(f"THỜI GIAN `noise.reduce` — {img.shape[1]}×{img.shape[0]}, nhỏ nhất 5 lần")
    for ten, kw in CA_GIO.items():
        p = NoiseParams(**kw)
        print(f"  {ten:22s} {_gio(lambda: noise.reduce(img, p), 5) * 1000:7.1f} ms")


def _con_45mp(ten: str) -> None:
    """Chạy TRONG tiến trình con: một ca, in JSON {ms, rss_mb}. RSS đỉnh = ru_maxrss của cả tiến trình."""
    img = cv2.resize(_nhieu(_sach(ANH[0], 2000), "vua", 7), (5464, 8192), interpolation=cv2.INTER_LINEAR)
    nen = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    p = NoiseParams(**CA_GIO[ten])
    t0 = time.perf_counter()
    noise.reduce(img, p)
    ms = (time.perf_counter() - t0) * 1000
    dinh = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    print(json.dumps({"ms": ms, "rss_mb": dinh / 2**20, "them_mb": (dinh - nen) / 2**20}))


def gio_45mp() -> None:
    print("45 MP (5464×8192) — mỗi ca một tiến trình con, một lần đo; RSS đỉnh (ru_maxrss)")
    for ten in ("guided color=60", "wavelet color=60", "impulse=50", "wavelet + impulse"):
        r = subprocess.run([sys.executable, "-u", str(HERE), "--con", ten],
                           capture_output=True, text=True, check=True)
        d = json.loads(r.stdout.strip().splitlines()[-1])
        print(f"  {ten:22s} {d['ms']:8.0f} ms   RSS đỉnh {d['rss_mb']:6.0f} MB (bước này +{d['them_mb']:.0f} MB)")


def main(argv: list[str]) -> None:
    print(f"máy: load {os.getloadavg()[0]:.1f} · {os.cpu_count()} nhân")
    if argv[:1] == ["--con"]:
        _con_45mp(argv[1])
        return
    if argv[:1] == ["--45mp"]:
        gio_45mp()
        return
    if argv[:1] == ["--xung"]:
        xung()
        return
    if argv[:1] == ["--gio"]:
        gio_1600()
        return
    bo = _bo_anh()
    if argv[:1] == ["--quet"]:
        quet(bo)
        return
    chat_luong(bo)
    xung()
    gio_1600()


if __name__ == "__main__":
    main(sys.argv[1:])
