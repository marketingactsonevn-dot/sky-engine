#!/usr/bin/env python3
"""
BÀN ĐO «LÀM NÉT ĐẦU RA» (HM-RT-03, 24/09) — bước 0 (phép THU) + chốt mức Web/In.

    engine/.venv/bin/python engine/bench/do_net_xuat.py              # 12 ảnh 45 MP + sao Siemens
    engine/.venv/bin/python engine/bench/do_net_xuat.py --anh 3      # chạy khô, 3 ảnh
    engine/.venv/bin/python engine/bench/do_net_xuat.py --quet       # quét amount để chốt số

═══════════════════════════════════════════════════════════════════════════════════════════════
HAI CÂU HỎI, THEO ĐÚNG THỨ TỰ ĐẶC TẢ ĐÒI
═══════════════════════════════════════════════════════════════════════════════════════════════
BƯỚC 0 — PHÉP THU. `_fit_export` thu bằng `INTER_AREA` (trung bình hộp). Lanczos3 NỚI SUPPORT
theo tỉ lệ thu (RawTherapee `rtengine/ipresize.cc:706-712`, GPL-3 — chỉ học ý; ở đây đo bằng
Pillow `Image.LANCZOS`, cũng a = 3 và cũng nới support = 3/scale) giữ tần cao hơn hộp nhưng có
thuỳ ÂM, tức tự sinh quầng. Chính phép thu quyết một phần độ mềm, nên phải đo nó TRƯỚC khi chốt
mức làm nét — nếu Lanczos3 đã đủ nét thì làm nét sau AREA là đi đường vòng.

BƯỚC 1 — MỨC LÀM NÉT. Cùng 12 ảnh: AREA + Web / AREA + In so với AREA trần và với Lanczos3.

═══════════════════════════════════════════════════════════════════════════════════════════════
BỐN THƯỚC, VÀ VÌ SAO LÀ BỐN THƯỚC NÀY
═══════════════════════════════════════════════════════════════════════════════════════════════
  G mắt     năng lượng gradient (trung bình |∇L|², L của Lab 0..100) trong hộp quanh HAI MẮT
            (mống ± 0,45 IPD ngang, ± 0,30 IPD dọc — mi trên, mi dưới, nếp mí). Tỉ số so với
            AREA: > 1 là nét hơn. Đây là chỗ khách soi đầu tiên trên ảnh cưới.
  Quầng     phần VƯỢT RA NGOÀI khoảng [min, max] 5×5 của bản AREA (bản AREA là trung bình hộp
            trọng số dương ⇒ không bao giờ tự vượt khoảng lân cận của nguồn, nên nó là mốc «không
            quầng»). Trung bình và p99,9 theo /255 trên toàn ảnh. Làm nét nào cũng sinh một ít;
            con số để SO giữa các lựa chọn, không phải để đạt 0.
  Nhiễu da  độ lệch chuẩn thông cao (L − blur σ=2) trên hai ô má (dưới mắt 0,85 IPD, ± 0,18 IPD),
            tỉ số so với AREA. Mặt nạ cạnh phải giữ con số này sát 1 — da vừa làm mịn mà lộ hạt
            là rủi ro số một đặc tả đã ghi.
  JPEG      cỡ file JPEG q92 4:4:4 (đúng kênh Web 2048 dựng sẵn), tỉ số so với AREA.

ĐỐI CHỨNG DƯƠNG (sao Siemens hình sin 96 chu kỳ, 4096² làm mềm σ 1,2 px rồi thu 1/4 = 1024²):
MTF50 phải TĂNG từ AREA lên AREA + Web lên AREA + In. Bàn đo nào không thấy MTF50 đổi là bàn đo
mù chứ không phải làm nét vô tác dụng. Kèm cạnh bậc 0,2→0,8 để đo ĐỈNH VỌT (overshoot %).

ĐIỀU KIỆN ĐO phải in ra cùng số: máy đang tải thì cột thời gian chỉ để tham khảo (luật D.12).
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))

from retouch import core, landmarks, pipeline, sharpen     # noqa: E402

KHO = ENGINE / "bench" / "corpus" / "images" / "real"
#: 12 ảnh 45 MP thật của studio (8192×5464), đủ cả ngang lẫn dọc (có cờ EXIF) — cùng kho
#: `bench/corpus` mà các bàn đo khác đọc.
ANH = [
    "BCPP_03062026_L3_8.JPG", "BCPP_09072026_L1_12.JPG", "BCPP_16062026_L1_11.JPG",
    "BCPP_24062026_L1 - 22.JPG", "demo_train_1.JPG", "demo_train_12.JPG",
    "demo_train_20.JPG", "demo_train_3.jpg.jpg", "demo_train_8.jpg.jpg",
    "demo_train_30.JPG", "demo_train_42.jpg.jpg", "demo_train_45.JPG",
]
CANH_WEB = 2048


def thu_lanczos3(img: np.ndarray, nw: int, nh: int) -> np.ndarray:
    """Lanczos3 NỚI SUPPORT theo tỉ lệ thu (Pillow, float «F» từng kênh — không lượng tử 8-bit)."""
    from PIL import Image
    kenh = []
    for c in range(img.shape[2]):
        im = Image.fromarray(np.ascontiguousarray(img[..., c], dtype=np.float32))   # tự ra «F»
        kenh.append(np.asarray(im.resize((nw, nh), Image.LANCZOS), np.float32))
    return np.stack(kenh, axis=2)


def _L(bgr: np.ndarray) -> np.ndarray:
    return core.to_lab(np.clip(bgr, 0.0, 1.0))[..., 0]


def nang_luong_grad(L: np.ndarray, hop: tuple[int, int, int, int]) -> float:
    x0, y0, x1, y1 = hop
    p = L[y0:y1, x0:x1]
    gx = cv2.Sobel(p, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(p, cv2.CV_32F, 0, 1, ksize=3)
    return float(np.mean(gx * gx + gy * gy))


def quang(ra: np.ndarray, moc: np.ndarray) -> tuple[float, float]:
    """(mean, p99,9) của phần vượt khoảng [min, max] 5×5 của `moc`, đơn vị /255."""
    k = np.ones((5, 5), np.uint8)
    hi = cv2.dilate(moc, k)
    lo = cv2.erode(moc, k)
    vuot = np.maximum(ra - hi, 0.0) + np.maximum(lo - ra, 0.0)
    v = vuot.max(axis=2) * 255.0
    return float(v.mean()), float(np.percentile(v, 99.9))


def nhieu_da(L: np.ndarray, hops: list[tuple[int, int, int, int]]) -> float:
    s = []
    for x0, y0, x1, y1 in hops:
        p = L[y0:y1, x0:x1]
        if p.size < 64:
            continue
        s.append(float(np.std(p - cv2.GaussianBlur(p, (0, 0), 2.0))))
    return float(np.mean(s)) if s else float("nan")


def jpeg_bytes(bgr: np.ndarray, q: int = 92) -> int:
    ok, buf = cv2.imencode(".jpg", core.to_u8(bgr),
                           [cv2.IMWRITE_JPEG_QUALITY, q, cv2.IMWRITE_JPEG_SAMPLING_FACTOR,
                            cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
    return len(buf) if ok else -1


def _hop(cx: float, cy: float, rx: float, ry: float, w: int, h: int) -> tuple[int, int, int, int]:
    return (max(0, int(cx - rx)), max(0, int(cy - ry)), min(w, int(cx + rx)), min(h, int(cy + ry)))


# ── đối chứng dương: sao Siemens + cạnh bậc ────────────────────────────────────────────────


def _sao_sin(kho: int, n: int, mo: float) -> np.ndarray:
    c = (kho - 1) / 2.0
    y, x = np.mgrid[0:kho, 0:kho].astype(np.float32)
    v = (0.5 + 0.35 * np.cos(n * np.arctan2(y - c, x - c))).astype(np.float32)
    v = cv2.GaussianBlur(v, (0, 0), mo, borderType=cv2.BORDER_REPLICATE)
    return np.repeat(v[..., None], 3, axis=2)


def _mtf(img: np.ndarray, n: int) -> tuple[float, dict[float, float]]:
    """MTF50 + MTF tại vài tần mốc — cùng phép với `tests/test_net_xuat.mtf50_sao`."""
    sys.path.insert(0, str(ENGINE / "tests"))
    from test_net_xuat import mtf50_sao        # một phép đo, hai người dùng — không chép
    g = img[..., 1].astype(np.float32)
    h, w = g.shape
    c = ((w - 1) / 2.0, (h - 1) / 2.0)
    m = max(8 * n, 720)
    th = np.linspace(0, 2 * np.pi, m, endpoint=False, dtype=np.float32)

    def bien(r: float) -> float:
        mx = (c[0] + r * np.cos(th)).astype(np.float32)[None, :]
        my = (c[1] + r * np.sin(th)).astype(np.float32)[None, :]
        v = cv2.remap(g, mx, my, cv2.INTER_LINEAR)[0]
        return 2.0 * abs(np.fft.rfft(v)[n]) / m

    a0 = bien(0.46 * min(h, w))
    moc = {f: bien(n / (2 * np.pi * f)) / a0 for f in (0.10, 0.20, 0.30, 0.40)}
    return mtf50_sao(img, n), moc


def _canh_bac(kho: int, mo: float) -> np.ndarray:
    """Cạnh bậc 0,2 → 0,8 nghiêng 5° (tránh trùng lưới), làm mềm như ống kính."""
    y, x = np.mgrid[0:kho, 0:kho].astype(np.float32)
    d = (x - kho / 2) * np.cos(np.radians(5)) + (y - kho / 2) * np.sin(np.radians(5))
    v = np.where(d > 0, 0.8, 0.2).astype(np.float32)
    v = cv2.GaussianBlur(v, (0, 0), mo, borderType=cv2.BORDER_REPLICATE)
    return np.repeat(v[..., None], 3, axis=2)


_N_SAO = 96
_BIA: dict[str, tuple[np.ndarray, np.ndarray]] = {}


def _bia() -> dict[str, tuple[np.ndarray, np.ndarray]]:
    """Sao + cạnh đã thu (AREA, Lanczos3) — dựng MỘT lần, lượt quét dùng lại."""
    if not _BIA:
        sao = _sao_sin(4096, _N_SAO, 1.2)
        canh = _canh_bac(4096, 1.2)
        _BIA["AREA"] = (pipeline._fit_export(sao, None, 1024)[0],
                        pipeline._fit_export(canh, None, 1024)[0])
        _BIA["LANCZOS3"] = (thu_lanczos3(sao, 1024, 1024), thu_lanczos3(canh, 1024, 1024))
    return _BIA


def doi_chung() -> dict:
    n = _N_SAO
    ra: dict[str, dict] = {}
    area_s, area_c = _bia()["AREA"]
    bien_the = dict(_bia())
    for muc in ("web", "in"):
        bien_the[f"AREA+{muc}"] = (sharpen.output_sharpen(area_s, muc),
                                   sharpen.output_sharpen(area_c, muc))
    for ten, (s, c) in bien_the.items():
        m50, moc = _mtf(s, n)
        lo = c[48:-48, 48:-48, 1]
        vot = (float(lo.max()) - 0.8) / 0.6 * 100.0
        hut = (0.2 - float(lo.min())) / 0.6 * 100.0
        ra[ten] = {"mtf50": round(m50, 4), **{f"mtf@{f}": round(v, 3) for f, v in moc.items()},
                   "vot%": round(vot, 2), "hut%": round(hut, 2)}
    return ra


# ── 12 ảnh thật ─────────────────────────────────────────────────────────────────────────────


def mot_anh(p: Path) -> dict:
    t0 = time.perf_counter()
    goc, meta = pipeline._load(p)
    t_nap = time.perf_counter() - t0
    h, w = goc.shape[:2]
    k = CANH_WEB / max(h, w)
    nw, nh = max(1, round(w * k)), max(1, round(h * k))

    t0 = time.perf_counter()
    area, _ = pipeline._fit_export(goc, None, CANH_WEB)
    t_area = time.perf_counter() - t0
    t0 = time.perf_counter()
    lz = thu_lanczos3(goc, nw, nh)
    t_lz = time.perf_counter() - t0
    del goc

    bt = {"AREA": area, "LANCZOS3": lz}
    t_net = {}
    for muc in ("web", "in"):
        sharpen.output_sharpen(area[:64, :64], muc)            # làm nóng
        ts = []
        for _ in range(3):
            t0 = time.perf_counter()
            r = sharpen.output_sharpen(area, muc)
            ts.append(time.perf_counter() - t0)
        t_net[muc] = float(np.median(ts))
        bt[f"AREA+{muc}"] = r

    faces = landmarks.detect(area)
    mat, ma = [], []
    for f in faces[:2]:
        ipd = float(f.ipd)
        for e in (f.eye_l, f.eye_r):
            mat.append(_hop(e[0], e[1], 0.45 * ipd, 0.30 * ipd, nw, nh))
            ma.append(_hop(e[0], e[1] + 0.85 * ipd, 0.18 * ipd, 0.18 * ipd, nw, nh))

    L = {t: _L(v) for t, v in bt.items()}
    ra: dict[str, dict] = {}
    g0 = np.mean([nang_luong_grad(L["AREA"], b) for b in mat]) if mat else float("nan")
    n0 = nhieu_da(L["AREA"], ma)
    j0 = jpeg_bytes(area)
    for t, v in bt.items():
        gm = np.mean([nang_luong_grad(L[t], b) for b in mat]) if mat else float("nan")
        qm, q999 = quang(v, area)
        ra[t] = {"G_mat": float(gm / g0) if mat else None,
                 "quang_mean": qm, "quang_p999": q999,
                 "nhieu_da": float(nhieu_da(L[t], ma) / n0) if ma else None,
                 "jpeg": jpeg_bytes(v) / j0}
    return {"anh": p.name, "kho": f"{w}×{h}", "mat": len(faces),
            "t_nap_s": round(t_nap, 2), "t_area_ms": round(t_area * 1000, 1),
            "t_lanczos3_ms": round(t_lz * 1000, 1),
            "t_net_ms": {m: round(v * 1000, 1) for m, v in t_net.items()}, "do": ra}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--anh", type=int, default=len(ANH), help="số ảnh (mặc định 12)")
    ap.add_argument("--json", type=Path, default=None)
    ap.add_argument("--quet", action="store_true",
                    help="quét amount Web/In trên đối chứng + 4 ảnh để chốt số")
    a = ap.parse_args()

    try:
        tai = os.getloadavg()
    except OSError:
        tai = (float("nan"),) * 3
    print(f"điều kiện đo: load {tai[0]:.1f}/{tai[1]:.1f}/{tai[2]:.1f} · {os.cpu_count()} nhân")
    print(f"tham số: {sharpen._THAM_SO_NET_XUAT}")

    if a.quet:
        return quet()

    dc = doi_chung()
    print("\n── ĐỐI CHỨNG DƯƠNG (sao Siemens 96 chu kỳ 4096² → 1024², cạnh bậc 0,2→0,8) ──")
    print(f"{'biến thể':<12} {'MTF50':>7} {'@0.1':>6} {'@0.2':>6} {'@0.3':>6} {'@0.4':>6} "
          f"{'vọt%':>6} {'hụt%':>6}")
    for t, r in dc.items():
        print(f"{t:<12} {r['mtf50']:>7.4f} {r['mtf@0.1']:>6.3f} {r['mtf@0.2']:>6.3f} "
              f"{r['mtf@0.3']:>6.3f} {r['mtf@0.4']:>6.3f} {r['vot%']:>6.2f} {r['hut%']:>6.2f}")

    print(f"\n── {a.anh} ẢNH THẬT 45 MP → {CANH_WEB} px (tỉ số so với AREA; quầng /255) ──")
    rows = []
    for ten in ANH[: a.anh]:
        r = mot_anh(KHO / ten)
        rows.append(r)
        print(f"{r['anh']:<28} {r['kho']} mặt {r['mat']} · nạp {r['t_nap_s']} s · AREA "
              f"{r['t_area_ms']} ms · Lanczos3 {r['t_lanczos3_ms']} ms · làm nét "
              f"web {r['t_net_ms']['web']} / in {r['t_net_ms']['in']} ms")
        for t, d in r["do"].items():
            g = f"{d['G_mat']:.3f}" if d["G_mat"] is not None else "  —  "
            nd = f"{d['nhieu_da']:.3f}" if d["nhieu_da"] is not None else "  —  "
            print(f"    {t:<10} G mắt {g} · quầng {d['quang_mean']:.3f} / p99.9 "
                  f"{d['quang_p999']:.2f} · nhiễu da {nd} · JPEG {d['jpeg']:.3f}")

    print(f"\n── TRUNG VỊ {len(rows)} ẢNH ──")
    for t in ("AREA", "LANCZOS3", "AREA+web", "AREA+in"):
        def med(k: str) -> float:
            v = [r["do"][t][k] for r in rows if r["do"][t][k] is not None]
            return float(np.median(v)) if v else float("nan")
        print(f"{t:<10} G mắt {med('G_mat'):.3f} · quầng {med('quang_mean'):.3f} / p99.9 "
              f"{med('quang_p999'):.2f} · nhiễu da {med('nhieu_da'):.3f} · JPEG {med('jpeg'):.3f}")
    tn = {m: float(np.median([r["t_net_ms"][m] for r in rows])) for m in ("web", "in")}
    print(f"thời gian (trung vị): AREA {np.median([r['t_area_ms'] for r in rows]):.1f} ms · "
          f"Lanczos3 {np.median([r['t_lanczos3_ms'] for r in rows]):.1f} ms · làm nét 2048 px "
          f"web {tn['web']:.1f} / in {tn['in']:.1f} ms")
    if a.json:
        a.json.write_text(json.dumps({"doi_chung": dc, "anh": rows, "tai": tai},
                                     ensure_ascii=False, indent=1, default=float),
                          encoding="utf-8")
    return 0


def quet() -> int:
    """Quét amount (σ cố định theo mức) — in MTF50, vọt%, G mắt và nhiễu da cho 4 ảnh."""
    goc_ts = dict(sharpen._THAM_SO_NET_XUAT)
    anh = [pipeline._fit_export(pipeline._load(KHO / t)[0], None, CANH_WEB)[0] for t in ANH[:4]]
    mats = []
    for area in anh:
        faces = landmarks.detect(area)
        h, w = area.shape[:2]
        mat, ma = [], []
        for f in faces[:2]:
            ipd = float(f.ipd)
            for e in (f.eye_l, f.eye_r):
                mat.append(_hop(e[0], e[1], 0.45 * ipd, 0.30 * ipd, w, h))
                ma.append(_hop(e[0], e[1] + 0.85 * ipd, 0.18 * ipd, 0.18 * ipd, w, h))
        mats.append((mat, ma))
    try:
        for sigma in (0.5, 0.6, 0.7, 0.8):
            for amount in (40.0, 60.0, 80.0, 100.0, 120.0):
                for masking in (20.0, 40.0):
                    sharpen._THAM_SO_NET_XUAT["web"] = (sigma, amount, 100.0, masking)
                    dc = doi_chung()
                    g, nd, qm = [], [], []
                    for area, (mat, ma) in zip(anh, mats):
                        v = sharpen.output_sharpen(area, "web")
                        L0, L1 = _L(area), _L(v)
                        if mat:
                            g.append(np.mean([nang_luong_grad(L1, b) for b in mat])
                                     / np.mean([nang_luong_grad(L0, b) for b in mat]))
                            nd.append(nhieu_da(L1, ma) / nhieu_da(L0, ma))
                        qm.append(quang(v, area)[1])
                    r = dc["AREA+web"]
                    print(f"σ {sigma:.1f} amount {amount:>5.0f} mask {masking:>3.0f} · MTF50 "
                          f"{r['mtf50']:.4f} (AREA {dc['AREA']['mtf50']:.4f}, LZ3 "
                          f"{dc['LANCZOS3']['mtf50']:.4f}) · vọt {r['vot%']:.2f}% · G mắt "
                          f"{np.median(g):.3f} · nhiễu da {np.median(nd):.3f} · quầng p99.9 "
                          f"{np.median(qm):.2f}")
    finally:
        sharpen._THAM_SO_NET_XUAT.clear()
        sharpen._THAM_SO_NET_XUAT.update(goc_ts)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
