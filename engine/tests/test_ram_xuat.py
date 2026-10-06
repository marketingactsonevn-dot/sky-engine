# -*- coding: utf-8 -*-
"""
GATE EN-02/EN-03 (22/08/2026) — RAM của một lượt xuất 45 MP: đỉnh và phần GIỮ LẠI sau khi xong.

VÌ SAO: docstring hàng đợi từng hứa «45 MP ~1 GB RAM»; đo thật 22/08 (demo_train_13, preset
nặng blemish+wrinkle+skin+reshape+color+sharpen, jpg q92): tracemalloc đỉnh 5,82 GB, RSS đỉnh
10,4 GB và SAU KHI XONG vẫn 10,2 GB — libmalloc macOS 26 giữ mọi khối lớn đã free (EN-03).

  EN-02 · bớt bản sao toàn dải ở `core.linear/gamma/to_lab/from_lab` và `color.saturation`:
          tracemalloc đỉnh 5,82 → 4,82 GB. Ngưỡng: ≤ 5,3 GB (lề 10 %).
  EN-03 · `retouch/mmapalloc` cắm bộ cấp phát mmap cho mảng ≥ 32 MB. Ngưỡng: đã cắm; sau xuất
          `live_bytes()` ≤ 256 MB (đo 67 MB — ô đệm hợp lệ còn sống, không phải rò).

HAI HỢP ĐỒNG ĐỘC LẬP SAU XUẤT (`TAY-A14` = A, Codex chốt 26/09 theo quyền Boss giao) — mỗi trần canh MỘT việc, trần nào
đỏ cũng đỏ, không trần nào đứng thay trần kia:

  ① RSS ≤ 6 000 MB — canh ĐƯỜNG CẤP PHÁT (EN-03 còn cắm). RSS đếm cả trang libmalloc đã trả
     (MADV_FREE_REUSABLE) nên KHÔNG phải số «RAM giữ thật»; nó là số duy nhất phân biệt mmap bật/tắt.
     Đo 24/09 trên fixture này: bật 4 541–4 868 MB (n = 7, gồm cả cây 28/08) · tắt 7 490–7 576 MB.
     Trần 6 000 nằm giữa hai cụm. Trần cũ 4 500 đỏ cả trên cây 28/08 ⇒ đổi do máy/hệ điều hành.
  ② phys_footprint ≤ 2,5 GB — canh RAM ENGINE GIỮ THẬT (cột «Bộ nhớ» của Activity Monitor). Đo 24/09:
     bật 2,01–2,06 GB · tắt 2,11 GB ⇒ trần này KHÔNG phân biệt được mmap bật/tắt, và không cần: đó là
     việc của ①.

ĐỐI CHỨNG ÂM chạy MỖI lượt: cùng ảnh, cùng công thức, `RETOUCH_MMAP_ALLOC=0` ⇒ RSS phải VƯỢT trần ①.
Không vượt = trần ① thôi phân biệt được EN-03 ⇒ đỏ (thước mù, không phải mã đúng).

Ngưỡng gắn với ĐÚNG workload + nền này: ảnh `demo_train_13.JPG` 45 MP, công thức `P` dưới, macOS.
Máy không phải macOS ⇒ BỎ QUA có nói rõ — KHÔNG lấy RSS thay footprint. Số đo thô của cả hai lượt in
nguyên dòng `THÔ …` (JSON) để lưu cùng log. Không «sửa cho xanh» bằng mã sản xuất (vd.
`malloc_zone_pressure_relief` ở cửa xuất — phương án B Boss đã bỏ).

Chạy trong TIẾN TRÌNH CON sạch để RSS không dính đồ của test khác. Hai lượt ~60 s. Thiếu ảnh ⇒ BỎ QUA.

Chạy:  engine/.venv/bin/python tests/test_ram_xuat.py
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

ENGINE = Path(__file__).resolve().parents[1]
DEMO = ENGINE.parent / "Demo" / "Ảnh Raw demo" / "demo_train_13.JPG"

#: ① canh đường cấp phát — giữa cụm bật (≤ 4,87 GB) và cụm tắt (≥ 7,49 GB), đo 24/09.
TRAN_RSS_MB = 6000
#: ② canh RAM giữ thật — đo 2,01–2,06 GB ngày 24/09.
TRAN_FOOTPRINT_GB = 2.5

_CON = r'''
import sys, os, json, time, tracemalloc, tempfile, subprocess
sys.path.insert(0, %(engine)r)
from retouch import pipeline, mmapalloc
from retouch.nha_model import footprint_bytes
def rss():
    return int(subprocess.run(["ps", "-o", "rss=", "-p", str(os.getpid())],
                              capture_output=True, text=True).stdout) / 1024
P = {"color": {"temperature": 8.0, "exposure": 0.15, "contrast": 12.0, "highlights": -22.0,
               "shadows": 18.0, "vibrance": 14.0, "clarity": 8.0},
     "skin": {"freq_sep": 45.0, "texture": 15.0, "even": 40, "skin_softening": 20},
     "blemish": {"blemish_amount": 55.0},
     "wrinkle": {"forehead": 1, "eye_wrinkles": 5, "smile_line_l": 2, "smile_line_r": 2},
     "reshape": {"v_shape_l": 15.0, "v_shape_r": 15.0, "jaw_l": -20.0, "jaw_r": -20.0},
     "sharpen": {"amount": 30.0}}
out = tempfile.mkdtemp(prefix="ram_xuat_")
tracemalloc.start()
t0 = time.perf_counter()
r = pipeline.render_file({"path": %(src)r, "params": P}, {"outputDir": out, "format": "jpg", "quality": 92})
dt = time.perf_counter() - t0
cur, pk = tracemalloc.get_traced_memory()
fp = footprint_bytes()
print(json.dumps({"tm_peak_gb": pk / 2**30, "tm_cur_gb": cur / 2**30, "rss_sau_mb": rss(),
                  "fp_sau_gb": None if fp is None else fp / 2**30,
                  "maxrss_mb": __import__("resource").getrusage(__import__("resource").RUSAGE_SELF).ru_maxrss / 2**20,
                  "s": dt, "cam": mmapalloc.da_cam(), "live": mmapalloc.live_bytes()}))
'''


def _do(nhan: str, env_them: dict[str, str]) -> dict:
    r = subprocess.run([sys.executable, "-c", _CON % {"engine": str(ENGINE), "src": str(DEMO)}],
                       capture_output=True, text=True, cwd=str(ENGINE), env={**os.environ, **env_them})
    if r.returncode != 0:
        print(r.stderr[-2000:])
        raise AssertionError(f"tiến trình con ({nhan}) lỗi (exit {r.returncode})")
    dong = r.stdout.strip().splitlines()[-1]
    print(f"THÔ {nhan} {dong}")
    return json.loads(dong)


def main() -> int:
    if sys.platform != "darwin":
        print(f"BỎ QUA: ngưỡng đo trên macOS (phys_footprint); máy này là {sys.platform} — "
              "không lấy RSS thay footprint")
        return 0
    if not DEMO.is_file():
        print(f"BỎ QUA: không có {DEMO}")
        return 0
    d = _do("mmap-bat", {})
    fp = d["fp_sau_gb"]
    print(f"xuất 45 MP {d['s']:.1f} s · tracemalloc đỉnh {d['tm_peak_gb']:.2f} GB (còn {d['tm_cur_gb']:.2f}) · "
          f"maxrss {d['maxrss_mb']:.0f} MB · RSS sau xuất {d['rss_sau_mb']:.0f} MB · "
          f"footprint sau xuất {'?' if fp is None else f'{fp:.2f} GB'} · "
          f"mmapalloc {'đã cắm' if d['cam'] else 'KHÔNG cắm'} · mmap còn sống {d['live']} B")
    assert d["tm_peak_gb"] <= 5.3, f"tracemalloc đỉnh {d['tm_peak_gb']:.2f} GB > 5,3 — bản sao toàn dải quay lại?"
    assert d["cam"], "mmapalloc không cắm được trên máy này (xem log) — EN-03 mất hiệu lực"
    assert d["live"] <= 256 * 2**20, f"còn {d['live'] / 2**20:.0f} MB mmap sống sau xuất — rò mảng lớn?"
    assert fp is not None, "macOS mà không đọc được phys_footprint — thước hỏng, KHÔNG lấy RSS thay"

    loi = []
    if d["rss_sau_mb"] > TRAN_RSS_MB:
        loi.append(f"① RSS sau xuất {d['rss_sau_mb']:.0f} MB > {TRAN_RSS_MB} — đường cấp phát mmap (EN-03) hỏng?")
    if fp > TRAN_FOOTPRINT_GB:
        loi.append(f"② footprint sau xuất {fp:.2f} GB > {TRAN_FOOTPRINT_GB} — engine ôm RAM sau khi xong")

    t = _do("mmap-tat", {"RETOUCH_MMAP_ALLOC": "0"})
    fp_t = t["fp_sau_gb"]
    print(f"đối chứng âm RETOUCH_MMAP_ALLOC=0: RSS sau xuất {t['rss_sau_mb']:.0f} MB · footprint "
          f"{'?' if fp_t is None else f'{fp_t:.2f} GB'}")
    if t["cam"]:
        loi.append("đối chứng âm vô nghĩa: RETOUCH_MMAP_ALLOC=0 mà mmapalloc vẫn cắm")
    elif t["rss_sau_mb"] <= TRAN_RSS_MB:
        loi.append(f"đối chứng âm: tắt mmap mà RSS {t['rss_sau_mb']:.0f} MB vẫn ≤ {TRAN_RSS_MB} — "
                   "trần ① thôi phân biệt EN-03 bật/tắt, đo lại cụm hai phía trước khi tin nó")
    assert not loi, " · ".join(loi)
    print("ĐẠT — ① đường cấp phát + ② RAM giữ thật trong ngưỡng; đối chứng âm vượt trần ①")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
