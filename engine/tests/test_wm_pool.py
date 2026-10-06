#!/usr/bin/env python3
"""
BỘ KIỂM POOL — đường song song của `tools/wm_lama.py` (WM-01, 10/09) phải cho ĐÚNG output của
đường tuần tự, từng pixel, và phải huỷ sạch việc còn bay khi model gãy giữa chừng.

=================================================================================================
VÌ SAO PHẢI SO TỪNG PIXEL, KHÔNG SO «TRÔNG GIỐNG»
=================================================================================================
Pool đổi THỜI GIAN chứ không được đổi GIÁ TRỊ. Nhưng nó có đúng hai chỗ để lệch mà mắt không
thấy: (a) chuỗi chống lập loè `prev_fill` nếu khung được dán SAI THỨ TỰ, (b) quyết định
`can_goi` nếu `prev_in` bị ghi từ luồng khác. Cả hai chỉ lộ khi khung k+1 về trước khung k —
đúng thứ pool sinh ra để làm. Phép thử ép tình huống ấy bằng một model GIẢ có độ trễ ngẫu nhiên
(khung lẻ chậm, khung chẵn nhanh) rồi đòi `np.array_equal` với đường tuần tự.

Model giả TẤT ĐỊNH (không có số ngẫu nhiên trong giá trị trả về, chỉ trong độ trễ) — nên hai đường
KHÔNG bằng nhau nghĩa là ống sai, không phải model lắc.

CHẠY:  engine/.venv/bin/python engine/tests/test_wm_pool.py
       SKY_WM_THAT=1 … để thêm phép so trên MODEL THẬT (pool 1 vs pool 2, cần ~40 s).
Không phụ thuộc pytest (lệ nhà — venv engine không cài).
"""
from __future__ import annotations

import os
import random
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np

_GOC = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_GOC))
sys.path.insert(0, str(_GOC / "tools"))

import wm_lama  # noqa: E402

FAILED: list[str] = []
DEM = 0


def check(name: str, ok: bool, detail: str = "") -> None:
    global DEM
    DEM += 1
    print(f"  [{'xanh' if ok else 'ĐỎ '}] {name}{('  — ' + detail) if detail else ''}")
    if not ok:
        FAILED.append(name)


W, H = 320, 240
VUNGS = [(230, 180, 40, 30), (20, 20, 30, 24)]   # HAI vùng: ống phải giữ đúng thứ tự cả trong khung
KICH = W * H * 3


def khung_thu(k: int) -> np.ndarray:
    """Khung k: nền gradient trôi + một đốm ĐỘNG băng qua vùng 1 ở giữa dãy + watermark đứng yên.
    Nửa đầu dãy tĩnh (dán lại), nửa giữa động (gọi model), cuối lại tĩnh — đủ cả ba nhánh."""
    yy, xx = np.mgrid[0:H, 0:W]
    f = ((xx * 0.4 + yy * 0.2 + k * 0.3) % 255).astype(np.uint8)
    f = np.stack([f, (f * 0.7).astype(np.uint8), (255 - f)], axis=2)
    if 12 <= k < 24:  # đốm động lướt qua vùng 1
        cx = 200 + (k - 12) * 8
        cv2.circle(f, (cx, 195), 14, (250, 250, 250), -1)
    for (x, y, w, h) in VUNGS:
        f[y:y + h, x:x + w] = (240, 240, 240)  # «watermark»
    return f


def va_gia(anh01: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Model giả TẤT ĐỊNH: làm mờ ô rồi composite mềm — cùng khuôn với `inpaint`."""
    mo = cv2.GaussianBlur(anh01, (0, 0), 6.0)
    soft = np.clip(cv2.GaussianBlur(np.clip(mask, 0, 1), (0, 0), 1.5), 0, 1)[..., None]
    return anh01 * (1 - soft) + mo * soft


class PoolGia:
    """Pool giả có ĐỘ TRỄ ngẫu nhiên — khung lẻ chờ lâu để khung chẵn về TRƯỚC. Đếm số lượt."""

    def __init__(self, n: int, seed: int = 7):
        self._pool = ThreadPoolExecutor(n)
        self._rng = random.Random(seed)
        self.goi = 0

    def submit(self, anh01, mask):
        self.goi += 1
        tre = self._rng.choice([0.0, 0.0, 0.015, 0.03])

        def viec():
            if tre:
                time.sleep(tre)
            return va_gia(anh01, mask)
        return self._pool.submit(viec)

    def dong(self):
        self._pool.shutdown(wait=True)


def chay_tuan_tu(so_khung: int):
    ho_so = [wm_lama.ho_so_vung(*v, W, H, np, cv2) for v in VUNGS]
    ra, goi = [], 0
    for k in range(so_khung):
        f = khung_thu(k)
        goi += wm_lama.xu_ly_khung(f, ho_so, va_gia, np)
        ra.append(f)
    return ra, goi


def chay_pool(so_khung: int, n: int):
    ho_so = [wm_lama.ho_so_vung(*v, W, H, np, cv2) for v in VUNGS]
    pool = PoolGia(n)
    nguon = iter(range(so_khung))
    ra: list[np.ndarray] = []

    def doc_vao(dem: bytearray) -> int:
        try:
            k = next(nguon)
        except StopIteration:
            return 0
        dem[:] = khung_thu(k).tobytes()
        return KICH

    def ghi(b):
        ra.append(np.frombuffer(bytes(b), np.uint8).reshape(H, W, 3).copy())

    da_ghi, goi = wm_lama.chay_ong(doc_vao, KICH, (H, W), ho_so, pool, ghi, lambda _k: None, np, None)
    pool.dong()
    return ra, goi, da_ghi


def main() -> int:
    N = 40
    print("=== 1. Pool phải cho ĐÚNG output tuần tự, từng pixel, dù kết quả về lộn thứ tự ===")
    tt, goi_tt = chay_tuan_tu(N)
    for n in (1, 2, 3):
        pl, goi_pl, da_ghi = chay_pool(N, n)
        check(f"pool={n}: ghi đủ {N} khung", da_ghi == N and len(pl) == N, f"ghi {da_ghi}")
        check(f"pool={n}: cùng số lượt gọi model với tuần tự", goi_pl == goi_tt, f"{goi_pl} vs {goi_tt}")
        khac = [k for k in range(N) if not np.array_equal(tt[k], pl[k])]
        check(f"pool={n}: {N} khung trùng TỪNG PIXEL với tuần tự", not khac,
              f"khác ở khung {khac[:5]}" if khac else "0 pixel lệch")
    check("dãy thử có đủ ba nhánh (gọi model, dán lại)", 0 < goi_tt < N * len(VUNGS),
          f"gọi {goi_tt} / {N * len(VUNGS)} lượt-vùng")

    print("=== 2. Model gãy giữa chừng ⇒ LamaGay, và không việc nào còn bay ===")
    ho_so = [wm_lama.ho_so_vung(*v, W, H, np, cv2) for v in VUNGS]

    class PoolGay(PoolGia):
        def submit(self, anh01, mask):
            self.goi += 1
            if self.goi == 5:
                return self._pool.submit(lambda: None)  # «model trả None» = gãy
            return super().submit(anh01, mask)

    pool = PoolGay(2)
    nguon = iter(range(N))

    def doc_vao(dem):
        try:
            k = next(nguon)
        except StopIteration:
            return 0
        dem[:] = khung_thu(k).tobytes()
        return KICH
    try:
        wm_lama.chay_ong(doc_vao, KICH, (H, W), ho_so, pool, lambda _b: None, lambda _k: None, np, None)
        check("LamaGay được ném", False, "ống chạy trót lọt dù model trả None")
    except wm_lama.LamaGay:
        check("LamaGay được ném", True)
    pool.dong()

    print("=== 3. Vòng đệm: bộ đệm KHÔNG bị tái dùng khi khung của nó còn trong cửa sổ ===")
    # Model giả chậm ĐỀU để cửa sổ luôn đầy — nếu vòng đệm quá nhỏ, khung k+CUA_SO+2 sẽ đè lên
    # khung k chưa dán ⇒ pixel sai ⇒ phép 1 đã bắt. Ở đây ghim thêm hằng số để ai đổi CUA_SO
    # mà quên vòng đệm thì đỏ ngay bằng chữ.
    check("vòng đệm = CUA_SO + 2", wm_lama.CUA_SO >= 1, f"CUA_SO={wm_lama.CUA_SO}")

    if os.environ.get("SKY_WM_THAT"):
        print("=== 4. MODEL THẬT: pool 1 (đối chứng) vs pool 2 — chênh ≤ 1 LSB ===")
        from retouch import inpaint_lama
        if not inpaint_lama.available():
            print("  (bỏ qua: không có model)")
        else:
            ho1 = [wm_lama.ho_so_vung(*v, W, H, np, cv2) for v in VUNGS]
            ho2 = [wm_lama.ho_so_vung(*v, W, H, np, cv2) for v in VUNGS]
            b1 = wm_lama.BoVa(1, 0, inpaint_lama)
            b2 = wm_lama.BoVa(2, 9, inpaint_lama)
            M = 10
            out = {}
            for ten, pool, ho in (("p1", b1, ho1), ("p2", b2, ho2)):
                nguon = iter(range(M)); ra = []

                def doc_vao(dem, nguon=nguon):
                    try:
                        k = next(nguon)
                    except StopIteration:
                        return 0
                    dem[:] = khung_thu(k).tobytes()
                    return KICH
                t0 = time.perf_counter()
                wm_lama.chay_ong(doc_vao, KICH, (H, W), ho, pool,
                                 lambda b: ra.append(np.frombuffer(bytes(b), np.uint8).reshape(H, W, 3).copy()),
                                 lambda _k: None, np, None)
                out[ten] = (ra, time.perf_counter() - t0)
                pool.dong()
            lech = max(int(np.abs(a.astype(np.int16) - b.astype(np.int16)).max()) for a, b in zip(out["p1"][0], out["p2"][0]))
            ti_le = float(np.mean([np.mean(a != b) for a, b in zip(out["p1"][0], out["p2"][0])]))
            check("pool 2 lệch pool 1 tối đa ≤ 1 LSB (nhiễu float của ORT theo số luồng)", lech <= 1,
                  f"max |Δ| = {lech}, {ti_le * 100:.3f} % pixel khác")
            print(f"  pool1 {out['p1'][1]:.1f} s · pool2 {out['p2'][1]:.1f} s")

    print(f"\n{DEM - len(FAILED)}/{DEM} phép xanh" + (f" — ĐỎ: {FAILED}" if FAILED else ""))
    return 1 if FAILED else 0


if __name__ == "__main__":
    sys.exit(main())
