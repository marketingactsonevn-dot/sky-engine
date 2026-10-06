#!/usr/bin/env python3
"""
BÀN ĐO HAIR-01 — HÀNH VI của cổng `strayhair.strand_gate` ở khổ xem 1600 (lane HAIR, 19/09).

Đổi mô hình lấy mẫu của cổng thì phải chứng minh cổng vẫn làm ĐÚNG việc cũ, không chỉ «khớp
khổ hơn». Bốn con số đã chốt 18/09 (docs/WS-RETOUCH-ANH.md §7.3, HAIR-01), đo lại ở đây trên cùng cây:

  1. KHỐI — `demo_train_49` @1600, nét 0,30 IPD (bộ kiểm) VÀ nét cỡ mặc định 5 % cạnh dài ở
     canonical (0, −1,05) → +0,80 IPD: số pixel đổi trong vòng cọ · đỉnh /255 (18/09: không
     cổng 46 008 · 232,3; có cổng 8 763 · 113,8 — script 18/09 không lưu, nên hai cỡ nét ở đây
     là hai cách dựng lại) và đỉnh NGOÀI vòng cọ (18/09: 0,0/255).
  2. GIỮ SỢI — `BCPP_03062026_L3_8` @1600: mỗi sợi detector ĐÃ bắt (thành phần ≥ 40 px của mask
     mảnh cắt > 0,35), một nét 0,20 IPD đặt lên sợi ⇒ tỉ lệ pixel sợi mà vùng qua cổng còn giữ
     (18/09: ~57 %).
  3. CHÂN MÀY — `BCPP_03062026_L3_8` @1600, bốn nét 0,10 IPD dọc chân mày: pixel đổi trong hình
     bao mắt+mày (18/09: 0 px, đỉnh 0,0).
  4. TRÁN — cùng ảnh, nét 0,18 IPD ở canonical (0, −0,70): pixel đổi trong vòng cọ, có/không cổng.

Dựng khổ bằng CHÍNH lớp `_Canh` của `tests/test_hair_mask_edit.py` — cùng cách nạp ảnh, dò mặt,
cắt hộp mà bộ kiểm dùng, để số ở đây và số trong bộ kiểm là một thước.

Chạy (NẶNG — nhiều lượt `pipeline.apply`, đi qua khoá `nang.sh`):
    cd engine && .venv/bin/python bench/do_cong_soi_hanh_vi.py --out <file.json>
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "tests"))

from retouch import localmask, pipeline, strayhair  # noqa: E402
import test_hair_mask_edit as T  # noqa: E402

RAW = HERE.parent / "Demo" / "Ảnh Raw demo"


def _khac(a, b, sel):
    d = np.abs(a - b).max(axis=2)[sel]
    return int((d > 0).sum()), round(float(d.max(initial=0.0)) * 255.0, 2)


class _KhongCong:
    """Bản KHÔNG cổng — đúng cách bộ kiểm dựng đối chứng."""

    def __enter__(self):
        self.goc = strayhair.user_edits
        strayhair.user_edits = (lambda shape, local, ipd, bgr, faces=None, **kw:
                                localmask.build_cleanup(shape, local))

    def __exit__(self, *e):
        strayhair.user_edits = self.goc


def khoi(c, r_ipd: float = 0.30) -> dict:
    xy = c.face.from_canonical(np.array([[0.0, -1.05]], np.float32))[0]
    xy = (float(xy[0]), float(xy[1]))
    them = [c.net(xy, r_ipd, den=(xy[0] + 0.8 * c.face.ipd, xy[1]))]
    vung = c.vung(them) > 0.5
    ngoai = cv2.dilate((c.vung(them) > 0).astype(np.uint8), np.ones((25, 25), np.uint8)) == 0
    khong = c.chay()
    co = c.chay(them)
    with _KhongCong():
        cu = c.chay(them)
    return {"vong_co_px": int(vung.sum()),
            "khong_cong_px_dinh": _khac(cu, khong, vung), "co_cong_px_dinh": _khac(co, khong, vung),
            "ngoai_vong_co_cong": _khac(co, khong, ngoai), "ngoai_vong_khong_cong": _khac(cu, khong, ngoai),
            "cong_px_0.08": int((c.vung_cong(them) > 0.08).sum()),
            "cong_px_0.5": int((c.vung_cong(them) > 0.5).sum())}


def giu_soi(c) -> dict:
    m = np.zeros((c.h, c.w), np.float32)
    m[c.box] = c.stray
    n, lab, stats, _ = cv2.connectedComponentsWithStats((m > 0.35).astype(np.uint8), 8)
    rows = []
    tong = {"px": 0, "giu_0.08": 0, "giu_0.5": 0}
    for k in range(1, n):
        if stats[k, cv2.CC_STAT_AREA] < 40:
            continue
        ys, xs = np.nonzero(lab == k)
        cx, cy = float(xs.mean()), float(ys.mean())
        j = int(np.argmin((xs - cx) ** 2 + (ys - cy) ** 2))
        net = [c.net((float(xs[j]), float(ys[j])), 0.20)]
        g = c.vung_cong(net)
        soi = lab == k
        r = {"px": int(soi.sum()), "giu_0.08": int((g[soi] > 0.08).sum()),
             "giu_0.5": int((g[soi] > 0.5).sum())}
        rows.append(r)
        for key in tong:
            tong[key] += r[key]
    return {"so_soi": len(rows), "tong": tong,
            "giu_%_0.08": round(100.0 * tong["giu_0.08"] / max(tong["px"], 1), 2),
            "giu_%_0.5": round(100.0 * tong["giu_0.5"] / max(tong["px"], 1), 2),
            "tung_soi": rows}


def chan_may(c) -> dict:
    hull = strayhair._feature_exclusion(
        c.face, (slice(0, c.h), slice(0, c.w)), (c.h, c.w), (c.h, c.w), (0.0, 0.0, 0.0))
    nets = []
    for y in (-0.30, -0.34, -0.38, -0.42):
        xy = c.face.from_canonical(np.array([[0.0, y]], np.float32))[0]
        nets.append(c.net((float(xy[0]), float(xy[1])), 0.10,
                          den=(float(xy[0]) + 0.55 * c.face.ipd, float(xy[1]))))
    khong = c.chay()
    co = c.chay(nets)
    goc = strayhair.user_edits
    try:
        strayhair.user_edits = (lambda shape, local, ipd, bgr, faces=None, **kw:
                                goc(shape, local, ipd, bgr, None, **kw))
        cu = c.chay(nets)
    finally:
        strayhair.user_edits = goc
    return {"hull_px": int(hull.sum()), "co_vung_cam": _khac(co, khong, hull),
            "khong_vung_cam": _khac(cu, khong, hull),
            "cong_px_0.08_trong_hull": int((c.vung_cong(nets)[hull] > 0.08).sum())}


def tran(c) -> dict:
    xy = c.face.from_canonical(np.array([[0.0, -0.70]], np.float32))[0]
    them = [c.net((float(xy[0]), float(xy[1])), 0.18,
                  den=(float(xy[0]) + 0.55 * c.face.ipd, float(xy[1])))]
    vung = c.vung(them) > 0.0
    ngoai = cv2.dilate(vung.astype(np.uint8), np.ones((25, 25), np.uint8)) == 0
    sua = c.chay()
    co = c.chay(them)
    with _KhongCong():
        cu = c.chay(them)
    return {"vong_co_px": int(vung.sum()), "khong_cong": _khac(cu, sua, vung),
            "co_cong": _khac(co, sua, vung), "ngoai_vong_co_cong": _khac(co, sua, ngoai),
            "cong_px_0.08": int((c.vung_cong(them) > 0.08).sum())}


def nap_ban_cu(path: str) -> None:
    """Thay `strand_gate`/`user_edits` bằng mã của BẢN CŨ (nguồn .py chép nguyên văn từ cây cũ)
    — để A/B trên CÙNG một cây, cùng bàn đo. Chỉ dùng cho đo đối chứng."""
    ns = dict(vars(strayhair))
    exec(compile(Path(path).read_text(encoding="utf-8"), path, "exec"), ns)
    strayhair.user_edits = ns["user_edits"]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--cu", default=None, help="đo BẢN CŨ: đường dẫn nguồn strand_gate+user_edits cũ")
    a = ap.parse_args()
    if a.cu:
        nap_ban_cu(a.cu)
    t0 = time.time()
    ket = {"ngay": time.strftime("%Y-%m-%d %H:%M"), "cay": str(HERE.parent)}
    d49 = T._Canh(RAW / "demo_train_49.JPG", float(pipeline.PREVIEW_MAX))
    ket["1_khoi_demo_train_49"] = khoi(d49)
    print(json.dumps(ket["1_khoi_demo_train_49"]), flush=True)
    # Cỡ cọ MẶC ĐỊNH của app = 5 % cạnh dài (docstring `test_to_len_da_tron_thi_cong_phan_biet_duoc`).
    r5 = 0.05 * max(d49.h, d49.w) / d49.face.ipd
    ket["1b_khoi_demo_train_49_co_5pct"] = khoi(d49, r5) | {"r_ipd": round(r5, 4)}
    print(json.dumps(ket["1b_khoi_demo_train_49_co_5pct"]), flush=True)
    del d49
    bc = T._Canh(RAW / "BCPP_03062026_L3_8.JPG", float(pipeline.PREVIEW_MAX))
    ket["2_giu_soi_BCPP"] = giu_soi(bc)
    print(json.dumps({k: v for k, v in ket["2_giu_soi_BCPP"].items() if k != "tung_soi"}), flush=True)
    ket["3_chan_may_BCPP"] = chan_may(bc)
    print(json.dumps(ket["3_chan_may_BCPP"]), flush=True)
    ket["4_tran_BCPP"] = tran(bc)
    print(json.dumps(ket["4_tran_BCPP"]), flush=True)
    ket["giay"] = round(time.time() - t0, 1)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(ket, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
