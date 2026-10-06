#!/usr/bin/env python3
"""
LỚP 6 «VÁ VIỀN» — GIÁM KHẢO của bản vá đã nối vào engine (`reshape.warp`).

Bài toán (trinh sát 02/08; khối «VIỀN LỚP 6» của `retouch/reshape.py`): warp ngược không hở lỗ —
thu mặt mạnh làm dải NỀN/TÓC/CỔ sát viền bị KÉO GIÃN theo vào chỗ mặt vừa rút đi.

Phiên bản đầu của file này là PROTOTYPE tự ghép hai lớp ngoài engine (số đạt: nền động
1.36 → 0.38 · 1.69 → 0.87 /255, lõi mặt 0.01–0.02). Bản vá nay đã nằm TRONG `reshape.warp`
(khối «LỚP 6 “VÁ VIỀN”»), nên file này đổi vai: đo chính engine, TRƯỚC/SAU trong cùng một
tiến trình bằng công tắc kỹ thuật `reshape.VIEN_LOP6_BAT` (không phải núm người dùng).

Ba con số phải trả lời — cùng thước với phiên prototype để so được với sổ cũ:
    A. nền có đứng yên không   — mean|Δ| so ảnh gốc trên pixel NỀN THẬT (ngoài viền cũ +8px),
                                 CHỈ đo trong vùng trường warp dịch (ngoài đó hai bản đều bằng
                                 ảnh gốc, so là pha loãng thước)
    B. có phá mặt không        — mean|Δ| SAU vs TRƯỚC trong lõi mặt (phải ≈ 0)
    C. nhìn tận mắt            — lưu crop vùng hàm: gốc · trước · sau

Chạy:  engine/.venv/bin/python bench/vien_lop6.py [--photos 3]
       engine/.venv/bin/python bench/vien_lop6.py --doi-chieu-kho 4000
           ← đối chiếu preview 1600 vs «export» (cạnh dài N; 0 = khổ gốc thật) trên cùng ảnh
             cùng params: RỦI RO SỐ 1 của bản vá là dải vá phải NHẤT QUÁN giữa hai khổ.
Ảnh crop rơi vào <thư mục tạm>/sky-vien-lop6/ (env VIEN_OUT ghi đè).
"""
from __future__ import annotations

import argparse
import os
import sys
import tempfile
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))

import cv2                                   # noqa: E402
import numpy as np                           # noqa: E402
from retouch import pipeline, reshape        # noqa: E402
from retouch.params import preset_for        # noqa: E402

PHOTOS = ["BCPP_09072026_L1_12.JPG", "BCPP_16062026_L1_11.JPG", "BCPP_24062026_L1 - 22.JPG",
          "BCPP_03062026_L3_8.JPG", "demo_train_7.JPG"]
DIR = ENGINE.parent / "Demo" / "Ảnh Raw demo"
OUT = Path(os.environ.get("VIEN_OUT") or Path(tempfile.gettempdir()) / "sky-vien-lop6")

#: Thu mặt MẠNH TAY — đúng kịch bản lời phàn nàn.
def _params():
    p = preset_for("female")
    p.reshape.jaw_l = p.reshape.jaw_r = -40.0
    p.reshape.v_shape_l = p.reshape.v_shape_r = -40.0
    p.reshape.face_l = p.reshape.face_r = -25.0
    return p


def _warp_ab(bgr, face, p, t, mc):
    """(trước, sau, giây_trước, giây_sau_ổn_định) — SAU đo ở khung THỨ HAI: khung đầu trả
    một lần segment + Telea cho cả phiên (như app thật), khung sau mới là giá mỗi lần kéo."""
    cu = reshape.VIEN_LOP6_BAT
    try:
        reshape.VIEN_LOP6_BAT = False
        t0 = time.perf_counter()
        truoc = reshape.warp(bgr, face, p.reshape, t, mc)
        s_truoc = time.perf_counter() - t0
        reshape.VIEN_LOP6_BAT = True
        sau = reshape.warp(bgr, face, p.reshape, t, mc)      # khung ấm cache phiên
        t0 = time.perf_counter()
        sau = reshape.warp(bgr, face, p.reshape, t, mc)
        s_sau = time.perf_counter() - t0
    finally:
        reshape.VIEN_LOP6_BAT = cu
    return truoc, sau, s_truoc, s_sau


def _thuoc(bgr, face, mc, p, t, shape):
    """Mask giám khảo — GIỮ NGUYÊN phép dựng của phiên prototype để số so được với sổ cũ."""
    h, w = shape
    a = reshape._vien_alpha(mc, (h, w))
    if a is None:
        return None, None, None
    mx, my, _ = reshape._grouped_protected_displacement(
        (h, w), face, reshape.normalize_params(p.reshape), t, mc)
    ix = np.arange(w, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    # Ngưỡng/kernel của thước theo TỈ LỆ khổ so với phiên gốc @1600 — để thước đo được cả
    # khổ export mà vẫn là CÙNG một thước ở 1600.
    k = max(h, w) / 1598.0
    zone = cv2.GaussianBlur((np.hypot(mx - ix, my - iy) > 0.3 * k).astype(np.float32),
                            (0, 0), 3.0 * k)
    ker = np.ones((max(3, int(round(9 * k)) | 1),) * 2, np.uint8)
    bg_true = (a < 0.15) & (zone > 0.2) & \
        (cv2.dilate((a > 0.35).astype(np.uint8), ker) == 0)
    ker31 = np.ones((max(3, int(round(31 * k)) | 1),) * 2, np.uint8)
    core = cv2.erode((a > 0.6).astype(np.uint8), ker31).astype(bool)
    return bg_true, core, zone


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--photos", type=int, default=3)
    ap.add_argument("--doi-chieu-kho", type=int, default=None, nargs="?", const=4000,
                    help="đối chiếu 1600 vs cạnh dài N trên ảnh đầu (0 = khổ gốc)")
    ns = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    p = _params()
    ok_all = True

    if ns.doi_chieu_kho is not None:
        return _doi_chieu_kho(p, ns.doi_chieu_kho, ns.photos)

    for name in PHOTOS[: ns.photos]:
        s = pipeline.session_for(DIR / name, 1600)
        bgr, face, mc = s.bgr, s.faces[0], s.reshape_caches[0]
        h, w = bgr.shape[:2]

        truoc, sau, s_truoc, s_sau = _warp_ab(bgr, face, p, s.t, mc)
        bg_true, core, _ = _thuoc(bgr, face, mc, p, s.t, (h, w))
        if bg_true is None:
            print(f"  {name[:14]}: không có segment — bỏ")
            continue
        if not bg_true.any():
            print(f"  {name[:14]}: vùng nền-trong-warp rỗng — xem crop bằng mắt")
            continue
        d_truoc = float(np.abs(truoc[bg_true] - bgr[bg_true]).mean()) * 255
        d_sau = float(np.abs(sau[bg_true] - bgr[bg_true]).mean()) * 255
        d_core = float(np.abs(sau[core] - truoc[core]).mean()) * 255

        ok = d_sau < d_truoc * 0.65 and d_core < 0.7
        ok_all &= ok
        print(f"  {'ĐẠT' if ok else 'XEM'}  {name[:14]}  nền|Δ| trước {d_truoc:5.2f}"
              f" → sau {d_sau:5.2f} /255 · lõi mặt|Δ| {d_core:4.2f}"
              f" · warp {s_truoc:.2f}s → {s_sau:.2f}s (khung ổn định)")

        oy, ox = face.oval[:, 1], face.oval[:, 0]
        y0, y1 = int(oy.max() - 0.35 * face.ipd), int(min(h, oy.max() + 0.55 * face.ipd))
        x0, x1 = int(max(0, ox.min() - 0.25 * face.ipd)), int(min(w, ox.max() + 0.25 * face.ipd))
        trio = np.hstack([bgr[y0:y1, x0:x1], truoc[y0:y1, x0:x1], sau[y0:y1, x0:x1]])
        cv2.imwrite(str(OUT / f"{name.split('_')[1]}_goc-truoc-sau.png"),
                    (np.clip(trio, 0, 1) * 255).astype(np.uint8))

    print(f"ảnh so sánh → {OUT}")
    return 0 if ok_all else 1


def _doi_chieu_kho(p, kho: int, so_anh: int = 3) -> int:
    """
    RỦI RO SỐ 1 đã ghi sổ: dải vá phải NHẤT QUÁN preview↔export. Cách đo: cùng ảnh cùng params,
    render ở 1600 và ở khổ lớn, thu khổ lớn VỀ 1600 rồi so trong vùng warp. Phần lệch do chính
    phép đổi khổ (nội suy, chi tiết JPEG) đo được ở cột TRƯỚC (công tắc tắt) — đó là SÀN sẵn có
    của engine; bản vá chỉ phải KHÔNG cơi thêm đáng kể lên sàn ấy, chứ hai Telea không bao giờ
    trùng bit.
    """
    ket = []
    for name in PHOTOS[:so_anh]:
        s16 = pipeline.session_for(DIR / name, 1600)
        sxx = pipeline.session_for(DIR / name, kho if kho > 0 else None)
        h16, w16 = s16.bgr.shape[:2]
        hx, wx = sxx.bgr.shape[:2]

        t16, s16_sau, *_ = _warp_ab(s16.bgr, s16.faces[0], p, s16.t, s16.reshape_caches[0])
        tx, sx_sau, *_ = _warp_ab(sxx.bgr, sxx.faces[0], p, sxx.t, sxx.reshape_caches[0])

        # Vùng chấm: quanh viền chủ thể TRONG vùng warp — đúng nơi bản vá đổi pixel.
        _, _, zone = _thuoc(s16.bgr, s16.faces[0], s16.reshape_caches[0], p, s16.t, (h16, w16))
        a16 = reshape._vien_alpha(s16.reshape_caches[0], (h16, w16))
        k = np.ones((17, 17), np.uint8)
        hard = (a16 > 0.35).astype(np.uint8)
        vien = (cv2.dilate(hard, k) != cv2.erode(hard, k)) & (zone > 0.2)
        if not vien.any():
            print(f"  {name[:14]}: vùng viền-trong-warp rỗng — bỏ")
            continue

        def _ve16(img):
            return cv2.resize(img, (w16, h16), interpolation=cv2.INTER_AREA)

        d_truoc = float(np.abs(_ve16(tx)[vien] - t16[vien]).mean()) * 255
        d_sau = float(np.abs(_ve16(sx_sau)[vien] - s16_sau[vien]).mean()) * 255
        ket.append((name, d_truoc, d_sau))
        print(f"  {name[:14]}  1600 vs {wx}x{hx} trên dải viền-trong-warp:"
              f"  lệch TRƯỚC (sàn engine) {d_truoc:5.2f} · lệch SAU {d_sau:5.2f} /255"
              f"  (cơi thêm {d_sau - d_truoc:+5.2f})")
    if not ket:
        return 1
    print("  → «cơi thêm» là phần lệch DO BẢN VÁ giữa hai khổ; số này để BÁO, không tự nhận đạt.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
