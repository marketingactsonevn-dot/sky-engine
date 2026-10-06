#!/usr/bin/env python3
"""
BÀN ĐO ĐƯỜNG MÀU GPU (cờ `RETOUCH_GPU` + `RETOUCH_GPU_MAU`) — dựng lại lời khai «1,8×» của C07.

    engine/.venv/bin/python bench/do_mau_gpu.py            # chạy cả hai lượt (CPU rồi GPU)
    engine/.venv/bin/python bench/do_mau_gpu.py --gpu 1    # nội bộ: một lượt

VÌ SAO HAI TIẾN TRÌNH: `reshape._mlx_core()` nhớ kết quả nạp mlx ĐÚNG MỘT LẦN cho cả đời tiến
trình, nên bật/tắt cờ giữa hai lượt trong CÙNG một tiến trình là đo một trạng thái pha trộn.
Mỗi lượt một tiến trình sạch.

BA ĐỐI CHỨNG, cả ba in ra cùng bảng — thiếu một là vứt cả lượt:
  ① DƯƠNG (tham số có vào ảnh): preset RỖNG vs preset 12 thanh phải lệch rõ rệt. Bằng nhau
    nghĩa là bàn đo đang bấm giờ một hàm không làm gì.
  ② ĐÚNG-SAI (GPU không đổi ảnh quá 1 mức u8): max |CPU − GPU| trên thang 0…255.
  ③ MEMO PHẢI TẮT (`RETOUCH_NO_COLOR_MEMO=1`): `color.apply` có ô memo theo byte nguồn; đo 7
    lượt cùng ảnh mà quên tắt là đo tốc độ của cái đệm, không phải của đường màu.

CẢNH BÁO ĐỌC SỐ: in `load avg`. Số tuyệt đối là cận trên khi máy bận; TỈ LỆ CPU/GPU thì bền.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))

DIR = ENGINE.parent / "Demo" / "Ảnh Raw demo"
ANH = "BCPP_09072026_L1_12.JPG"
CANH = 1600          # đúng khổ proxy mà `/preview` trả về

#: BA CỠ cho bảng TRƯỚC/SAU (yêu cầu C07: một dòng không đủ để biết lợi có co theo diện tích
#: không). 900 = khung nháp phóng to · 1600 = khổ proxy THẬT của `/preview` · 2400 = màn 5K
#: kéo hết cỡ. Vượt 2400 thì đường xem trước không đi nữa: `/preview` kẹp ở `long_edge`.
CANH_BANG = (900, 1600, 2400)

#: 12 thanh của nhóm «Camera Raw» — bộ mà một người chỉnh thật kéo, không phải một thanh lẻ.
PRESET = dict(temperature=8.0, tint=-4.0, exposure=0.15, contrast=12.0,
              highlights=-22.0, shadows=18.0, whites=6.0, blacks=-8.0,
              vibrance=14.0, saturation=6.0, clarity=8.0, texture=10.0)


def mot_luot(gpu: bool, lan: int = 7, ns_ra: str = "", canh: int = CANH) -> dict:
    import cv2
    import numpy as np
    os.environ["RETOUCH_NO_COLOR_MEMO"] = "1"          # ĐỐI CHỨNG ③
    if gpu:
        os.environ["RETOUCH_GPU"] = "1"
        os.environ["RETOUCH_GPU_MAU"] = "1"
    else:
        os.environ.pop("RETOUCH_GPU", None)
        os.environ.pop("RETOUCH_GPU_MAU", None)
    from retouch import color, reshape
    from retouch.params import RetouchParams

    img = cv2.imread(str(DIR / ANH), cv2.IMREAD_COLOR)
    h, w = img.shape[:2]
    img = cv2.resize(img, (canh, round(canh * h / w)), interpolation=cv2.INTER_AREA)
    # `color.apply` NHẬN float32 BGR 0..1 Ở KHÔNG GIAN sRGB GAMMA và tự gọi `core.linear` bên
    # trong (`_doan_tinh(core.linear(bgr), …)`). Đưa vào một mảng ĐÃ tuyến tính hoá là ảnh ra
    # bão hoà hết về 1.0 — bản đầu của bàn đo này mắc đúng lỗi ấy, và ĐỐI CHỨNG DƯƠNG là thứ
    # bắt được nó (lệch in ra 524 945 thay vì một số dưới 1).
    f = np.ascontiguousarray(img.astype(np.float32) / 255.0)

    p_co = RetouchParams.from_dict({"color": PRESET}).color
    p_rong = RetouchParams.from_dict({"color": {}}).color

    def chay(p):
        return color.apply(f, p, moi_duong=True)

    chay(p_co)                                           # làm nóng (biên dịch mlx, cache shape)
    giay = []
    for _ in range(lan):
        t0 = time.perf_counter()
        out = chay(p_co)
        giay.append((time.perf_counter() - t0) * 1000)
    giay.sort()
    out_rong = chay(p_rong)
    lech_rong = float(np.abs(out.astype("float32") - out_rong.astype("float32")).max() * 255)
    if ns_ra:
        np.save(ns_ra, np.asarray(out, np.float32))
    return {
        "canh": int(canh),
        "gpu_yeu_cau": bool(gpu),
        "gpu_dang_dung": bool(reshape.gpu_mau_dang_dung()),
        "min_ms": round(giay[0], 2),
        "med_ms": round(giay[len(giay) // 2], 2),
        "max_ms": round(giay[-1], 2),
        "doi_chung_duong_lech_255": round(lech_rong, 3),
        "sha_anh": __import__("hashlib").sha256(
            (out * 1e6).astype("int64").tobytes()).hexdigest()[:16],
        "load": round(os.getloadavg()[0], 2),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--gpu", type=int, default=-1)
    ap.add_argument("--lan", type=int, default=7)
    ap.add_argument("--canh", type=str, default=",".join(str(c) for c in CANH_BANG),
                    help="danh sách cạnh dài, ngăn bằng dấu phẩy — mỗi cỡ một hàng trong bảng")
    ap.add_argument("--luu", type=str, default="", help="nội bộ: ghi ảnh ra .npy để đối chứng CPU↔GPU")
    ns = ap.parse_args()

    canh_list = [int(x) for x in str(ns.canh).replace(" ", "").split(",") if x]
    if ns.gpu >= 0:
        print("KQ " + json.dumps(mot_luot(bool(ns.gpu), ns.lan, ns.luu, canh_list[0])))
        return 0

    import shutil
    import tempfile
    tam = Path(tempfile.mkdtemp(prefix="do_mau_gpu_"))
    try:
        print(f"  {'cạnh':>6} {'CPU med':>9} {'GPU med':>9} {'tỉ lệ':>7}  {'max|Δ|':>8}  "
              f"{'đ/c dương':>9}  load")
        for canh in canh_list:
            kq = {}
            for ten, co in (("CPU", 0), ("GPU", 1)):
                out = subprocess.run(
                    [sys.executable, str(Path(__file__)), "--gpu", str(co), "--lan", str(ns.lan),
                     "--canh", str(canh), "--luu", str(tam / f"{ten}_{canh}.npy")],
                    capture_output=True, text=True, timeout=1800)
                dong = [l for l in out.stdout.splitlines() if l.startswith("KQ ")]
                if not dong:
                    print(f"✗ lượt {ten} @{canh} không trả kết quả:\n"
                          f"{out.stdout[-2000:]}\n{out.stderr[-2000:]}")
                    return 2
                kq[ten] = json.loads(dong[-1][3:])
            lech = float("nan")
            try:                       # ĐỐI CHỨNG ② — GPU không được đổi ảnh quá 1 mức u8
                import numpy as np
                a = np.load(tam / f"CPU_{canh}.npy"); b = np.load(tam / f"GPU_{canh}.npy")
                lech = float(np.abs(a - b).max() * 255.0)
            except Exception as exc:   # noqa: BLE001
                print(f"  ⚠ không đọc được ảnh đối chứng @{canh}: {exc}")
            ti = (kq["CPU"]["med_ms"] / kq["GPU"]["med_ms"]) if kq["GPU"]["med_ms"] else 0.0
            print(f"  {canh:>6} {kq['CPU']['med_ms']:9.2f} {kq['GPU']['med_ms']:9.2f} "
                  f"{ti:6.2f}×  {lech:7.3f}/255  {kq['CPU']['doi_chung_duong_lech_255']:6.2f}/255"
                  f"  {kq['GPU']['load']:.1f}")
            if not kq["GPU"]["gpu_dang_dung"]:
                print(f"  ⚠ @{canh}: đường GPU KHÔNG chạy ở lượt GPU (thiếu mlx / nền sai) — "
                      f"tỉ lệ trên vô nghĩa")
    finally:
        shutil.rmtree(tam, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
