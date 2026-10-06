#!/usr/bin/env python3
"""
BÀN ĐO «ĐỈNH CHÁY BIẾN MẤT Ở 320 px» — phần ĐỊNH LƯỢNG mà phát hiện C13 còn nợ.

    engine/.venv/bin/python engine/bench/do_vung_chay.py
    engine/.venv/bin/python engine/bench/do_vung_chay.py --json <đường dẫn>

═══════════════════════════════════════════════════════════════════════════════════════════════
CÂU HỎI, VÀ VÌ SAO KHÔNG ĐƯỢC TRẢ LỜI BẰNG SUY LUẬN
═══════════════════════════════════════════════════════════════════════════════════════════════
`Histogram.tsx` vẽ từ ảnh xem trước đã THU NHỎ còn 320 px chiều ngang (`SAMPLE_WIDTH`). Phát
hiện C13 khai rằng một mảng loá nhỏ trên trán «chiếm quá ít pixel để nhô lên thành cột thấy
được» — nhưng phần định lượng thì bỏ trống, và người báo tự ghi là CHƯA ĐO ĐƯỢC.

Bàn đo này trả lời bằng số: đếm pixel ≥ 254 trên ảnh xem trước ĐẦY (1600 px, đúng tấm proxy
`POST /preview` trả về) rồi đếm lại sau khi thu về 320 px, trên cùng một ảnh.

CƠ CHẾ — phải nói ra, vì nó là lý do con số ra như nó ra: thu nhỏ là TRUNG BÌNH HOÁ. Một pixel
255 nằm cạnh bảy pixel 230 thì ô 320 px chứa cả tám sẽ mang giá trị ~233. Đỉnh không «mờ đi»,
nó BIẾN MẤT — histogram không có cách nào biết nó từng ở đó. Ngưỡng biến mất là kích thước hạt
nhân: 1600 → 320 là hệ số 5, tức mọi vùng cháy nhỏ hơn ~5×5 px của proxy gần như chắc chắn mất.

ĐỐI CHỨNG DƯƠNG (`--doichung`): dựng một ảnh xám phẳng có ĐÚNG MỘT đốm 255 bán kính r, quét r
từ 1 tới 16 px, in ra bán kính nhỏ nhất còn sống sót sau khi thu về 320. Bàn đo nào không mù
phải thấy đốm nhỏ chết và đốm lớn sống — nếu MỌI bán kính đều sống thì phép đếm đang sai, không
phải histogram đang đúng.

MÔ HÌNH THU NHỎ: `cv2.INTER_AREA` = trung bình hộp trên vùng nguồn, đúng phép mà canvas 2D của
trình duyệt dùng khi `drawImage` thu nhỏ nhiều lần (ở tỉ lệ 1/5 thì cả Skia lẫn CoreGraphics đều
lọc hộp/tam giác). Đây là MÔ HÌNH, không phải chính WKWebView — nên bàn đo cũng in ra con số của
phép thu `INTER_LINEAR` và `INTER_NEAREST` để thấy kết luận KHÔNG phụ thuộc vào lựa chọn ấy.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))

DIR = ENGINE.parent / "Demo" / "Ảnh Raw demo"

#: Ảnh thật, cùng bộ mà mọi bench khác dùng.
ANH = [
    "BCPP_09072026_L1_12.JPG",
    "BCPP_16062026_L1_11.JPG",
    "BCPP_24062026_L1 - 22.JPG",
    "BCPP_03062026_L3_8.JPG",
    "demo_train_1.JPG",
    "demo_train_12.JPG",
]

PROXY_W = 1600        # bề ngang tấm proxy `POST /preview` trả về
MAU_W = 320           # `Histogram.SAMPLE_WIDTH` hôm nay
NGUONG = 254          # «cháy»: 254 và 255 — đúng hai bin cuối của thang 256


def thu(img: np.ndarray, w: int, cach: int = cv2.INTER_AREA) -> np.ndarray:
    h = max(1, round(img.shape[0] * w / img.shape[1]))
    return cv2.resize(img, (w, h), interpolation=cach)


def dem_chay(img: np.ndarray) -> int:
    """Số pixel có ÍT NHẤT một kênh ≥ NGƯỠNG — đúng cách một lớp cảnh báo vùng cháy đánh dấu."""
    return int((img.max(axis=2) >= NGUONG).sum()) if img.ndim == 3 else int((img >= NGUONG).sum())


def ty_le(n: int, tong: int) -> float:
    return 100.0 * n / tong if tong else 0.0


def doi_chung() -> list[dict]:
    """Đốm cháy bán kính r trên nền xám 200 — bán kính nào sống sót qua 1600 → 320?"""
    ra = []
    for r in range(1, 17):
        nen = np.full((1067, PROXY_W, 3), 200, np.uint8)
        cv2.circle(nen, (PROXY_W // 2, 533), r, (255, 255, 255), -1)
        day = dem_chay(nen)
        nho = dem_chay(thu(nen, MAU_W))
        ra.append({"banKinh": r, "pxDay": day, "px320": nho, "song": nho > 0})
        print(f"  r={r:2d} px  → đầy {day:5d} px cháy · 320 px {nho:4d} px cháy  "
              f"{'SỐNG' if nho else '★ BIẾN MẤT'}")
    return ra


def quet_phoi_sang(proxy: np.ndarray, w_nho: int = MAU_W) -> dict:
    """
    KỊCH BẢN THẬT của C13: kéo Exposure lên cho tới khi trán bắt đầu cháy.

    Câu hỏi không phải «ảnh này có bao nhiêu pixel cháy» — ảnh chân dung nền trắng của kho vốn
    đã cháy 3…30 % ở tấm phông, và cột cuối histogram đã dựng đứng từ trước khi ai chạm slider.
    Câu hỏi là: KÉO THÊM BAO NHIÊU EV thì mẫu 320 px mới bắt đầu thấy, so với lúc ảnh ĐẦY đã
    thấy? Khoảng chênh ấy chính là phần Boss kéo quá tay mà màn hình không nói gì.

    Đo trên vùng ĐANG CÒN CHI TIẾT: mọi pixel < 250 ở EV 0. Cháy mới sinh ra trong vùng ấy mới
    là cháy MỚI; phông đã trắng sẵn thì kéo bao nhiêu cũng vẫn trắng và không nói lên điều gì.
    Nhân trong KHÔNG GIAN TUYẾN TÍNH (gamma 2.2) — đúng chỗ `color.exposure` của engine làm việc.
    """
    # LUT 256 mục thay vì phép float trên cả ảnh: phép nhân trong không gian tuyến tính là một
    # hàm ĐƠN ĐIỆU theo giá trị pixel, nên nó gói gọn vào một bảng tra. Trên ảnh 44,8 MP đó là
    # ~50 ms một bước thay vì vài giây — khác biệt giữa một bàn đo chạy được và một bàn đo
    # không ai chạy lần thứ hai.
    thang = np.arange(256, dtype=np.float32) / 255.0
    con_chi_tiet = proxy.max(axis=2) < 250
    ra = []
    for ev in [round(0.1 * i, 1) for i in range(0, 31)]:
        lut = np.clip((thang ** 2.2 * (2.0 ** ev)) ** (1 / 2.2), 0, 1)
        lut = (lut * 255.0 + 0.5).astype(np.uint8)
        u8 = cv2.LUT(proxy, lut)
        day = int(((u8.max(axis=2) >= NGUONG) & con_chi_tiet).sum())
        nho_img = thu(u8, w_nho)
        # Vùng «còn chi tiết» thu theo đúng phép thu ảnh, rồi kẹp về nhị phân.
        mask = thu(con_chi_tiet.astype(np.uint8) * 255, w_nho) > 127
        nho = int(((nho_img.max(axis=2) >= NGUONG) & mask).sum())
        ra.append({"ev": ev, "pxDay": day, "pxNho": nho})
    dau_day = next((r["ev"] for r in ra if r["pxDay"] > 0), None)
    dau_nho = next((r["ev"] for r in ra if r["pxNho"] > 0), None)
    return {"quet": ra, "wNho": w_nho, "evDauDay": dau_day, "evDauNho": dau_nho,
            "treEV": None if dau_day is None or dau_nho is None else round(dau_nho - dau_day, 2)}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", type=str, default="")
    ns = ap.parse_args()

    print("\n═══ ĐỐI CHỨNG DƯƠNG — một đốm cháy bán kính r trên nền phẳng\n")
    dc = doi_chung()
    song = [d["banKinh"] for d in dc if d["song"]]
    chet = [d["banKinh"] for d in dc if not d["song"]]
    print(f"\n  ⇒ chết: r = {chet}   sống: r = {song}")
    if not chet or not song:
        print("  ✗ BÀN ĐO MÙ: phải có cả đốm chết lẫn đốm sống thì phép đếm mới có nghĩa")

    print("\n═══ ẢNH THẬT — proxy 1600 px so với mẫu 320 px\n")
    bang = []
    for ten in ANH:
        p = DIR / ten
        if not p.is_file():
            print(f"  ✗ thiếu {ten}")
            continue
        goc = cv2.imread(str(p))
        proxy = thu(goc, PROXY_W)
        n_day = dem_chay(proxy)
        tong_day = proxy.shape[0] * proxy.shape[1]
        hang = {"anh": ten, "pxDay": n_day, "tyLeDay": ty_le(n_day, tong_day)}
        for nhan, cach in (("area", cv2.INTER_AREA), ("linear", cv2.INTER_LINEAR),
                           ("nearest", cv2.INTER_NEAREST)):
            nho = thu(proxy, MAU_W, cach)
            n = dem_chay(nho)
            hang[f"px320_{nhan}"] = n
            hang[f"tyLe320_{nhan}"] = ty_le(n, nho.shape[0] * nho.shape[1])
        # ── HAI LẦN THU NHỎ, KHÔNG PHẢI MỘT ────────────────────────────────────────────────
        # 45 MP → proxy 1600 là ×5,12 theo cạnh; proxy 1600 → mẫu 320 là ×5,0. HAI phép thu
        # gần bằng nhau, và chúng CỘNG DỒN. Nên «nâng SAMPLE_WIDTH» chỉ chữa được nửa sau của
        # một con đường đã mất nửa đầu — số dưới đây là để so hai nửa ấy với nhau.
        n_goc = dem_chay(goc)
        hang["pxGoc"] = n_goc
        hang["tyLeGoc"] = ty_le(n_goc, goc.shape[0] * goc.shape[1])
        hang["phoiSang"] = quet_phoi_sang(proxy)
        hang["phoiSangGoc"] = quet_phoi_sang(goc, PROXY_W)
        bang.append(hang)
        print(f"  {ten[:28]:30s} đầy {n_day:7d} px = {hang['tyLeDay']:6.3f}%  │  "
              f"320 area {hang['tyLe320_area']:6.3f}%  linear {hang['tyLe320_linear']:6.3f}%  "
              f"nearest {hang['tyLe320_nearest']:6.3f}%")
        ps = hang["phoiSang"]
        pg = hang["phoiSangGoc"]
        print(f"  {'':30s} gốc {goc.shape[1]}px cháy {hang['tyLeGoc']:6.3f}%  │  "
              f"cháy MỚI — proxy1600→320: đầy +{ps['evDauDay']} EV, nhỏ +{ps['evDauNho']} EV, TRỄ {ps['treEV']} EV"
              f"  ║  gốc45MP→proxy1600: đầy +{pg['evDauDay']} EV, nhỏ +{pg['evDauNho']} EV, TRỄ {pg['treEV']} EV")

    if bang:
        gap = [h["tyLeDay"] / h["tyLe320_area"] for h in bang if h["tyLe320_area"] > 0]
        mat = [h for h in bang if h["tyLe320_area"] == 0 and h["tyLeDay"] > 0]
        print(f"\n  ⇒ {len(mat)}/{len(bang)} ảnh MẤT SẠCH tín hiệu cháy ở 320 px")
        if gap:
            print(f"  ⇒ ảnh còn thấy: tỉ lệ cháy ở 320 px chỉ bằng 1/{sum(gap) / len(gap):.1f} "
                  f"tỉ lệ thật (min 1/{min(gap):.1f} · max 1/{max(gap):.1f})")

    if ns.json:
        Path(ns.json).write_text(json.dumps(
            {"doiChung": dc, "bang": bang, "proxyW": PROXY_W, "mauW": MAU_W, "nguong": NGUONG},
            ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\n→ {ns.json}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
