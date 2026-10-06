#!/usr/bin/env python3
"""
RT-01 — ĐO KÉO ZOOM/VỊ TRÍ NỀN, chạy được trên engine DEV *và* trên engine TRONG BẢN CÀI.

    <python> do_keo_nen.py --engine <thư mục engine> <ảnh người> <ảnh nền> [số khung]

Vì sao có file này: memo K=1 của `Session.subject_alpha` ghi 156 → 24 ms/khung, nhưng số ấy đo
bằng cProfile trên engine DEV; the number that counts is measured INSIDE the installed build. Gói engine dùng đúng Python của
bản cài (`.venv/bin/python3` là script mồi), nên chỉ cần trỏ `--engine` vào
`SKY Engine.app/Contents/Resources/engine` là đo được đúng mã sẽ chạy trên máy người dùng.

BA CÁI BẪY, cả ba đều nằm trong mã dưới đây:

  ① PARAMS MỚI MỖI KHUNG. Mutate tại chỗ thì GeomCache (khoá là bản sao NÔNG) so `==` luôn
    bằng → trúng đệm oan → 0 ms/khung và một kết luận sai. (Đã ghi ở `bench/time_drag.py`.)

  ② ĐỐI CHỨNG DƯƠNG BẮT BUỘC. Đo cùng lượt, cùng máy đo:
       A. hash ảnh ra phải ĐỔI theo từng nấc zoom → chứng minh khung thật sự được dựng lại,
          không phải một tầng đệm nào đó trả lại ảnh cũ;
       B. lượt TẮT MEMO (`_subalpha = None` trước mỗi khung) phải chậm hơn rõ rệt → chứng minh
          máy đo NHÌN THẤY được thứ nó định đo. Hai lượt bằng nhau ⇒ máy đo hỏng ⇒ vứt cả lượt.

  ③ MATTE PHẢI NÓNG TRƯỚC. `/preview` không bao giờ tự dựng BiRefNet (`compute=False`), nên đo
    khi matte còn lạnh là đo một đường render KHÔNG đi qua `subject_alpha` — số đẹp mà vô nghĩa.

SỐ ĐO 08/09/2026 (Test Image00008.jpg 8192×5464 → proxy 1600, nền Test Image00009.jpeg, 12
khung, M5 Max). Trung vị mỗi khung:

                             memo TẮT      memo BẬT     tỉ lệ    trùng bit
    engine trong BẢN CÀI      175,2 ms      22,5 ms     7,78×      12/12     ← 5,7 → 44 kh/s
    engine dev                147,3 ms      18,8 ms     7,82×      12/12     ← 6,8 → 53 kh/s

Bản cài chậm hơn dev ~17% ở CẢ HAI cột — đó là cái giá của Python framework 3.12 + cấm ghi
.pyc trong gói đã ký (xem script mồi `.venv/bin/python3`), KHÔNG phải memo hụt trong gói.
`Session.subject_alpha` trùng từng byte giữa hai cây mã (sha 35cdec35d8cde144).

Lặp lại lượt bản cài lần hai: 171,6 → 22,0 ms (7,81×). Và một lượt CỐ TÌNH đo lúc máy đang
chạy bộ kiểm khác: 227,4 → 30,4 ms — cả hai cột phình ~50% nhưng TỈ LỆ vẫn 7,48×. Nên đọc tỉ
lệ khi máy bận, đọc ms tuyệt đối chỉ khi máy rảnh.

HAI ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (08/09) — hai cổng trên không phải trang trí:
  · bẻ dòng `s._subalpha = None` thành `pass` (lượt "tắt memo" hoá ra vẫn bật)
    → B in `0,59× HỎNG`.
  · giữ `image_zoom` đứng yên (không kéo gì)
    → A in `1/4 hash HỎNG`, và cột "memo bật" tụt xuống **0 ms/khung** vì tầng đệm trên
      `render` trả lại đúng khung cũ. Đó CHÍNH LÀ con số lừa người: đo mà không kéo thanh nào
      thì mọi tối ưu đều "nhanh vô hạn".
"""
from __future__ import annotations

import argparse
import hashlib
import sys
import time
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument("--engine", required=True, help="thư mục engine (dev hoặc trong .app)")
ap.add_argument("anh")
ap.add_argument("nen")
ap.add_argument("khung", nargs="?", type=int, default=12)
ap.add_argument("--kho", type=int, default=1600)
a = ap.parse_args()

ENGINE = Path(a.engine).resolve()
sys.path.insert(0, str(ENGINE))

from retouch import pipeline                       # noqa: E402
from retouch.params import RetouchParams           # noqa: E402

print(f"engine  : {ENGINE}")
print(f"python  : {sys.executable}")
print(f"pipeline: {pipeline.__file__}")

anh, nen = str(Path(a.anh).resolve()), str(Path(a.nen).resolve())

t0 = time.perf_counter()
s = pipeline.Session(anh, a.kho).warm()
print(f"phiên   : {len(s.faces)} mặt, khổ {s.bgr.shape[1]}x{s.bgr.shape[0]}"
      f"  ({(time.perf_counter() - t0):.1f} s)")

# ③ matte nóng — đúng như app: /matte trả tiền, /preview chỉ đọc.
t0 = time.perf_counter()
coarse = pipeline.subject_at(anh, compute=True)
print(f"matte   : {'CÓ' if coarse is not None else 'KHÔNG (BiRefNet không chạy được)'}"
      f"  ({(time.perf_counter() - t0):.1f} s)")
if coarse is None:
    sys.exit("KHÔNG ĐO ĐƯỢC: không dựng nổi matte ⇒ đường render không đi qua subject_alpha.")


def params(i: int) -> RetouchParams:
    """① Params MỚI mỗi khung — đúng như app (mỗi request dựng một RetouchParams riêng)."""
    p = RetouchParams()
    p.background.mode = "image"
    p.background.image_path = nen
    p.background.image_zoom = 100.0 + 1.5 * i          # đúng cú kéo Zoom nền của Boss
    p.background.image_offset = [0.01 * i, -0.005 * i]  # kèm kéo Vị trí
    return p


def mot_luot(ten: str, tat_memo: bool) -> tuple[list[float], list[str]]:
    s.render(params(0))                                  # khung mồi, không tính
    ms, bam = [], []
    for i in range(1, a.khung + 1):
        p = params(i)
        if tat_memo:
            s._subalpha = None                           # ② B — đối chứng dương
        t = time.perf_counter()
        out = s.render(p)
        ms.append((time.perf_counter() - t) * 1e3)
        bam.append(hashlib.blake2b(out.tobytes(), digest_size=8).hexdigest())
    print(f"\n{ten}")
    print("  " + "  ".join(f"{v:.0f}" for v in ms))
    ms_sorted = sorted(ms)
    giua = ms_sorted[len(ms) // 2]
    print(f"  min {min(ms):7.1f} ms   trung vị {giua:7.1f} ms   max {max(ms):7.1f} ms"
          f"   ≈ {1000.0 / giua:.1f} khung/giây")
    return ms, bam


ms_on, bam_on = mot_luot("MEMO BẬT  (mã hiện tại)", tat_memo=False)
ms_off, bam_off = mot_luot("MEMO TẮT  (đối chứng dương B — hành vi trước RT-01)", tat_memo=True)

print("\n════ ĐỐI CHỨNG ════")
doi_hash = len(set(bam_on))
print(f"A · khung thật sự dựng lại : {doi_hash}/{a.khung} hash khác nhau theo nấc zoom"
      f"   {'ĐẠT' if doi_hash == a.khung else 'HỎNG — có tầng đệm trả ảnh cũ, VỨT LƯỢT'}")
gv_on = sorted(ms_on)[len(ms_on) // 2]
gv_off = sorted(ms_off)[len(ms_off) // 2]
ty = gv_off / gv_on if gv_on else 0.0
print(f"B · máy đo nhìn thấy memo  : tắt {gv_off:.0f} ms  vs  bật {gv_on:.0f} ms"
      f"  = {ty:.2f}×   {'ĐẠT' if ty >= 1.20 else 'HỎNG — máy đo không thấy gì, VỨT LƯỢT'}")
trung = sum(1 for x, y in zip(bam_on, bam_off) if x == y)
print(f"C · memo không đổi pixel   : {trung}/{a.khung} khung trùng bit"
      f"   {'ĐẠT' if trung == a.khung else 'ĐỎ — memo LÀM ĐỔI ẢNH'}")
