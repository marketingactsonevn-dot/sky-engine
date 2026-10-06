#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
BÀN ĐO «VÁ GIỮ VÂN DA» — `healing` mode `van` (HM-RT-12, 24/09/2026).

Đặc tả đòi: 30 vết 12–60 px ở 45 MP; tỉ lệ năng lượng tần cao vùng vá / vành (mục tiêu 0,85–1,15;
Telea làm đối chứng), ΔE tông ở biên, thời gian mỗi nét (so LaMa), và preview ↔ xuất chọn cùng mảnh.

VẾT TỔNG HỢP TRÊN DA THẬT, không vết thật: vết thật không có ĐÁP ÁN (da sạch bên dưới), còn vết dựng
lên da thật thì có — đo được «vá xong gần da gốc tới đâu», không chỉ «trông mịn không». Vết: đĩa
đỏ-sẫm mép mềm (smoothstep) bán kính r ∈ {12, 20, 30, 45, 60} px ở KHỔ ĐẦY, đặt lên má / trán tìm
bằng `landmarks.detect` trên khung xem. Nét: MỘT chấm tại tâm, bán kính 1,25·r — đúng cách thợ rà.

ĐO (trên kênh L của Lab, khổ đầy; LÕI = d < 0,8·r · VÀNH = 1,4·r < d < 2,4·r — ngoài vùng cọ):
  hf      năng lượng I − G(σ=1)            lõi / vành, CHIA cho cùng tỉ số trên ảnh SẠCH (1 = như da gốc)
  lo      năng lượng G(σ=1,2) − G(σ=3,5)   (dải lỗ chân lông ở 45 MP) — cùng cách chuẩn hoá
  dE_tong ΔE76 trung bình trong lõi giữa ảnh vá và ảnh SẠCH, cả hai làm mờ σ = r/3 (tông, không vân)
  dE_bien |ΔE(dải trong 0,75–0,95 r ↔ dải ngoài 1,3–1,6 r)| vá − cùng số trên ảnh sạch (mép lộ)
  ms      thời gian `healing.apply` một nét (khổ đầy / khung xem)
  khop    mảnh chọn ở khung xem (1598) và ở khổ đầy trùng nhau (|Δ| ≤ 1 px lưới chuẩn); cả khung nháp 898

Chạy:  engine/.venv/bin/python -u engine/bench/do_heal_van.py [--anh 6] [--lama]
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, healing, heal_van, inpaint_lama, landmarks, pipeline   # noqa: E402

REAL = ROOT / "engine" / "bench" / "corpus" / "images" / "real"
BAN_KINH = (12, 20, 30, 45, 60)
KIEU_DO = ("quick", "van", "van:gan", "van:tao")


def _L(bgr: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(np.clip(bgr, 0, 1).astype(np.float32), cv2.COLOR_BGR2Lab)[..., 0]


def _lab(bgr: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(np.clip(bgr, 0, 1).astype(np.float32), cv2.COLOR_BGR2Lab)


def dat_vet(img: np.ndarray, cx: float, cy: float, r: float, seed: int) -> np.ndarray:
    """Vết đỏ-sẫm mép mềm, có chút gợn bên trong (mụn không phẳng)."""
    h, w = img.shape[:2]
    x0, x1 = int(max(0, cx - r - 2)), int(min(w, cx + r + 3))
    y0, y1 = int(max(0, cy - r - 2)), int(min(h, cy + r + 3))
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / r
    t = np.clip(1.0 - d, 0.0, 1.0)
    a = (t * t * (3 - 2 * t)) * 0.9
    rng = np.random.default_rng(seed)
    gon = cv2.GaussianBlur(rng.normal(0, 1, a.shape).astype(np.float32), (0, 0), max(1.0, r / 6))
    a = np.clip(a * (1 + 0.25 * gon / (gon.std() + 1e-6)), 0, 1)[..., None]
    out = img.copy()
    vung = out[y0:y1, x0:x1]
    mau = vung * np.array([0.62, 0.60, 0.88], np.float32)
    out[y0:y1, x0:x1] = vung + (mau - vung) * a
    return out


def cho_vet(face, w: int, h: int, k: float) -> list[tuple[float, float]]:
    """Năm chỗ da (toạ độ khổ đầy): hai má, trán, hai má dưới."""
    ipd = float(face.ipd)
    el, er = np.asarray(face.eye_l, float), np.asarray(face.eye_r, float)
    mid = (el + er) / 2
    trai, phai = (el, er) if el[0] < er[0] else (er, el)
    pts = [trai + (-0.10 * ipd, 0.80 * ipd), phai + (0.10 * ipd, 0.80 * ipd), mid + (0, -0.60 * ipd),
           trai + (0.05 * ipd, 1.10 * ipd), phai + (-0.05 * ipd, 1.10 * ipd)]
    return [(float(p[0]) / k, float(p[1]) / k) for p in pts]


def _vong(shape, cx, cy, a, b) -> np.ndarray:
    h, w = shape
    yy, xx = np.ogrid[:h, :w]
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    return (d >= a) & (d < b)


def _nang_luong(L: np.ndarray, m: np.ndarray, loai: str) -> float:
    if loai == "hf":
        f = L - cv2.GaussianBlur(L, (0, 0), 1.0)
    else:
        f = cv2.GaussianBlur(L, (0, 0), 1.2) - cv2.GaussianBlur(L, (0, 0), 3.5)
    return float(np.mean(f[m] ** 2))


def do_mot_vet(sach: np.ndarray, va: np.ndarray, cx: float, cy: float, r: float) -> dict:
    pad = int(3 * r) + 8
    y0, x0 = int(max(0, cy - pad)), int(max(0, cx - pad))
    y1, x1 = int(min(sach.shape[0], cy + pad)), int(min(sach.shape[1], cx + pad))
    s, v = sach[y0:y1, x0:x1], va[y0:y1, x0:x1]
    lx, ly = cx - x0, cy - y0
    loi = _vong(s.shape[:2], lx, ly, 0, 0.8 * r)
    vanh = _vong(s.shape[:2], lx, ly, 1.4 * r, 2.4 * r)
    Ls, Lv = _L(s), _L(v)
    ra = {}
    for loai in ("hf", "lo"):
        goc = _nang_luong(Ls, loi, loai) / max(_nang_luong(Ls, vanh, loai), 1e-12)
        sau = _nang_luong(Lv, loi, loai) / max(_nang_luong(Lv, vanh, loai), 1e-12)
        ra[loai] = sau / max(goc, 1e-12)
    sg = max(1.0, r / 3)
    ls, lv = cv2.GaussianBlur(_lab(s), (0, 0), sg), cv2.GaussianBlur(_lab(v), (0, 0), sg)
    ra["dE_tong"] = float(np.mean(np.linalg.norm(lv[loi] - ls[loi], axis=-1)))
    trong = _vong(s.shape[:2], lx, ly, 0.75 * r, 0.95 * r)
    ngoai = _vong(s.shape[:2], lx, ly, 1.3 * r, 1.6 * r)
    la_s, la_v = _lab(s), _lab(v)
    b_s = np.linalg.norm(la_s[trong].mean(0) - la_s[ngoai].mean(0))
    b_v = np.linalg.norm(la_v[trong].mean(0) - la_v[ngoai].mean(0))
    ra["dE_bien"] = float(abs(b_v - b_s))
    return ra


def _net(kieu: str, cx: float, cy: float, r: float, w: int, h: int) -> healing.HealStroke:
    mode, _, k = kieu.partition(":")
    return healing.HealStroke(mode=mode, radius=1.25 * r / max(w, h), points=[cx / w, cy / h], kieu=k)


def mot_anh(p: Path, lama: bool, idx: int) -> dict:
    goc, _ = pipeline._load(p)
    goc = np.ascontiguousarray(goc.astype(np.float32) / (255.0 if goc.dtype == np.uint8 else 1.0))
    H, W = goc.shape[:2]
    pw, ph = core.proxy_size(W, H, pipeline.PREVIEW_MAX)
    k = pw / W
    pv_sach = cv2.resize(goc, (pw, ph), interpolation=cv2.INTER_AREA)
    faces = landmarks.detect(pv_sach)
    if not faces:
        return {"anh": p.name, "bo_qua": "không thấy mặt"}
    dw, dh = core.proxy_size(W, H, 900)
    ket = []
    for j, (cx, cy) in enumerate(cho_vet(faces[0], W, H, k)):
        r = float(BAN_KINH[(j + idx) % len(BAN_KINH)])
        # Như một FILE thật: ảnh đầy là byte/255, khung xem/nháp = `cv2.resize` 8-bit INTER_AREA
        # rồi /255 — đúng đường `pipeline._load` (không thu từ float, sẽ lệch lượng tử ≤ 0,5/255).
        u8 = np.clip(np.rint(dat_vet(goc, cx, cy, r, seed=idx * 10 + j) * 255.0), 0, 255).astype(np.uint8)
        full = u8.astype(np.float32) / 255.0
        pv = cv2.resize(u8, (pw, ph), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
        nhap = cv2.resize(u8, (dw, dh), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
        dong = {"r": r, "cx": round(cx), "cy": round(cy)}
        for kieu in KIEU_DO + (("ai",) if lama and j < 2 else ()):
            s = _net(kieu, cx, cy, r, W, H)
            t0 = time.perf_counter()
            ra = healing.apply(full, healing.HealParams(strokes=[s]))
            ms = (time.perf_counter() - t0) * 1000
            m = do_mot_vet(goc, ra, cx, cy, r)
            m["ms"] = round(ms, 1)
            if kieu == "van":
                lc_full = dict(heal_van.LAN_CUOI)
            t0 = time.perf_counter()
            healing.apply(pv, healing.HealParams(strokes=[s]))
            m["ms_xem"] = round((time.perf_counter() - t0) * 1000, 2)
            if kieu == "van":
                lc_pv = dict(heal_van.LAN_CUOI)
                healing.apply(nhap, healing.HealParams(strokes=[s]))
                lc_nh = dict(heal_van.LAN_CUOI)
                m["khop_xem"] = bool(lc_full["co"] == lc_pv["co"] and abs(lc_full["ox_c"] - lc_pv["ox_c"]) <= 1
                                     and abs(lc_full["oy_c"] - lc_pv["oy_c"]) <= 1)
                m["khop_nhap"] = bool(lc_nh["co"] == lc_pv["co"] and abs(lc_nh["ox_c"] - lc_pv["ox_c"]) <= 2
                                      and abs(lc_nh["oy_c"] - lc_pv["oy_c"]) <= 2)
                m["chon"] = {"xem": (lc_pv["ox_c"], lc_pv["oy_c"]), "day": (lc_full["ox_c"], lc_full["oy_c"]),
                             "nhap": (lc_nh["ox_c"], lc_nh["oy_c"])}
            dong[kieu] = {kk: (round(v, 3) if isinstance(v, float) else v) for kk, v in m.items()}
        ket.append(dong)
        print(f"  {p.name} vết {j} r={r:.0f}: " + " · ".join(
            f"{kk} lo={dong[kk]['lo']:.2f} hf={dong[kk]['hf']:.2f} dE={dong[kk]['dE_tong']:.2f} "
            f"bien={dong[kk]['dE_bien']:.2f} {dong[kk]['ms']:.0f}ms"
            for kk in dong if isinstance(dong[kk], dict)), flush=True)
    return {"anh": p.name, "kho": f"{W}×{H}", "vet": ket}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--anh", type=int, default=6)
    ap.add_argument("--lama", action="store_true", help="đo thêm nét `ai` (LaMa) ở 2 vết đầu mỗi ảnh")
    ap.add_argument("--json", type=str, default="")
    ap.add_argument("--he-van", type=float, default=None, help="đè `heal_van.HE_VAN` (quét trọng số phạt lệch vân)")
    a = ap.parse_args()
    if a.he_van is not None:
        heal_van.HE_VAN = a.he_van
    if not heal_van.kha_dung():
        print("thiếu libheal.dylib — không đo được")
        return 1
    if not a.lama:
        inpaint_lama._session = lambda: None          # noqa: SLF001 — bàn đo
    anh = sorted(x for x in REAL.iterdir() if x.suffix.lower() in (".jpg", ".jpeg") and "BCPP_09072026" not in x.name)
    kq = []
    for i, p in enumerate(anh[: a.anh]):
        kq.append(mot_anh(p, a.lama, i))
    vet = [v for r in kq for v in r.get("vet", [])]
    tong = {"so_vet": len(vet)}
    for kieu in KIEU_DO + (("ai",) if a.lama else ()):
        cot = [v[kieu] for v in vet if kieu in v]
        if not cot:
            continue
        tong[kieu] = {kk: round(float(np.median([c[kk] for c in cot])), 3)
                      for kk in ("lo", "hf", "dE_tong", "dE_bien", "ms", "ms_xem")}
        lo = np.array([c["lo"] for c in cot])
        tong[kieu]["lo_trong_085_115"] = round(float(np.mean((lo >= 0.85) & (lo <= 1.15))), 3)
        tong[kieu]["lo_trong_07_14"] = round(float(np.mean((lo >= 0.7) & (lo <= 1.4))), 3)
        tong[kieu]["lo_p10_p90"] = [round(float(np.percentile(lo, 10)), 3), round(float(np.percentile(lo, 90)), 3)]
        tong[kieu]["lo_lech_log_tb"] = round(float(np.mean(np.abs(np.log(np.maximum(lo, 1e-6))))), 3)
    kx = [v["van"]["khop_xem"] for v in vet]
    kn = [v["van"]["khop_nhap"] for v in vet]
    tong["khop_xem_ty_le"] = round(float(np.mean(kx)), 3) if kx else None
    tong["khop_nhap_ty_le"] = round(float(np.mean(kn)), 3) if kn else None
    print(json.dumps(tong, ensure_ascii=False, indent=1))
    if a.json:
        Path(a.json).write_text(json.dumps({"tong": tong, "anh": kq}, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
