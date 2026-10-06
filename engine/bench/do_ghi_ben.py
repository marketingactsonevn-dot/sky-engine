#!/usr/bin/env python3
"""
BÀN ĐO GIÁ GHI BỀN — HM-KT-23 (24/09). Trả lời MỘT câu: ép đĩa (F_FULLFSYNC ruột + thư mục) tốn
bao nhiêu trên file xuất 45 MP, so với thời gian xuất một ảnh — và có phải gộp ép thư mục theo N
ảnh không (ngân sách của đặc tả: ≤ 3% thời gian lô).

    engine/.venv/bin/python bench/do_ghi_ben.py                 # vi mô + vĩ mô 4 ảnh
    engine/.venv/bin/python bench/do_ghi_ben.py --vi-mo-only
    engine/.venv/bin/python bench/do_ghi_ben.py --dir /Volumes/USB/tmp   # đo trên ổ khác

VI MÔ — payload THẬT (ảnh BCPP 44,8 MP mã hoá đúng bộ tham số xuất: JPEG q95 4:4:4 · PNG nén 4 ·
TIFF 16-bit LZW), ba nhánh chạy XEN KẼ từng lượt để nhiễu máy chia đều:
    cu       open/write/close + os.replace                    (đường trước 24/09)
    ruot     + ép ruột trước đổi tên                           (không ép thư mục)
    moi      `ghi_ben` — ép ruột + đổi tên + ép thư mục         (đường hiện hành)
VĨ MÔ — `render_file` thật (preset của bench/xuat_lo.py), hai nhánh xen kẽ ABBA trên cùng ảnh:
    cu = `ghi_ben.ep_xuong_dia` thay bằng hàm rỗng (đúng đường mới trừ đúng hai lần ép), moi = thật.
File ghi vào thư mục tạm rồi xoá.
"""
from __future__ import annotations

import argparse
import os
import shutil
import statistics
import sys
import tempfile
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))

import cv2  # noqa: E402

from retouch import core, ghi_ben as gb, pipeline  # noqa: E402

DIR = ENGINE.parent / "Demo" / "Ảnh Raw demo"
PHOTOS = ["BCPP_09072026_L1_12.JPG", "BCPP_16062026_L1_11.JPG",
          "BCPP_24062026_L1 - 22.JPG", "BCPP_03062026_L3_8.JPG"]
PARAMS = {
    "color": {"temperature": 8.0, "exposure": 0.15, "contrast": 12.0,
              "highlights": -22.0, "shadows": 18.0, "vibrance": 14.0, "clarity": 8.0},
    "skin": {"freq_sep": 45.0, "texture": 15.0},
    "blemish": {"blemish_amount": 55.0},
    "reshape": {"v_shape_l": 15.0, "v_shape_r": 15.0, "jaw_l": -20.0, "jaw_r": -20.0},
}


def _cu(dst: Path, b: bytes) -> None:
    part = dst.with_name(dst.name + ".part")
    part.write_bytes(b)
    os.replace(part, dst)


def _ruot(dst: Path, b: bytes) -> None:
    part = dst.with_name(dst.name + ".part")
    with open(part, "wb") as f:
        f.write(b)
        f.flush()
        gb.ep_xuong_dia(f.fileno())
    os.replace(part, dst)


def _moi(dst: Path, b: bytes) -> None:
    gb.ghi_ben(dst, b)


def vi_mo(thu_muc: Path, lan: int) -> None:
    img = core.imread(DIR / PHOTOS[0])
    payloads = {
        "JPEG q95 4:4:4": cv2.imencode(".jpg", img, pipeline._params_ghi("jpg", {}))[1].tobytes(),
        "PNG nén 4": cv2.imencode(".png", img, pipeline._params_ghi("png", {}))[1].tobytes(),
        "TIFF 16-bit LZW": cv2.imencode(".tif", pipeline.to_u16(core.to_float(img)),
                                        pipeline._params_ghi("tif", {}))[1].tobytes(),
    }
    nhanh = {"cu": _cu, "ruot": _ruot, "moi": _moi}
    print(f"\n== VI MÔ · {thu_muc} · {lan} lượt/nhánh (+1 lượt nguội), xen kẽ ==")
    print(f"  {'payload':18s} {'MB':>7s}   " + "   ".join(f"{k:>18s}" for k in nhanh)
          + "   Δ(moi−cu) trung vị")
    for ten, b in payloads.items():
        t: dict[str, list[float]] = {k: [] for k in nhanh}
        for i in range(lan + 1):
            for k, fn in nhanh.items():
                dst = thu_muc / f"vm-{k}.bin"
                t0 = time.perf_counter()
                fn(dst, b)
                dt = (time.perf_counter() - t0) * 1000
                if i:
                    t[k].append(dt)
                dst.unlink()
        cot = []
        for k in nhanh:
            v = sorted(t[k])
            cot.append(f"{statistics.median(v):7.1f} (max {v[-1]:6.1f})")
        d = statistics.median(t["moi"]) - statistics.median(t["cu"])
        print(f"  {ten:18s} {len(b) / 1e6:7.1f}   " + "   ".join(cot) + f"   {d:+7.1f} ms")


def vi_mo_lo(thu_muc: Path, n: int) -> None:
    """Lô n file JPEG nhỏ vào CÙNG một thư mục — trần trên của phần ép thư mục mỗi file."""
    b = os.urandom(6_500_000)
    for ten, fn in (("cu", _cu), ("ruot", _ruot), ("moi", _moi)):
        t0 = time.perf_counter()
        for i in range(n):
            fn(thu_muc / f"lo-{ten}-{i:03d}.jpg", b)
        dt = (time.perf_counter() - t0) * 1000
        for p in thu_muc.glob(f"lo-{ten}-*.jpg"):
            p.unlink()
        print(f"  lô {n} × 6,5 MB · {ten:5s}: {dt:8.0f} ms ({dt / n:6.1f} ms/file)")


def vi_mo_render(thu_muc: Path, so_anh: int) -> None:
    that = gb.ep_xuong_dia
    rong = lambda fd: None  # noqa: E731
    thoi: dict[str, list[float]] = {"cu": [], "moi": []}
    print(f"\n== VĨ MÔ · render_file JPEG khổ gốc · {so_anh} ảnh × ABBA ==")
    try:
        for name in PHOTOS[:so_anh]:
            for k in ("cu", "moi", "moi", "cu"):
                gb.ep_xuong_dia = rong if k == "cu" else that
                d = thu_muc / f"vm-{k}"
                t0 = time.perf_counter()
                r = pipeline.render_file({"path": str(DIR / name), "params": PARAMS},
                                         {"outputDir": str(d)})
                thoi[k].append(time.perf_counter() - t0)
                Path(r["output"]).unlink()
            print(f"  {name[:26]:28s} cu {thoi['cu'][-2]:5.2f}/{thoi['cu'][-1]:5.2f} s · "
                  f"moi {thoi['moi'][-2]:5.2f}/{thoi['moi'][-1]:5.2f} s")
    finally:
        gb.ep_xuong_dia = that
    tc, tm = sum(thoi["cu"]), sum(thoi["moi"])
    print(f"  TỔNG cu {tc:.1f} s · moi {tm:.1f} s · lệch {100 * (tm - tc) / tc:+.2f}% "
          f"(trung vị/ảnh cu {statistics.median(thoi['cu']):.2f} s · moi "
          f"{statistics.median(thoi['moi']):.2f} s)")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=None, help="thư mục đo (mặc định: thư mục tạm)")
    ap.add_argument("--lan", type=int, default=9)
    ap.add_argument("--anh", type=int, default=4)
    ap.add_argument("--vi-mo-only", action="store_true")
    ns = ap.parse_args()
    goc = Path(tempfile.mkdtemp(prefix="do_ghi_ben_", dir=ns.dir))
    try:
        vi_mo(goc, ns.lan)
        vi_mo_lo(goc, 40)
        if not ns.vi_mo_only:
            vi_mo_render(goc, ns.anh)
    finally:
        shutil.rmtree(goc, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
