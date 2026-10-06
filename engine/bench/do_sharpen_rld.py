#!/usr/bin/env python3
"""
BÀN ĐO «LÀM NÉT RL + NGƯỠNG + KHỐNG CHẾ QUẦNG» (HM-RT-20, 24/09).

    engine/.venv/bin/python engine/bench/do_sharpen_rld.py               # đối chứng dương + 6 ảnh 45 MP
    engine/.venv/bin/python engine/bench/do_sharpen_rld.py --quet        # quét số vòng / ngưỡng / cửa sổ quầng
    engine/.venv/bin/python engine/bench/do_sharpen_rld.py --gio         # thời gian 1600 px + 45 MP
    engine/.venv/bin/python engine/bench/do_sharpen_rld.py --xem-xuat    # khung xem ↔ bản xuất thu về khổ xem

═══════════════════════════════════════════════════════════════════════════════════════════════
BA CÂU HỎI ĐẶC TẢ ĐÒI
═══════════════════════════════════════════════════════════════════════════════════════════════
1. ĐỐI CHỨNG DƯƠNG — nhoè Gauss σ BIẾT TRƯỚC ⇒ RL với cùng σ phải KÉO MTF50 về gần bản gốc chưa nhoè.
   Sao Siemens hình sin 2048² (biên độ 0,35 quanh 0,5 — dưới trần kẹp mềm để đo giải chập, không đo
   kẹp), làm nhoè σ 1 px. Kèm cạnh bậc 0,2→0,8 nhoè σ 1: vọt đỉnh / hụt đáy %.
2. CÙNG ĐỘ NÉT CẢM NHẬN, ÍT QUẦNG HƠN? — 6 ảnh 45 MP thật (khác nhau, không trùng md5), ở KHỔ GỐC:
   hộp mắt (mống ± 0,45 IPD ngang, ± 0,30 IPD dọc — mi, nếp mí). Với mỗi ảnh: RL ở một thiết lập cho
   «G mắt» (năng lượng gradient Sobel trên L, tỉ số so với ảnh vào); tìm amount USM (radius 0,5 — nhỏ
   nhất thanh cho phép, σ 2,56 px ở 8192) cho CÙNG G mắt bằng chia đôi; so QUẦNG = phần vượt khoảng
   [min, max] 5×5 và 11×11 của ảnh vào (/255, trung bình + p99,9 trong hộp mắt) và NHIỄU DA (độ lệch
   chuẩn thông cao L − blur σ2 ở hai ô má, tỉ số).
3. ĐƯỜNG MẶC ĐỊNH KHÔNG ĐỔI — gate lo (trùng bit bản `sharpen.py` cũ). Ở đây chỉ đo GIÁ khi bật.

ĐIỀU KIỆN ĐO in cùng số: máy đang tải thì cột thời gian chỉ để tham khảo (luật D.12).
"""
from __future__ import annotations

import argparse
import dataclasses
import json
import os
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "tests"))

from retouch import core, landmarks, pipeline, sharpen     # noqa: E402
from retouch.params import SharpenParams                     # noqa: E402

KHO = ENGINE / "bench" / "corpus" / "images" / "real"
#: 6 ảnh 45 MP KHÁC NHAU (bộ 12 của `do_net_xuat.py` có một cặp trùng md5) — ngang lẫn dọc.
ANH = [
    "BCPP_03062026_L3_8.JPG", "BCPP_16062026_L1_11.JPG", "BCPP_24062026_L1 - 22.JPG",
    "demo_train_1.JPG", "demo_train_20.JPG", "demo_train_30.JPG",
]


def _L(bgr: np.ndarray) -> np.ndarray:
    return core.to_lab(np.clip(bgr, 0.0, 1.0))[..., 0]


def nang_luong_grad(L: np.ndarray, hop) -> float:
    x0, y0, x1, y1 = hop
    p = L[y0:y1, x0:x1]
    gx = cv2.Sobel(p, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(p, cv2.CV_32F, 0, 1, ksize=3)
    return float(np.mean(gx * gx + gy * gy))


def quang(ra: np.ndarray, moc: np.ndarray, hops, k: int) -> tuple[float, float]:
    """(mean, p99,9) phần vượt [min, max] k×k của `moc` trong các hộp, /255 (kênh lớn nhất)."""
    nhan = np.ones((k, k), np.uint8)
    hi = cv2.dilate(moc, nhan)
    lo = cv2.erode(moc, nhan)
    v = (np.maximum(ra - hi, 0.0) + np.maximum(lo - ra, 0.0)).max(axis=2) * 255.0
    vals = np.concatenate([v[y0:y1, x0:x1].ravel() for x0, y0, x1, y1 in hops])
    return float(vals.mean()), float(np.percentile(vals, 99.9))


def nhieu_da(L: np.ndarray, hops) -> float:
    s = []
    for x0, y0, x1, y1 in hops:
        p = L[y0:y1, x0:x1]
        if p.size >= 64:
            s.append(float(np.std(p - cv2.GaussianBlur(p, (0, 0), 2.0))))
    return float(np.mean(s)) if s else float("nan")


def _hop(cx, cy, rx, ry, w, h):
    return (max(0, int(cx - rx)), max(0, int(cy - ry)), min(w, int(cx + rx)), min(h, int(cy + ry)))


# ── 1. đối chứng dương ─────────────────────────────────────────────────────────────────────────────


def _sao(kho: int, n: int) -> np.ndarray:
    c = (kho - 1) / 2.0
    y, x = np.mgrid[0:kho, 0:kho].astype(np.float32)
    v = (0.5 + 0.35 * np.cos(n * np.arctan2(y - c, x - c))).astype(np.float32)
    return np.repeat(v[..., None], 3, axis=2)


def _canh(kho: int) -> np.ndarray:
    y, x = np.mgrid[0:kho, 0:kho].astype(np.float32)
    d = (x - kho / 2) * np.cos(np.radians(5)) + (y - kho / 2) * np.sin(np.radians(5))
    v = np.where(d > 0, 0.8, 0.2).astype(np.float32)
    return np.repeat(v[..., None], 3, axis=2)


def _nhoe(img: np.ndarray, s: float) -> np.ndarray:
    return cv2.GaussianBlur(img, (0, 0), s, borderType=cv2.BORDER_REPLICATE)


def _vot(c: np.ndarray) -> tuple[float, float]:
    lo = c[64:-64, 64:-64, 1]
    return (float(lo.max()) - 0.8) / 0.6 * 100.0, (0.2 - float(lo.min())) / 0.6 * 100.0


def doi_chung(sigma_nhoe: float = 1.0) -> dict:
    from test_net_xuat import mtf50_sao        # một phép đo, nhiều người dùng — không chép
    n = 96
    sao, canh = _sao(2048, n), _canh(1024)
    sao_n, canh_n = _nhoe(sao, sigma_nhoe), _nhoe(canh, sigma_nhoe)
    # USM cùng σ PSF (radius quy về σ 1 px ở khổ 2048: 1600/2048) — đối chiếu, không phải đối thủ.
    r_usm = sigma_nhoe * sharpen.REF_LONG_EDGE / 2048.0
    bien_the = {
        "goc (chua nhoe)": {},
        f"nhoe σ{sigma_nhoe}": None,
        "usm a100 d100 (σ1)": dict(amount=100, radius=r_usm, detail=100),
        "usm a150 d100 (σ1)": dict(amount=150, radius=r_usm, detail=100),
        "usm a150 d100 + quang85": dict(amount=150, radius=r_usm, detail=100, halo=85),
        "rld a100 d0 (10 vong)": dict(method="rld", amount=100, radius=sigma_nhoe, detail=0),
        "rld a100 d25 (20 vong)": dict(method="rld", amount=100, radius=sigma_nhoe, detail=25),
        "rld a100 d50 (30 vong)": dict(method="rld", amount=100, radius=sigma_nhoe, detail=50),
        "rld a100 d100 (50 vong)": dict(method="rld", amount=100, radius=sigma_nhoe, detail=100),
    }
    ra = {}
    for ten, kw in bien_the.items():
        if kw == {}:
            s, c = sao, _canh(1024)
        elif kw is None:
            s, c = sao_n, canh_n
        else:
            # `radius` USM < 0,5 bị kẹp ⇒ quy thẳng σ qua lõi (cùng lõi `_net_tren_L`).
            p = SharpenParams(**{k: v for k, v in kw.items() if k != "radius"},
                              radius=max(0.5, kw["radius"]))
            if p.method == "usm":
                s = sharpen._net_tren_L(sao_n, sigma_nhoe, p.amount, p.detail, 0.0,
                                        quang=sharpen._quang_of(p))
                c = sharpen._net_tren_L(canh_n, sigma_nhoe, p.amount, p.detail, 0.0,
                                        quang=sharpen._quang_of(p))
            else:
                s = sharpen.apply(sao_n, p)
                c = sharpen.apply(canh_n, p)
        v, h = _vot(c)
        ra[ten] = {"mtf50": round(mtf50_sao(s, n), 4), "vot%": round(v, 2), "hut%": round(h, 2)}
    return ra


# ── 2. ảnh thật ─────────────────────────────────────────────────────────────────────────────────


def _hop_mat_ma(goc: np.ndarray) -> "tuple[list, list] | None":
    h, w = goc.shape[:2]
    k = 2048.0 / max(h, w)
    nho = cv2.resize(goc, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    faces = landmarks.detect(nho)
    if not faces:
        return None
    mat, ma = [], []
    for f in faces[:2]:
        ipd = float(f.ipd) / k
        for e in (f.eye_l, f.eye_r):
            ex, ey = e[0] / k, e[1] / k
            mat.append(_hop(ex, ey, 0.45 * ipd, 0.30 * ipd, w, h))
            ma.append(_hop(ex, ey + 0.85 * ipd, 0.18 * ipd, 0.18 * ipd, w, h))
    return mat, ma


def _cat(goc: np.ndarray, hops: list, le: int = 96):
    x0 = max(0, min(b[0] for b in hops) - le)
    y0 = max(0, min(b[1] for b in hops) - le)
    x1 = min(goc.shape[1], max(b[2] for b in hops) + le)
    y1 = min(goc.shape[0], max(b[3] for b in hops) + le)
    doi = [(a - x0, b - y0, c - x0, d - y0) for a, b, c, d in hops]
    return np.ascontiguousarray(goc[y0:y1, x0:x1]), doi


def _do(ra: np.ndarray, vao: np.ndarray, Lvao, mat, ma, g0, n0) -> dict:
    L = _L(ra)
    q5 = quang(ra, vao, mat, 5)
    q11 = quang(ra, vao, mat, 11)
    return {"G": round(float(np.mean([nang_luong_grad(L, b) for b in mat]) / g0), 3),
            "q5": round(q5[0], 3), "q5_p999": round(q5[1], 2),
            "q11": round(q11[0], 3), "q11_p999": round(q11[1], 2),
            "nhieu_da": round(nhieu_da(L, ma) / n0, 3)}


def mot_anh(p: Path, masking: float = 0.0) -> dict | None:
    goc, meta = pipeline._load(p)
    hh = _hop_mat_ma(goc)
    if hh is None:
        return None
    mat, ma = hh
    kich = goc.shape[:2]
    vao, doi = _cat(goc, mat + ma)
    del goc
    mat, ma = doi[:len(mat)], doi[len(mat):]
    Lvao = _L(vao)
    g0 = float(np.mean([nang_luong_grad(Lvao, b) for b in mat]))
    n0 = nhieu_da(Lvao, ma)

    def usm(amount, halo=0.0, threshold=0.0):
        return sharpen.apply(vao, SharpenParams(amount=amount, radius=0.5, detail=25,
                                                masking=masking, halo=halo, threshold=threshold),
                             kich_khung=kich)

    ra: dict = {"anh": p.name, "kho": f"{meta['width']}×{meta['height']}", "mat": len(mat) // 2}
    for r_rl in (0.75, 1.0):
        prl = SharpenParams(method="rld", amount=100, radius=r_rl, detail=25, masking=masking)
        t0 = time.perf_counter()
        o_rl = sharpen.apply(vao, prl, kich_khung=kich)
        t_rl = time.perf_counter() - t0
        d_rl = _do(o_rl, vao, Lvao, mat, ma, g0, n0)
        # Chia đôi amount USM cho cùng G mắt.
        lo_a, hi_a = 0.0, 150.0
        d_hi = _do(usm(hi_a), vao, Lvao, mat, ma, g0, n0)
        if d_hi["G"] < d_rl["G"]:
            a_khop, d_u = hi_a, d_hi
        else:
            for _ in range(14):
                mid = 0.5 * (lo_a + hi_a)
                if _do(usm(mid), vao, Lvao, mat, ma, g0, n0)["G"] < d_rl["G"]:
                    lo_a = mid
                else:
                    hi_a = mid
            a_khop = hi_a
            d_u = _do(usm(a_khop), vao, Lvao, mat, ma, g0, n0)
        d_uq = _do(usm(a_khop, halo=85), vao, Lvao, mat, ma, g0, n0)
        d_rn = _do(sharpen.apply(vao, dataclasses.replace(prl, threshold=25), kich_khung=kich),
                   vao, Lvao, mat, ma, g0, n0)
        ra[f"rl{r_rl}"] = {"rld": d_rl, "usm_khop": {"amount": round(a_khop, 1), **d_u},
                           "usm_khop+quang85": d_uq, "rld+nguong25": d_rn,
                           "t_rl_ms_manh": round(t_rl * 1000, 1), "manh": f"{vao.shape[1]}×{vao.shape[0]}"}
    return ra


# ── quét hằng ─────────────────────────────────────────────────────────────────────────────────


def quet() -> dict:
    """(a) số vòng RL ⇒ MTF50 + vọt đỉnh; (b) NGUONG_MAX ⇒ phần nét giữ ở da vs ở mi; (c) QUANG_R."""
    from test_net_xuat import mtf50_sao
    ra: dict = {}
    n = 96
    sao_n, canh_n = _nhoe(_sao(2048, n), 1.0), _nhoe(_canh(1024), 1.0)
    ra["mtf50_goc"] = round(mtf50_sao(_sao(2048, n), n), 4)
    ra["mtf50_nhoe"] = round(mtf50_sao(sao_n, n), 4)
    vong = {}
    for v in (5, 10, 20, 30, 50, 80):
        s = sharpen._net_tren_L(sao_n, 1.0, 100, 0, 0, rl_vong=v)
        c = sharpen._net_tren_L(canh_n, 1.0, 100, 0, 0, rl_vong=v)
        vo, hu = _vot(c)
        vong[v] = {"mtf50": round(mtf50_sao(s, n), 4), "vot%": round(vo, 2), "hut%": round(hu, 2)}
    ra["vong"] = vong

    # (c) khống chế quầng: cửa sổ QUANG_R × σ — vọt đỉnh cạnh + MTF50 sao (USM a150 σ1, RL 50 vòng)
    cua_so = {}
    goc_r = sharpen.QUANG_R
    try:
        for qr in (0.5, 1.0, 2.0, 3.0):
            sharpen.QUANG_R = qr
            for ten, kw in (("usm", {}), ("rld", {"rl_vong": 50})):
                amt = 150 if ten == "usm" else 100
                s = sharpen._net_tren_L(sao_n, 1.0, amt, 100, 0, quang=100, **kw)
                c = sharpen._net_tren_L(canh_n, 1.0, amt, 100, 0, quang=100, **kw)
                vo, hu = _vot(c)
                cua_so[f"{ten} R{qr}"] = {"mtf50": round(mtf50_sao(s, n), 4), "vot%": round(vo, 2),
                                         "hut%": round(hu, 2)}
    finally:
        sharpen.QUANG_R = goc_r
    for ten, kw in (("usm", {}), ("rld", {"rl_vong": 50})):
        amt = 150 if ten == "usm" else 100
        s = sharpen._net_tren_L(sao_n, 1.0, amt, 100, 0, **kw)
        c = sharpen._net_tren_L(canh_n, 1.0, amt, 100, 0, **kw)
        vo, hu = _vot(c)
        cua_so[f"{ten} khong"] = {"mtf50": round(mtf50_sao(s, n), 4), "vot%": round(vo, 2),
                                 "hut%": round(hu, 2)}
    ra["quang_cua_so"] = cua_so

    # (b) ngưỡng: 3 ảnh thật, khổ gốc — tỉ lệ |Δ| còn lại (so ngưỡng 0) ở ô má vs hộp mắt.
    ng = {}
    for ten in ANH[:3]:
        goc, _ = pipeline._load(KHO / ten)
        hh = _hop_mat_ma(goc)
        if hh is None:
            continue
        mat, ma = hh
        kich = goc.shape[:2]
        vao, doi = _cat(goc, mat + ma)
        del goc
        mat, ma = doi[:len(mat)], doi[len(mat):]

        def d_tb(o, hops):
            dd = np.abs(o - vao).max(axis=2)
            return float(np.mean(np.concatenate([dd[y0:y1, x0:x1].ravel() for x0, y0, x1, y1 in hops])))

        for phuong in ("usm", "rld"):
            base = dict(method=phuong, amount=100, radius=0.5 if phuong == "usm" else 1.0, detail=25)
            o0 = sharpen.apply(vao, SharpenParams(**base), kich_khung=kich)
            m0, e0 = d_tb(o0, ma), d_tb(o0, mat)
            for t in (10, 25, 50, 100):
                o = sharpen.apply(vao, SharpenParams(**base, threshold=t), kich_khung=kich)
                ng.setdefault(f"{phuong} nguong{t}", []).append(
                    (round(d_tb(o, ma) / m0, 3), round(d_tb(o, mat) / e0, 3)))
    ra["nguong (ma, mat) giu lai"] = ng
    return ra


# ── thời gian ────────────────────────────────────────────────────────────────────────────────


def gio() -> dict:
    ra = {}
    goc, meta = pipeline._load(KHO / ANH[0])
    xem, _ = pipeline._load(KHO / ANH[0], 1600, true_aspect=True)
    canh_goc = max(meta["width"], meta["height"])

    def do(img, p, lan=3, **kw):
        sharpen.apply(img[:256, :256], p, **kw)
        ts = []
        for _ in range(lan):
            t0 = time.perf_counter()
            sharpen.apply(img, p, **kw)
            ts.append(time.perf_counter() - t0)
        return round(float(np.median(ts)) * 1000, 1)

    usm = SharpenParams(amount=60, radius=1.0, detail=25, masking=30)
    ra["1600 usm cu"] = do(xem, usm, lan=7)
    ra["1600 usm +nguong50"] = do(xem, dataclasses.replace(usm, threshold=50), lan=7)
    ra["1600 usm +quang85"] = do(xem, dataclasses.replace(usm, halo=85), lan=7)
    ra["1600 rld (khung xem 45MP ⇒ bỏ)"] = do(xem, dataclasses.replace(usm, method="rld"), lan=7,
                                            canh_goc=canh_goc)
    ra["45MP usm cu"] = do(goc, usm)
    ra["45MP usm +nguong50+quang85"] = do(goc, dataclasses.replace(usm, threshold=50, halo=85))
    for det in (0, 25, 100):
        for msk in (0, 30, 60):
            p = SharpenParams(method="rld", amount=100, radius=1.0, detail=det, masking=msk)
            ra[f"45MP rld d{det} ({sharpen.rl_iterations(det)} vong) masking{msk}"] = do(goc, p, lan=2)
    return ra


# ── xem ↔ xuất ────────────────────────────────────────────────────────────────────────────────


def xem_xuat() -> dict:
    """
    Khung xem 1600 (đường Session: `canh_goc` = cạnh gốc) vs bản xuất 45 MP THU về đúng khổ xem
    (INTER_AREA — phép thu của `_load`). Lệch TB /255 ĐẶT CẠNH độ lớn tác dụng ở khổ gốc.
    """
    ra = {}
    for ten in ANH[:3]:
        goc, meta = pipeline._load(KHO / ten)
        xem, _ = pipeline._load(KHO / ten, 1600, true_aspect=True)
        h, w = xem.shape[:2]
        canh_goc = max(meta["width"], meta["height"])
        # NỀN: không làm nét gì — lệch của chính hai đường thu (u8 lúc nạp vs float sau xử lý).
        nen = float(np.mean(np.abs(cv2.resize(goc, (w, h), interpolation=cv2.INTER_AREA) - xem))) * 255
        ra.setdefault("nen (khong lam net)", []).append({"anh": ten, "lech_xem_xuat": round(nen, 3)})
        cases = {
            "rld a100 r1 d25": SharpenParams(method="rld", amount=100, radius=1.0, detail=25),
            "rld a150 r1.5 d100": SharpenParams(method="rld", amount=150, radius=1.5, detail=100),
            "usm a80 r1 +nguong50+quang85": SharpenParams(amount=80, radius=1.0, detail=25,
                                                          threshold=50, halo=85),
            "usm a80 r1 (cu, doi chieu)": SharpenParams(amount=80, radius=1.0, detail=25),
        }
        for k, p in cases.items():
            o_x = sharpen.apply(goc, p)
            thu = cv2.resize(o_x, (w, h), interpolation=cv2.INTER_AREA)
            o_v = sharpen.apply(xem, p, canh_goc=canh_goc)
            lech = float(np.mean(np.abs(thu - o_v))) * 255
            tac_dung_goc = float(np.mean(np.abs(o_x - goc))) * 255
            tac_dung_xem = float(np.mean(np.abs(o_v - xem))) * 255
            ra.setdefault(k, []).append({"anh": ten, "lech_xem_xuat": round(lech, 3),
                                         "tac_dung_goc": round(tac_dung_goc, 3),
                                         "tac_dung_xem": round(tac_dung_xem, 3)})
            del o_x, thu
        del goc
    return ra


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--anh", type=int, default=len(ANH))
    ap.add_argument("--masking", type=float, default=0.0)
    ap.add_argument("--quet", action="store_true")
    ap.add_argument("--gio", action="store_true")
    ap.add_argument("--xem-xuat", action="store_true")
    ap.add_argument("--json", type=Path, default=None)
    a = ap.parse_args()
    dk = {"may": f"load {os.getloadavg()[0]:.1f} / {os.cpu_count()} nhân",
          "luong_POOL": core.POOL._max_workers, "cv2_threads": cv2.getNumThreads()}
    print(json.dumps(dk, ensure_ascii=False))
    ra: dict = {"dieu_kien": dk}
    if a.quet:
        ra["quet"] = quet()
    elif a.gio:
        ra["gio"] = gio()
    elif a.xem_xuat:
        ra["xem_xuat"] = xem_xuat()
    else:
        ra["doi_chung"] = doi_chung()
        print(json.dumps(ra["doi_chung"], ensure_ascii=False, indent=1))
        ra["anh"] = []
        for ten in ANH[:a.anh]:
            r = mot_anh(KHO / ten, a.masking)
            if r is not None:
                ra["anh"].append(r)
                print(json.dumps(r, ensure_ascii=False))
    print(json.dumps({k: v for k, v in ra.items() if k not in ("anh", "doi_chung")},
                     ensure_ascii=False, indent=1))
    if a.json:
        a.json.write_text(json.dumps(ra, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
