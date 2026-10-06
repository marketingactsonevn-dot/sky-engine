#!/usr/bin/env python3
"""
GATE «KHỔ TO LỚN» — MA TRẬN PREVIEW=EXPORT Ở KHỔ THẬT 45–60 MP, CẢ 3 MODE (mũi MX, 27/08/2026).

=================================================================================================
WHY THIS GATE EXISTS
=================================================================================================
Two P0 bugs ("reshape lost on export" · "brush lost on a 60 MP export") were both
RESOLUTION-DEPENDENT: every small fixture passed, only real sizes failed. An ad-hoc harness had
shown how to measure them, but it lived outside the gates and mostly ran at SMALL sizes. This file
puts exactly those measurements INTO A GATE, at REAL SIZE:

  · EDIT PHOTOS  — ảnh demo 5464×8192 = 44,8 MP (đúng họ khổ ảnh thật của Đại ca):
      E1  retouch màu + RESHAPE: preview 1600 phải khớp export full. Phép đo λ-nhạy: mặt nạ
          vùng warp lấy từ hiệu (preview có reshape − preview identity), rồi đòi export nằm
          HẲN về phía bản có reshape. «Hạ λ chỉ ở export» (bug họ 2.8) là đỏ ngay phép này.
      E2  màu + crop + XOAY: hình học lệch thì ΔE nổ — ngưỡng chép từ số đo nền h2 (mean 1,9 /
          p99 6,4 ở cây sạch; ngưỡng 3 / 12 là gấp rưỡi–đôi số nền, không phải số bịa).
      E3  lớp design ĐỦ BỘ ở 45 MP: logo + shape + text (3 marker), độ mờ (ô alpha 128 pha với
          ẢNH THẬT bên dưới), nét BRUSH PHẢI CÓ MỰC (đếm pixel mực dọc hành lang nét — đúng
          triệu chứng «nét biến mất không lỗi» của bug 60 MP).
  · BLANK CANVAS — C1 6000×8000 = 48 MP, lớp design 3000×4000 ép load_layer CO GIÃN 2×
      (transform); nền + marker + alpha pha đúng + brush có mực. C2 4400×4000 = 17,6 MP:
      khổ vừa nhưng CỐ Ý vượt trần filter cũ 17 MP (trần WKWebView đã đo 27/08).
  · COLLAGE      — G1 8000×6000 = 48 MP, 4 ô nguồn LỆCH CỠ (3000×2000 · 1400×2100 cover
      zoom+offset · 4096×4096 contain · 900×600), khung TS (cellRect/tileImageRect — ĐÚNG hàm
      preview đang vẽ, đổ số lúc chạy gate chứ không phải fixture chết) làm chuẩn so với bbox
      đo trên FILE; design (logo studio) đè lên tấm ghép. G2 VIỀN ở khổ thật: preview hiểu
      «ảnh trong hộp đã lùi viền», file phải theo đúng cách hiểu đó (bài h4 03/08).

KHÔNG «ĐẠT RỖNG»: thiếu dump TS thì tự gọi `npx tsx app/scripts/retouch/check-khotolon.ts
--dump-only` để đổ số; đổ không được thì exit 2 kèm hướng dẫn — một gate tự ĐẠT khi thiếu dữ
liệu là gate dạy người ta bỏ qua gate. 0 phép thử cũng là đỏ (đối chứng âm).

BẰNG CHỨNG «ĐỎ ĐƯỢC» (mutation tái bug 2.8, đo 27/08/2026 rồi GỠ — chi tiết cả hai mutation ở
header check-khotolon.ts): hạ biên độ warp ×0,4 CHỈ khi max(h,w) > 4000 trong `reshape.warp`
→ phép «E1 λ: export nằm HẲN về phía preview-CÓ-reshape» đỏ (ΔE_res 7,17 · ΔE_identity 6,13);
cây sạch: res=3,09 · identity=11,41. Ngưỡng ΔE tuyệt đối chép từ số nền harness h2 phiên đêm.

Chạy:
    engine/.venv/bin/python engine/tests/test_khotolon_matran.py [duong/dan/dump.json]
Đường chính là qua gate: cd app && npm run check:khotolon
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

import cv2  # noqa: E402

from retouch.collage import _cell_box, _image_rect  # noqa: E402
from retouch.pipeline import render_file, render_preview  # noqa: E402

#: Ảnh demo 45 MP — 5464×8192 SAU xoay EXIF (cv2.imread áp orientation, engine cũng vậy).
SRC = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_1.JPG"

SO_PHEP = 0
SO_HONG = 0


def phep(ten: str, ok: bool, chi_tiet: str = "") -> None:
    global SO_PHEP, SO_HONG
    SO_PHEP += 1
    if ok:
        print(f"  ✓ {ten}" + (f" — {chi_tiet}" if chi_tiet else ""))
    else:
        SO_HONG += 1
        print(f"  ✗ {ten}" + (f" — {chi_tiet}" if chi_tiet else ""))


def delta_e(a_bgr: np.ndarray, b_bgr: np.ndarray) -> np.ndarray:
    """ΔE CIE76 trên Lab. OpenCV Lab u8: L thang 0..255 — quy về L* thật trước khi trừ."""
    la = cv2.cvtColor(a_bgr, cv2.COLOR_BGR2Lab).astype(np.float32)
    lb = cv2.cvtColor(b_bgr, cv2.COLOR_BGR2Lab).astype(np.float32)
    la[..., 0] *= 100.0 / 255.0
    lb[..., 0] *= 100.0 / 255.0
    d = la - lb
    return np.sqrt((d * d).sum(axis=2))


def giai_ma_preview(jpg: bytes) -> np.ndarray:
    return cv2.imdecode(np.frombuffer(jpg, np.uint8), cv2.IMREAD_COLOR)


def tam_marker(img: np.ndarray, bgr, nguong: int = 40):
    """Tâm khối màu = trọng tâm mask theo khoảng cách L1 tới màu đích (đúng phép đo h1/h2)."""
    dist = np.abs(img.astype(np.int32) - np.array(bgr, np.int32)).sum(axis=2)
    ys, xs = np.nonzero(dist < nguong)
    if len(xs) == 0:
        return None
    return float(xs.mean()), float(ys.mean())


def ve_marker(layer: np.ndarray, cx_pct: float, cy_pct: float, canh: int, bgr, alpha: int) -> None:
    lh, lw = layer.shape[:2]
    cx, cy = int(round(lw * cx_pct / 100)), int(round(lh * cy_pct / 100))
    h = canh // 2
    layer[cy - h:cy + h, cx - h:cx + h, :3] = bgr
    layer[cy - h:cy + h, cx - h:cx + h, 3] = alpha


def dem_muc_brush(img: np.ndarray, p0, p1, day: int, bgr, nguong: int = 60):
    """Đếm pixel MỰC dọc hành lang nét brush (bbox nét + đệm 3×độ dày) — «CÓ MỰC» là phép đếm,
    không phải cảm giác: bug 60 MP chính là nét trắng lặng lẽ, onload vẫn nổ."""
    x0, y0 = p0
    x1, y1 = p1
    pad = day * 3
    ih, iw = img.shape[:2]
    bx0, bx1 = max(0, min(x0, x1) - pad), min(iw, max(x0, x1) + pad)
    by0, by1 = max(0, min(y0, y1) - pad), min(ih, max(y0, y1) + pad)
    vung = img[by0:by1, bx0:bx1]
    dist = np.abs(vung.astype(np.int32) - np.array(bgr, np.int32)).sum(axis=2)
    return int((dist < nguong).sum())


# ════════════════════════════════════════════════════════════════════════════════════════════
# EDIT PHOTOS — 44,8 MP
# ════════════════════════════════════════════════════════════════════════════════════════════

def e1_reshape_preview_khop_export(tmp: Path) -> None:
    """E1 — phép đo λ-nhạy: export phải nằm về phía preview-CÓ-reshape, không phải identity."""
    print("— E1: retouch màu + reshape @44,8 MP — preview 1600 ↔ export full —")
    mau = {"temperature": 15.0, "contrast": 10.0, "saturation": 8.0}
    p_res = {"color": dict(mau),
             "reshape": {"v_shape_l": 25.0, "v_shape_r": 25.0, "jaw_l": -20.0, "jaw_r": -20.0}}
    p_id = {"color": dict(mau)}

    prev_r = giai_ma_preview(render_preview(SRC, p_res, max_size=1600)[0])
    prev_i = giai_ma_preview(render_preview(SRC, p_id, max_size=1600)[0])
    r = render_file({"path": str(SRC), "outName": "e1", "params": p_res},
                    {"outputDir": str(tmp), "format": "png", "suffix": "_t", "design": False})
    full = cv2.imread(r["output"], cv2.IMREAD_COLOR)

    ph, pw = prev_r.shape[:2]
    fh, fw = full.shape[:2]
    phep("E1 khung: tỉ lệ preview↔export lệch ≤ 0,5%",
         abs(pw / ph - fw / fh) / (fw / fh) * 100 <= 0.5,
         f"preview {pw}×{ph} · export {fw}×{fh}")
    nho = cv2.resize(full, (pw, ph), interpolation=cv2.INTER_AREA)

    de_toan = delta_e(prev_r, nho)
    phep("E1 màu: ΔE_mean toàn khung ≤ 3 (nền h2 đo 1,55)", float(de_toan.mean()) <= 3.0,
         f"ΔE_mean={de_toan.mean():.3f}")

    # Mặt nạ VÙNG WARP: chỗ preview-có-reshape khác preview-identity. Tự hiệu chuẩn theo chính
    # ảnh: warp yếu đi (λ export tụt) thì export rời preview-reshape và sáp lại identity.
    mask = delta_e(prev_r, prev_i) > 6.0
    n_mask = int(mask.sum())
    phep("E1 warp có tác dụng thật: mặt nạ vùng warp ≥ 3000 px", n_mask >= 3000,
         f"mask={n_mask} px")
    if n_mask >= 3000:
        d_res = float(delta_e(prev_r, nho)[mask].mean())
        d_id = float(delta_e(prev_i, nho)[mask].mean())
        phep("E1 λ: ΔE vùng warp (export ↔ preview-reshape) ≤ 8", d_res <= 8.0,
             f"ΔE_warp={d_res:.2f}")
        phep("E1 λ: export nằm HẲN về phía preview-CÓ-reshape (ΔE_res ≤ 0,6·ΔE_identity)",
             d_res <= 0.6 * d_id, f"res={d_res:.2f} · identity={d_id:.2f}")
    else:
        phep("E1 λ: ΔE vùng warp — KHÔNG ĐO ĐƯỢC vì mặt nạ rỗng", False)
        phep("E1 λ: phía preview-có-reshape — KHÔNG ĐO ĐƯỢC vì mặt nạ rỗng", False)


def e2_crop_xoay(tmp: Path) -> None:
    print("— E2: màu + crop + xoay 2,5° @44,8 MP — hình học lệch thì ΔE nổ —")
    p = {"color": {"temperature": 18.0, "contrast": 12.0, "saturation": 10.0},
         "crop": {"angle": 2.5, "rect": [0.1, 0.1, 0.75, 0.75]}}
    prev = giai_ma_preview(render_preview(SRC, p, max_size=1600)[0])
    r = render_file({"path": str(SRC), "outName": "e2", "params": p},
                    {"outputDir": str(tmp), "format": "png", "suffix": "_t", "design": False})
    full = cv2.imread(r["output"], cv2.IMREAD_COLOR)
    ph, pw = prev.shape[:2]
    fh, fw = full.shape[:2]
    phep("E2 khung: tỉ lệ lệch ≤ 0,5%", abs(pw / ph - fw / fh) / (fw / fh) * 100 <= 0.5,
         f"preview {pw}×{ph} · export {fw}×{fh}")
    de = delta_e(prev, cv2.resize(full, (pw, ph), interpolation=cv2.INTER_AREA))
    phep("E2 ΔE_mean ≤ 3 (nền h2: 1,94)", float(de.mean()) <= 3.0, f"mean={de.mean():.3f}")
    phep("E2 ΔE_p99 ≤ 12 (nền h2: 6,31)", float(np.percentile(de, 99)) <= 12.0,
         f"p99={np.percentile(de, 99):.2f}")


def e3_design_du_bo(tmp: Path) -> None:
    print("— E3: design đủ bộ @44,8 MP — logo/shape/text + alpha + BRUSH CÓ MỰC —")
    goc = cv2.imread(str(SRC), cv2.IMREAD_COLOR)   # đã xoay EXIF như engine
    fh, fw = goc.shape[:2]
    layer = np.zeros((fh, fw, 4), np.uint8)
    # 3 khối đại diện logo/shape/text — độ trung thực bộ vẽ DOM là việc của g1g7; ở đây canh
    # VỊ TRÍ + SỐNG SÓT của lớp khi engine dán ở khổ thật.
    marker = [("logo đỏ (12,10)", 12.0, 10.0, 120, (0, 0, 255)),
              ("shape lục (85,50)", 85.0, 50.0, 120, (0, 255, 0)),
              ("text lam (30,88)", 30.0, 88.0, 120, (255, 0, 0))]
    for _t, cx, cy, s, bgr in marker:
        ve_marker(layer, cx, cy, s, bgr, 255)
    # Ô ĐỘ MỜ: trắng alpha 128 — pha với ẢNH THẬT bên dưới, đối chứng lấy từ chính ảnh gốc.
    ax, ay, acanh = int(fw * 0.60), int(fh * 0.20), 200
    ve_marker(layer, 60.0, 20.0, acanh, (255, 255, 255), 128)
    # NÉT BRUSH: đường chéo dày 40 px — «có mực» là phép đếm pixel.
    b0 = (int(fw * 0.20), int(fh * 0.60))
    b1 = (int(fw * 0.55), int(fh * 0.75))
    cv2.line(layer, b0, b1, (0, 140, 255, 255), 40)
    lp = tmp / "layer_e3.png"
    cv2.imwrite(str(lp), layer)

    r = render_file({"path": str(SRC), "outName": "e3", "params": {},
                     "design": {"path": str(lp)}},
                    {"outputDir": str(tmp), "format": "png", "suffix": "_t", "design": True})
    out = cv2.imread(r["output"], cv2.IMREAD_COLOR)
    oh, ow = out.shape[:2]
    canh_dai = max(ow, oh)
    for ten, cx, cy, _s, bgr in marker:
        got = tam_marker(out, bgr)
        if got is None:
            phep(f"E3 {ten}: tâm ≤ 0,5% cạnh dài", False, "KHÔNG THẤY marker")
            continue
        lech = max(abs(got[0] - ow * cx / 100), abs(got[1] - oh * cy / 100)) / canh_dai * 100
        phep(f"E3 {ten}: tâm ≤ 0,5% cạnh dài", lech <= 0.5, f"lệch {lech:.4f}%")
    # alpha: trung bình lõi ô so với 0,5·ảnh + 0,5·trắng (alpha thẳng — hợp đồng h1)
    lo = 60
    vung_out = out[ay - lo:ay + lo, ax - lo:ax + lo].reshape(-1, 3).mean(axis=0)
    vung_goc = goc[ay - lo:ay + lo, ax - lo:ax + lo].reshape(-1, 3).mean(axis=0)
    ky_vong = 0.5 * vung_goc + 0.5 * 255.0
    lech_alpha = float(np.abs(vung_out - ky_vong).max())
    phep("E3 độ mờ: ô trắng α=128 pha đúng alpha thẳng với ảnh (lệch ≤ 6)", lech_alpha <= 6.0,
         f"lệch kênh max {lech_alpha:.2f}")
    # brush có mực
    muc = dem_muc_brush(out, b0, b1, 40, (0, 140, 255))
    ky_vong_muc = math.hypot(b1[0] - b0[0], b1[1] - b0[1]) * 40
    phep("E3 brush CÓ MỰC ở 44,8 MP: pixel mực ≥ 50% diện tích nét", muc >= 0.5 * ky_vong_muc,
         f"đếm {muc} / kỳ vọng ~{int(ky_vong_muc)}")
    phep("E3 brush không tràn: pixel mực ≤ 3× diện tích nét", muc <= 3.0 * ky_vong_muc,
         f"đếm {muc}")


# ════════════════════════════════════════════════════════════════════════════════════════════
# BLANK CANVAS — 48 MP (lớp co giãn 2×) + 17,6 MP (vượt trần filter cũ 17 MP)
# ════════════════════════════════════════════════════════════════════════════════════════════

def canvas_chung(tmp: Path, tag: str, w: int, h: int, lw: int, lh: int, bg_hex: str,
                 bg_bgr, co_alpha: bool) -> None:
    ti_le = w / lw   # lớp nhỏ hơn canvas ⇒ load_layer phải CO GIÃN đúng hệ số này
    layer = np.zeros((lh, lw, 4), np.uint8)
    marker = [("đỏ (10,10)", 10.0, 10.0, 100, (0, 0, 255)),
              ("lam (85,80)", 85.0, 80.0, 100, (255, 0, 0))]
    for _t, cx, cy, s, bgr in marker:
        ve_marker(layer, cx, cy, s, bgr, 255)
    if co_alpha:
        ve_marker(layer, 50.0, 20.0, 140, (255, 255, 255), 128)
    b0l = (int(lw * 0.30), int(lh * 0.60))
    b1l = (int(lw * 0.70), int(lh * 0.62))
    day_l = 24
    cv2.line(layer, b0l, b1l, (0, 140, 255, 255), day_l)
    lp = tmp / f"layer_{tag}.png"
    cv2.imwrite(str(lp), layer)

    r = render_file({"canvas": {"w": w, "h": h, "background": {"type": "color", "color": bg_hex}},
                     "design": {"path": str(lp)}, "outName": f"canvas_{tag}", "params": {}},
                    {"outputDir": str(tmp), "format": "png", "suffix": "_t", "design": True})
    img = cv2.imread(r["output"], cv2.IMREAD_COLOR)
    phep(f"{tag} khổ file ra đúng {w}×{h}", img is not None and img.shape[:2] == (h, w),
         f"ra {None if img is None else img.shape[:2]}")
    if img is None:
        return
    nen = img[h // 2, int(w * 0.02)].astype(int)
    phep(f"{tag} nền đúng màu khai báo (lệch ≤ 3/kênh)",
         int(np.abs(nen - np.array(bg_bgr)).max()) <= 3, f"nền đo {nen.tolist()}")
    canh_dai = max(w, h)
    for ten, cx, cy, _s, bgr in marker:
        got = tam_marker(img, bgr)
        if got is None:
            phep(f"{tag} marker {ten}: tâm ≤ 0,5% (qua co giãn {ti_le:.0f}×)", False,
                 "KHÔNG THẤY")
            continue
        lech = max(abs(got[0] - w * cx / 100), abs(got[1] - h * cy / 100)) / canh_dai * 100
        phep(f"{tag} marker {ten}: tâm ≤ 0,5% (qua co giãn {ti_le:.0f}×)", lech <= 0.5,
             f"lệch {lech:.4f}%")
    if co_alpha:
        a = 128 / 255.0
        ky_vong = np.array([a * 255 + (1 - a) * c for c in bg_bgr])
        cx, cy = int(w * 0.50), int(h * 0.20)
        do_duoc = img[cy - 30:cy + 30, cx - 30:cx + 30].reshape(-1, 3).mean(axis=0)
        lech = float(np.abs(do_duoc - ky_vong).max())
        phep(f"{tag} độ mờ α=128 pha đúng với nền (lệch ≤ 6)", lech <= 6.0,
             f"lệch {lech:.2f}")
    b0 = (int(round(b0l[0] * ti_le)), int(round(b0l[1] * ti_le)))
    b1 = (int(round(b1l[0] * ti_le)), int(round(b1l[1] * ti_le)))
    muc = dem_muc_brush(img, b0, b1, int(day_l * ti_le), (0, 140, 255))
    ky_vong_muc = math.hypot(b1[0] - b0[0], b1[1] - b0[1]) * day_l * ti_le
    phep(f"{tag} brush CÓ MỰC sau co giãn {ti_le:.0f}×: ≥ 50% diện tích nét",
         muc >= 0.5 * ky_vong_muc, f"đếm {muc} / kỳ vọng ~{int(ky_vong_muc)}")


# ════════════════════════════════════════════════════════════════════════════════════════════
# COLLAGE — khung chuẩn là SỐ TS ĐỔ LÚC CHẠY (đúng hàm preview vẽ), không phải fixture chết
# ════════════════════════════════════════════════════════════════════════════════════════════

CELL_BGR = [(0, 0, 255), (0, 255, 0), (255, 0, 0), (0, 255, 255)]


def g1_collage_khotolon(tmp: Path, spec: dict) -> None:
    W, H = spec["W"], spec["H"]
    print(f"— G1: collage {W}×{H} = {W * H / 1e6:.1f} MP, 4 ô nguồn lệch cỡ, chuẩn = số TS —")
    # Đối chứng chéo công thức: TS (preview) ↔ Python (engine) phải trùng tới 1e-6 ở KHỔ NÀY.
    lech_ct = 0.0
    for c in spec["cells"]:
        box_py = _cell_box(c["rect"], W, H, spec["gutter"])
        lech_ct = max(lech_ct, max(abs(a - b) for a, b in zip(
            box_py, (c["box"]["x"], c["box"]["y"], c["box"]["w"], c["box"]["h"]))))
        img_py = _image_rect(box_py[2], box_py[3], c["srcW"], c["srcH"], c["fit"],
                             c["zoom"], c["offset"]["x"], c["offset"]["y"])
        lech_ct = max(lech_ct, max(abs(a - b) for a, b in zip(
            img_py, (c["img"]["x"], c["img"]["y"], c["img"]["w"], c["img"]["h"]))))
    phep("G1 công thức: cellRect/tileImageRect TS ↔ _cell_box/_image_rect engine ≤ 1e-6",
         lech_ct <= 1e-6, f"lệch max {lech_ct:.3g}")

    cells_spec = []
    for i, c in enumerate(spec["cells"]):
        img = np.zeros((c["srcH"], c["srcW"], 3), np.uint8)
        img[:] = CELL_BGR[i]
        p = tmp / f"g1_o{i}.png"
        cv2.imwrite(str(p), img)
        cells_spec.append({"path": str(p), "params": {}, "rect": c["rect"], "shape": "rect",
                           "fit": c["fit"], "offset": c["offset"], "zoom": c["zoom"]})
    # logo studio đè lên tấm ghép — design phủ collage cùng một _design_stage với ảnh đơn
    layer = np.zeros((H, W, 4), np.uint8)
    ve_marker(layer, 92.0, 6.0, 160, (255, 0, 255), 255)
    lp = tmp / "g1_layer.png"
    cv2.imwrite(str(lp), layer)
    r = render_file({"collage": {"w": W, "h": H,
                                 "background": {"type": "color", "color": "#101010"},
                                 "gutter": spec["gutter"], "radius": 0, "border": None,
                                 "quality": "canvas", "cells": cells_spec},
                     "design": {"path": str(lp)}, "outName": "g1"},
                    {"outputDir": str(tmp), "format": "png", "suffix": "_t", "design": True})
    canvas = cv2.imread(r["output"], cv2.IMREAD_COLOR)
    phep(f"G1 khổ file ra đúng {W}×{H}",
         canvas is not None and canvas.shape[:2] == (H, W))
    if canvas is None:
        return
    canh_dai = max(W, H)
    for i, c in enumerate(spec["cells"]):
        bx, by, bw, bh = c["box"]["x"], c["box"]["y"], c["box"]["w"], c["box"]["h"]
        x0, y0 = round(bx), round(by)
        x1, y1 = min(W, round(bx + bw)), min(H, round(by + bh))
        ix, iy, iw, ih = c["img"]["x"], c["img"]["y"], c["img"]["w"], c["img"]["h"]
        ex0, ey0 = max(x0, x0 + ix), max(y0, y0 + iy)
        ex1, ey1 = min(x1, x0 + ix + iw), min(y1, y0 + iy + ih)
        dist = np.abs(canvas.astype(np.int32) - np.array(CELL_BGR[i], np.int32)).sum(axis=2)
        ys, xs = np.nonzero(dist < 40)
        if len(xs) == 0:
            phep(f"G1 ô {i} ({c['fit']}, nguồn {c['srcW']}×{c['srcH']}): khớp khung TS", False,
                 "KHÔNG THẤY màu ô")
            continue
        gx0, gx1 = int(xs.min()), int(xs.max()) + 1
        gy0, gy1 = int(ys.min()), int(ys.max()) + 1
        d_tam = max(abs((gx0 + gx1) / 2 - (ex0 + ex1) / 2),
                    abs((gy0 + gy1) / 2 - (ey0 + ey1) / 2))
        d_wh = max(abs((gx1 - gx0) - (ex1 - ex0)), abs((gy1 - gy0) - (ey1 - ey0)))
        ok = d_tam / canh_dai * 100 <= 0.5 and d_wh <= canh_dai * 0.005 + 2
        phep(f"G1 ô {i} ({c['fit']}, nguồn {c['srcW']}×{c['srcH']}): tâm ≤ 0,5% · cỡ ≤ 0,5%+2px",
             ok, f"Δtâm {d_tam:.1f}px · Δcỡ {d_wh:.1f}px")
    got = tam_marker(canvas, (255, 0, 255))
    if got is None:
        phep("G1 logo studio đè tấm ghép: tâm ≤ 0,5%", False, "KHÔNG THẤY")
    else:
        lech = max(abs(got[0] - W * 0.92), abs(got[1] - H * 0.06)) / canh_dai * 100
        phep("G1 logo studio đè tấm ghép: tâm ≤ 0,5%", lech <= 0.5, f"lệch {lech:.4f}%")


def g2_vien_khotolon(tmp: Path, spec: dict) -> None:
    W, H = spec["W"], spec["H"]
    print(f"— G2: viền ô collage @{W}×{H} — file phải theo cách hiểu của PREVIEW (bài h4) —")
    src = np.full((600, 800, 3), 255, np.uint8)
    src[200:400, 300:500] = (0, 0, 255)
    sp = tmp / "g2_nguon.png"
    cv2.imwrite(str(sp), src)
    r = render_file({"collage": {"w": W, "h": H,
                                 "background": {"type": "color", "color": "#101010"},
                                 "gutter": spec["gutter"], "radius": 0,
                                 "border": {"width": spec["borderPct"], "color": "#ffffff"},
                                 "quality": "canvas",
                                 "cells": [{"path": str(sp), "params": {}, "rect": spec["rect"],
                                            "shape": "rect", "fit": "cover",
                                            "offset": {"x": 0.0, "y": 0.0}, "zoom": 1.0}]},
                     "outName": "g2"},
                    {"outputDir": str(tmp), "format": "png", "suffix": "_t", "design": False})
    img = cv2.imread(r["output"], cv2.IMREAD_COLOR)
    dist = np.abs(img.astype(np.int32) - np.array((0, 0, 255), np.int32)).sum(axis=2)
    ys, xs = np.nonzero(dist < 40)
    if len(xs) == 0:
        phep("G2 viền: vuông đỏ khớp cỡ preview", False, "KHÔNG THẤY vuông đỏ")
        return
    do_w = int(xs.max()) - int(xs.min()) + 1
    do_h = int(ys.max()) - int(ys.min()) + 1
    b = min(W, H) * spec["borderPct"] / 100.0
    cw, ch = spec["box"]["w"], spec["box"]["h"]
    muon = 200.0 * max((cw - 2 * b) / 800.0, (ch - 2 * b) / 600.0)
    lech = max(abs(do_w - muon), abs(do_h - muon))
    # dung sai: 0,1% cạnh dài (làm tròn + AA mép), tối thiểu 3 px như h4
    phep("G2 viền: cạnh vuông đỏ khớp công thức preview (ảnh trong hộp đã lùi viền)",
         lech <= max(3.0, max(W, H) * 0.001),
         f"đo {do_w}×{do_h} · preview nói {muon:.1f} · lệch {lech:.1f}px")


# ════════════════════════════════════════════════════════════════════════════════════════════

def lay_dump() -> dict:
    """Dump TS: ưu tiên argv; không có thì tự đổ bằng chính script gate (KHÔNG đạt rỗng)."""
    if len(sys.argv) > 1:
        return json.loads(Path(sys.argv[1]).read_text())
    duong = Path(tempfile.mkdtemp(prefix="khotolon_")) / "dump.json"
    lenh = ["npx", "tsx", "scripts/retouch/check-khotolon.ts", "--dump-only", str(duong)]
    r = subprocess.run(lenh, cwd=ROOT / "app", capture_output=True, text=True)
    if r.returncode != 0 or not duong.exists():
        print("✗ Không đổ được số TS (cellRect/tileImageRect).")
        print("  Chạy qua gate: cd app && npm run check:khotolon")
        print(r.stdout[-2000:], r.stderr[-2000:])
        sys.exit(2)
    return json.loads(duong.read_text())


def main() -> int:
    t0 = time.time()
    if not SRC.exists():
        print(f"✗ Thiếu ảnh demo 45 MP: {SRC}")
        return 2
    dump = lay_dump()
    tmp = Path(tempfile.mkdtemp(prefix="khotolon_render_"))

    e1_reshape_preview_khop_export(tmp)
    e2_crop_xoay(tmp)
    e3_design_du_bo(tmp)

    print("— C1: blank canvas 6000×8000 = 48 MP, lớp 3000×4000 (co giãn 2×) —")
    canvas_chung(tmp, "C1", 6000, 8000, 3000, 4000, "#204060", (0x60, 0x40, 0x20), True)
    print("— C2: blank canvas 4400×4000 = 17,6 MP (khổ vừa, CỐ Ý vượt trần filter cũ 17 MP) —")
    canvas_chung(tmp, "C2", 4400, 4000, 4400, 4000, "#103050", (0x50, 0x30, 0x10), False)

    g1_collage_khotolon(tmp, dump["g1"])
    g2_vien_khotolon(tmp, dump["g2"])

    if SO_PHEP == 0:
        print("✗ 0 phép thử — chính gate hỏng.")
        return 1
    print(f"PY_KETQUA phep={SO_PHEP} hong={SO_HONG} giay={time.time() - t0:.1f}")
    return 0 if SO_HONG == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
