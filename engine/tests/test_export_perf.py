"""
Bộ kiểm ĐỢT HIỆU NĂNG LÚC XUẤT FILE — canh ba thứ dễ hỏng im lặng.

=================================================================================================
VÌ SAO FILE NÀY TỒN TẠI
=================================================================================================
Ba việc trong đợt này đều thuộc loại "làm cho nhanh hơn mà KHÔNG được đổi ảnh". Loại đó hỏng
không kêu: ảnh vẫn ra, vẫn đẹp, chỉ khác vài pixel so với thứ Đại ca vừa duyệt trên màn hình.
Nên mỗi món phải có một hàng ở đây, và mỗi hàng phải có ĐỐI CHỨNG — một ca bắt buộc ra 0 và một
ca bắt buộc KHÁC 0. Không có ca thứ hai thì "0 lệch" cũng có thể chỉ là phép so hỏng.

    1. core.poly_mask     nở đa giác trong hộp bao thay vì trên cả khung 44,8 MP
    2. core.proxy_size    khổ ảnh nháp phải CÙNG TỈ LỆ KHUNG với ảnh xuất ra
    3. core.thread_cap    trần luồng lúc khởi động engine

Chạy:  engine/.venv/bin/python tests/test_export_perf.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import core, masks  # noqa: E402

OK, BAD = "ĐẠT ", "HỎNG"


def _poly_old(shape, pts: np.ndarray, grow: float = 0.0) -> np.ndarray:
    """BẢN CŨ, chép nguyên văn từ `masks._poly` trước đợt sửa. Đây là mốc so."""
    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.round(pts).astype(np.int32)], 255)
    if grow > 0:
        k = int(max(1, grow)) | 1
        m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    return (m.astype(np.float32) / 255.0)


def _oval(cx, cy, rx, ry, n=140, rot=0.0) -> np.ndarray:
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    x = rx * np.cos(a)
    y = ry * np.sin(a)
    c, s = np.cos(rot), np.sin(rot)
    return np.stack([cx + x * c - y * s, cy + x * s + y * c], axis=1)


# =================================================================================================
# 1 · NỞ ĐA GIÁC — phải TRÙNG TỪNG PIXEL với bản cũ
# =================================================================================================
#
# Ca biên quan trọng nhất là ĐA GIÁC CHẠM MÉP KHUNG. Bản mới cắt về hộp bao rồi làm việc trong
# hộp; nếu hộp bị mép khung xén thì cách OpenCV coi "ngoài khung" phải giống hệt hai bên, nếu
# không thì đúng những ảnh chụp sát mặt — thứ Đại ca chụp nhiều nhất — sẽ lệch mà không ai thấy.

CASES = [
    ("mặt giữa khung, nở 427 (0.25 IPD ở ảnh 44,8 MP)", (900, 1400), _oval(700, 450, 260, 330), 427),
    ("mặt nhỏ, nở 61",                                  (900, 1400), _oval(400, 300, 70, 95), 61),
    ("KHÔNG nở (grow=0)",                               (900, 1400), _oval(700, 450, 260, 330), 0),
    ("grow<1 — bản cũ cũng không nở",                   (900, 1400), _oval(700, 450, 260, 330), 0.4),
    ("chạm mép TRÁI",                                   (900, 1400), _oval(30, 450, 260, 330), 201),
    ("chạm mép PHẢI",                                   (900, 1400), _oval(1380, 450, 260, 330), 201),
    ("chạm mép TRÊN",                                   (900, 1400), _oval(700, 10, 260, 330), 201),
    ("chạm mép DƯỚI",                                   (900, 1400), _oval(700, 890, 260, 330), 201),
    ("TRÀN hẳn ra ngoài khung bốn phía",                (400, 600), _oval(300, 200, 500, 400), 151),
    ("đa giác nghiêng 23°",                             (900, 1400), _oval(700, 450, 300, 180, rot=0.4), 331),
    ("đa giác lõm (hình chữ V)",                        (600, 800),
     np.array([[100., 100.], [700., 100.], [700., 500.], [560., 500.],
               [400., 220.], [240., 500.], [100., 500.]]), 121),
]


def check_poly() -> bool:
    print("\n1 · NỞ ĐA GIÁC — bản mới phải trùng TỪNG PIXEL với bản cũ")
    ok = True
    for name, shape, pts, grow in CASES:
        a = _poly_old(shape, pts, grow)
        b = core.poly_mask(shape, pts, grow)
        n = int((a != b).sum())
        ok &= (n == 0)
        print(f"  {OK if n == 0 else BAD} {name:52s} pixel lệch = {n}")

    # ĐỐI CHỨNG ÂM — phép so ở trên phải BẮT được một thay đổi thật. Không có hàng này thì một
    # `check` luôn báo 0 (ví dụ vì so nhầm mảng với chính nó) trông y hệt bộ kiểm khoẻ mạnh.
    shape, pts = (900, 1400), _oval(700, 450, 260, 330)
    d = int((_poly_old(shape, pts, 427) != core.poly_mask(shape, pts, 429)).sum())
    ok &= (d > 0)
    print(f"  {OK if d > 0 else BAD} ĐỐI CHỨNG ÂM: nở 427 vs 429 PHẢI khác           "
          f"pixel lệch = {d}")

    # Đường tắt "nở ở thang 1/4" đã được đề xuất: giữ lại đúng một phép đo để lần sau không ai
    # phải đo lại. Nó KHÔNG đạt lời hứa "dưới 1 pixel" — xem ghi chú trong `core.poly_mask`.
    s = 4
    h, w = shape
    small = np.zeros(((h + s - 1) // s, (w + s - 1) // s), np.uint8)
    cv2.fillPoly(small, [np.round(pts / s).astype(np.int32)], 255)
    k4 = int(max(1, 427 / s)) | 1
    small = cv2.dilate(small, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k4, k4)))
    up = cv2.resize(small, (small.shape[1] * s, small.shape[0] * s),
                    interpolation=cv2.INTER_NEAREST)[:h, :w].astype(np.float32) / 255.0
    ref = core.poly_mask(shape, pts, 427)
    diff = ref != up
    a8 = (ref > 0.5).astype(np.uint8)
    dist = np.maximum(cv2.distanceTransform(a8, cv2.DIST_L2, cv2.DIST_MASK_PRECISE),
                      cv2.distanceTransform(1 - a8, cv2.DIST_L2, cv2.DIST_MASK_PRECISE))
    shift = float(dist[diff].max()) if diff.any() else 0.0
    print(f"  ghi   thang 1/4 (ĐÃ BỎ): biên xê dịch tối đa {shift:.2f} px — quá 1 px, "
          f"nên không dùng")
    return ok


# =================================================================================================
# 2 · KHỔ ẢNH NHÁP — cùng tỉ lệ khung với ảnh xuất ra
# =================================================================================================
#
# `round()` hai trục độc lập làm ảnh nháp 900 px của khung 8192×5464 ra 900×600: tỉ lệ 1.5000
# thay vì 1.4993 của file gốc. Lệch 0.049%. Vô hình bằng mắt, nhưng nó có nghĩa là thứ Đại ca
# duyệt trên màn hình KHÔNG phải đúng thứ ra file — và không có phép thu tỉ lệ nào chữa được,
# vì không tồn tại MỘT con số tỉ lệ cho hai trục khác nhau.

def check_proxy() -> bool:
    print("\n2 · KHỔ ẢNH NHÁP — tỉ lệ khung phải khớp ảnh gốc")
    ok = True
    sizes = [(8192, 5464), (5464, 8192), (6000, 4000), (4032, 3024), (5000, 3333), (1999, 1181)]
    for W, H in sizes:
        for cap in (900, 1600):
            w, h = core.proxy_size(W, H, cap)
            err_new = abs(w / h - W / H) / (W / H) * 100
            # bản cũ: khoá cạnh dài đúng bằng `cap`, làm tròn từng trục
            sc = cap / max(W, H)
            w0, h0 = round(W * sc), round(H * sc)
            err_old = abs(w0 / h0 - W / H) / (W / H) * 100
            # Hai điều kiện, và điều kiện thứ hai mới là điều kiện thật: KHÔNG BAO GIỜ tệ hơn
            # bản cũ, và luôn dưới 0,015% — chặt hơn 3,3 lần con số 0,0488% đang có. Không đặt
            # ngưỡng thấp hơn được: khung 3:2 của máy 8192×5464 quy về 683/1024, và trong cửa
            # sổ 1% quanh 1600 px không tồn tại khổ nào khớp sát hơn 0,0137%.
            good = (err_new <= err_old + 1e-12) and max(w, h) <= cap and err_new < 0.015
            ok &= good
            print(f"  {OK if good else BAD} {W}×{H} @{cap}: {w0}×{h0} lệch {err_old:.4f}%"
                  f"  →  {w}×{h} lệch {err_new:.4f}%")

    # ĐỐI CHỨNG: ảnh đã nhỏ hơn trần thì KHÔNG được đụng vào.
    w, h = core.proxy_size(700, 500, 900)
    good = (w, h) == (700, 500)
    ok &= good
    print(f"  {OK if good else BAD} ảnh nhỏ hơn trần thì giữ nguyên: 700×500 → {w}×{h}")

    # ĐỐI CHỨNG ÂM: một khổ CỐ Ý sai tỉ lệ phải bị thước ở trên chấm là lệch.
    err = abs(600 / 900 - 5464 / 8192) / (5464 / 8192) * 100
    good = err > 0.04
    ok &= good
    print(f"  {OK if good else BAD} ĐỐI CHỨNG ÂM: 600×900 (bản cũ) đo được lệch {err:.4f}% "
          f"— thước có nhìn thấy")
    return ok


# =================================================================================================
# 3 · TRẦN LUỒNG
# =================================================================================================

def check_threads() -> bool:
    print("\n3 · TRẦN LUỒNG — engine không được giành hết CPU của chính nó")
    ok = True
    n = core.thread_cap()
    good = 1 <= n <= (core.os.cpu_count() or 4)
    ok &= good
    print(f"  {OK if good else BAD} trần mặc định = {n} luồng "
          f"(máy có {core.os.cpu_count()} nhân logic)")

    keep = core.os.environ.get("RETOUCH_THREADS")
    try:
        core.os.environ["RETOUCH_THREADS"] = "3"
        good = core.thread_cap() == 3
        ok &= good
        print(f"  {OK if good else BAD} RETOUCH_THREADS=3 ghi đè được → {core.thread_cap()}")
        core.os.environ["RETOUCH_THREADS"] = "linh tinh"
        good = core.thread_cap() == n
        ok &= good
        print(f"  {OK if good else BAD} giá trị rác thì lùi về mặc định → {core.thread_cap()}")
    finally:
        if keep is None:
            core.os.environ.pop("RETOUCH_THREADS", None)
        else:
            core.os.environ["RETOUCH_THREADS"] = keep

    # Trần KHÔNG được nhỏ hơn số dải `pmap` chia, nếu không thì mỗi lần kéo thanh trượt sẽ có
    # dải phải xếp hàng chờ — đúng thứ "chậm đi vì tối ưu" mà đợt này phải tránh.
    good = core.POOL._max_workers <= max(2, n)
    ok &= good
    print(f"  {OK if good else BAD} pool chia dải ({core.POOL._max_workers}) không vượt trần")
    return ok


def main() -> int:
    print(f"\nmáy: {core.os.cpu_count()} nhân logic · OpenCV {cv2.__version__} "
          f"· cv2.getNumThreads()={cv2.getNumThreads()}")
    ok = check_poly()
    ok &= check_proxy()
    ok &= check_threads()
    # `masks._poly` phải THẬT SỰ đi qua đường mới — không có hàng này thì `core.poly_mask` có
    # thể đúng hoàn hảo mà engine vẫn chạy bản cũ, đúng cái bẫy "file tồn tại ≠ có ai gọi".
    same = masks._poly((300, 400), _oval(200, 150, 80, 100), 61)
    ref = core.poly_mask((300, 400), _oval(200, 150, 80, 100), 61)
    good = np.array_equal(same, ref)
    ok &= good
    print(f"\n  {OK if good else BAD} masks._poly đi qua core.poly_mask")
    print("\n" + "=" * 78)
    print("ĐẠT HẾT" if ok else "CÓ MỤC HỎNG")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
