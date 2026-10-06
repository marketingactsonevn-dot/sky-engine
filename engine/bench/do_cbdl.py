#!/usr/bin/env python3
"""
BÀN ĐO «MỊN DA ĐA TẦNG» (HM-RT-21, 24/09) — so tháp à trous (`retouch/cbdl.py`) với tách tần số
(`retouch/freqsep.py`) trên ảnh chân dung thật, CÙNG mức làm mịn tần trung.

THƯỚC ĐO ĐỘC LẬP VỚI CẢ HAI THUẬT TOÁN. Không đo bằng tháp à trous (đo cbdl bằng chính tháp của nó là tự chấm
bài mình) và không bằng `freqsep.split`. Dải đo là hiệu hai Gaussian (DoG) với σ theo IPD:

    mịn   src − G(0,007 IPD)                  lỗ chân lông / vân da — PHẢI CÒN
    trung G(0,014) − G(0,056)                 đốm, thâm, loang nhỏ — thứ muốn giảm
    thô   G(0,056) − G(0,22)                  loang lớn
    khối  G(0,22)                             hình khối mặt — không được đổi

Mỗi dải: tỉ lệ RMS (sau/trước) trên lõi da (mask da × bảo vệ > 0,9). Thêm `freqsep.high_energy` — thước nghiệm
thu của chính module tách tần số (> 95 % ở preset mặc định).

KHỚP MỨC: với mỗi ảnh, dò (chia đôi) cường độ `freq_sep` của cbdl sao cho «đốm» (trung vị |dải trung| — bền với
cạnh khối mặt, RMS thì không) bằng đúng của tách tần số ở `--fs` (mặc định 45 = preset nữ), rồi so dải MỊN. Thắng =
giữ nhiều vân hơn ở cùng độ mịn. Dòng cuối in thêm đa tầng ở CÙNG số trên thanh — thứ người dùng thấy khi đổi cách.

QUẦNG BIÊN: |Δ| trung bình trên vành biên da (0,05 < mask < 0,5) — lọc chuẩn hoá theo mask phải giữ vành này
không bị kéo màu tóc/phông vào.

Chạy:  cd engine && .venv/bin/python -u bench/do_cbdl.py [--n 12] [--canh 1600]
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from retouch import cbdl, core, freqsep, landmarks, masks, tuning  # noqa: E402
from retouch.params import SkinParams  # noqa: E402

FS_MUC = 45.0
KHO = ROOT / "bench" / "corpus" / "images" / "real"


def _g(x: np.ndarray, sigma: float) -> np.ndarray:
    return cv2.GaussianBlur(x, (0, 0), max(0.5, sigma), borderType=cv2.BORDER_REFLECT)


def _dai(y: np.ndarray, ipd: float) -> dict[str, np.ndarray]:
    g1, g2, g3, g4 = (_g(y, ipd * s) for s in (0.007, 0.014, 0.056, 0.22))
    return {"min": y - g1, "trung": g2 - g3, "tho": g3 - g4, "khoi": g4}


def _rms(x: np.ndarray, w: np.ndarray) -> float:
    return float(np.sqrt((x * x * w).sum() / max(1.0, w.sum())))


def _mad(x: np.ndarray, w: np.ndarray) -> float:
    """Trung vị |x| trên lõi da — thước «đốm» BỀN: cạnh khối mặt thưa nên không kéo trung vị (RMS thì bị kéo)."""
    return float(np.median(np.abs(x[w > 0])))


def _y(bgr: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(np.clip(bgr, 0, 1).astype(np.float32), cv2.COLOR_BGR2GRAY)


def do_anh(duong: Path, canh: int):
    src = core.imread(str(duong))
    h, w = src.shape[:2]
    s = min(1.0, canh / max(h, w))
    bgr = core.to_float(cv2.resize(src, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA))
    t = tuning.EngineTuning()
    faces = landmarks.detect(bgr, oval_points=t.oval_points)
    if not faces:
        return None
    face = faces[0]
    mc = masks.MaskCache(bgr, face, t)
    m = freqsep._face_mask(mc)
    loi = (m > 0.9).astype(np.float32)
    vanh = ((m > 0.05) & (m < 0.5)).astype(np.float32)
    if loi.sum() < 2000:
        return None
    ipd = float(face.ipd)
    y0 = _y(bgr)
    d0 = _dai(y0, ipd)

    def ti_le(out):
        d1 = _dai(_y(out), ipd)
        r = {k: _rms(d1[k], loi) / max(1e-9, _rms(d0[k], loi)) for k in ("min", "trung", "tho")}
        r["dom"] = _mad(d1["trung"], loi) / max(1e-9, _mad(d0["trung"], loi))
        r["dom_tho"] = _mad(d1["tho"], loi) / max(1e-9, _mad(d0["tho"], loi))
        r["khoi"] = float(np.abs(d1["khoi"] - d0["khoi"])[loi > 0].mean()) * 255.0
        r["vanh"] = float((np.abs(out - bgr).mean(axis=2) * vanh).sum() / max(1.0, vanh.sum())) * 255.0
        r["hf"] = (freqsep.high_energy(out, ipd, t, loi) / max(1e-12, freqsep.high_energy(bgr, ipd, t, loi)))
        return r

    p_fs = SkinParams(freq_sep=FS_MUC)
    t0 = time.perf_counter()
    out_fs = freqsep.smooth_skin(bgr, face, p_fs, t, mc)
    ms_fs = (time.perf_counter() - t0) * 1000
    r_fs = ti_le(out_fs)

    def chay(a: float):
        p = SkinParams(freq_sep=a, smooth_method="cbdl")
        t0 = time.perf_counter()
        o = cbdl.smooth(bgr, face, p, t, mc)
        return o, (time.perf_counter() - t0) * 1000

    # Chia đôi cường độ cbdl cho «đốm» (trung vị |dải trung|) bằng đúng của tách tần số (đơn điệu theo cường độ).
    lo, hi = 0.0, 100.0
    muc = r_fs["dom"]
    o_max, _ = chay(100.0)
    if ti_le(o_max)["dom"] > muc:          # cbdl 100 vẫn chưa mịn bằng — ghi ở mức trần
        a = 100.0
    else:
        for _ in range(12):
            mid = 0.5 * (lo + hi)
            o, _ = chay(mid)
            if ti_le(o)["dom"] > muc:
                lo = mid
            else:
                hi = mid
        a = hi
    out_cb, ms_cb = chay(a)
    r_cb = ti_le(out_cb)
    out_cung, _ = chay(FS_MUC)                    # CÙNG số trên thanh — thứ người dùng thấy khi đổi phương pháp
    r_cung = ti_le(out_cung)
    return {"anh": duong.name, "ipd": ipd, "kho": bgr.shape[:2], "a_cbdl": a,
            "fs": r_fs, "cb": r_cb, "cung": r_cung, "ms_fs": ms_fs, "ms_cb": ms_cb}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=12)
    ap.add_argument("--canh", type=int, default=1600)
    ap.add_argument("--fs", type=float, default=45.0, help="mức tách tần số làm mốc (preset nữ = 45)")
    a = ap.parse_args()
    global FS_MUC
    FS_MUC = a.fs
    anh = sorted(p for p in KHO.iterdir() if p.suffix.lower() in (".jpg", ".jpeg", ".png"))[: a.n]
    kq = []
    for p in anh:
        r = do_anh(p, a.canh)
        if r is None:
            print(f"  bỏ {p.name}: không dò được mặt / lõi da quá nhỏ")
            continue
        kq.append(r)
        fs, cb = r["fs"], r["cb"]
        print(f"  {r['anh'][:28]:28s} ipd {r['ipd']:5.0f} | đốm fs {fs['dom']:.3f} cb {cb['dom']:.3f} | thô(trung vị) fs {fs['dom_tho']:.3f} cb {cb['dom_tho']:.3f} | trung(RMS) fs {fs['trung']:.3f} cb {cb['trung']:.3f} "
              f"(cbdl {r['a_cbdl']:5.1f}) | MỊN fs {fs['min']:.3f} cb {cb['min']:.3f} | thô fs {fs['tho']:.3f} "
              f"cb {cb['tho']:.3f} | khối Δ fs {fs['khoi']:.2f} cb {cb['khoi']:.2f}/255 | vành fs {fs['vanh']:.2f} "
              f"cb {cb['vanh']:.2f}/255 | hf fs {fs['hf']:.3f} cb {cb['hf']:.3f} | ms fs {r['ms_fs']:.0f} "
              f"cb {r['ms_cb']:.0f}")
    if not kq:
        return 1
    tb = lambda k, f: float(np.mean([r[k][f] for r in kq]))  # noqa: E731
    thang = sum(r["cb"]["min"] > r["fs"]["min"] for r in kq)
    print(f"\nTRUNG BÌNH {len(kq)} ảnh (cạnh {a.canh}, tách tần số {FS_MUC:g}): đốm fs {tb('fs', 'dom'):.3f} / cb {tb('cb', 'dom'):.3f}"
          f" · thô (trung vị) fs {tb('fs', 'dom_tho'):.3f} / cb {tb('cb', 'dom_tho'):.3f}"
          f" · dải trung (RMS) fs {tb('fs', 'trung'):.3f} / cb {tb('cb', 'trung'):.3f}"
          f" · dải MỊN còn fs {tb('fs', 'min'):.3f} / cb {tb('cb', 'min'):.3f} (cbdl giữ vân hơn ở {thang}/{len(kq)} ảnh)"
          f" · dải thô fs {tb('fs', 'tho'):.3f} / cb {tb('cb', 'tho'):.3f}"
          f" · khối Δ fs {tb('fs', 'khoi'):.2f} / cb {tb('cb', 'khoi'):.2f} /255"
          f" · vành biên Δ fs {tb('fs', 'vanh'):.2f} / cb {tb('cb', 'vanh'):.2f} /255"
          f" · hf fs {tb('fs', 'hf'):.3f} / cb {tb('cb', 'hf'):.3f}"
          f" · ms fs {np.median([r['ms_fs'] for r in kq]):.0f} / cb {np.median([r['ms_cb'] for r in kq]):.0f} (trung vị)")
    print(f"CÙNG SỐ {FS_MUC:g} TRÊN THANH (đa tầng mặc định 0/70/30): đốm cb {tb('cung', 'dom'):.3f} vs fs {tb('fs', 'dom'):.3f}"
          f" · thô (trung vị) cb {tb('cung', 'dom_tho'):.3f} vs fs {tb('fs', 'dom_tho'):.3f}"
          f" · dải MỊN còn cb {tb('cung', 'min'):.3f} vs fs {tb('fs', 'min'):.3f}"
          f" · khối Δ cb {tb('cung', 'khoi'):.2f} /255 · vành biên Δ cb {tb('cung', 'vanh'):.2f} vs fs {tb('fs', 'vanh'):.2f} /255"
          f" · cường độ đa tầng khớp đốm của tách tần số: trung vị {np.median([r['a_cbdl'] for r in kq]):.1f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
