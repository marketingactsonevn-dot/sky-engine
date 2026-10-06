#!/usr/bin/env python3
"""
ĐO NHẢ MODEL KHI RẢNH (HM-AI-13, 24/09) — một «buổi» mô phỏng: footprint tiến trình trước/sau,
và giá lượt đầu sau khi nhả. Số này là thứ quyết định mặc định của núm `nha_model_ranh_phut`.

Bốn pha, cùng một tiến trình:
  1. nền            import ORT + các module, chưa nạp model nào
  2. buổi làm việc  LaMa + BiRefNet mỗi model hai lượt (một lạnh, một ấm)
  3. rảnh           ngủ vài giây — mã trước HM-AI-13 đứng yên ở đây mãi mãi
  4. nhả            `nha_model.quet(0)` (đúng đường nút «Dọn RAM») — ĐỐI CHỨNG DƯƠNG: hạn 0 thì
                    footprint phải về GẦN NỀN; số mỗi module là footprint đo quanh `reset()` ấy
  5. dùng lại       lượt đầu sau khi nhả (giá nạp lại) + so TRÙNG BIT với lượt trước khi nhả

`phys_footprint` = cột «Bộ nhớ» của Activity Monitor (macOS). Chạy khi máy nhàn nếu cần số thời
gian sạch — ghi load average kèm số, đừng tách số khỏi điều kiện đo (§B-5 of `docs/BAY-RETOUCH.md`).

Chạy:  engine/.venv/bin/python -u engine/bench/do_nha_model.py
"""
from __future__ import annotations

import gc
import os
import sys
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from retouch import inpaint_lama, nha_model, subject  # noqa: E402


def mb() -> float:
    gc.collect()
    b = nha_model.footprint_bytes()
    return float("nan") if b is None else b / 2**20


def main() -> int:
    if not (inpaint_lama.available() and subject.available()):
        print("thiếu trọng số LaMa/BiRefNet trong engine/models — không đo được")
        return 2
    print(f"load average {os.getloadavg()[0]:.1f} · {sys.platform}")
    rng = np.random.default_rng(0)
    anh = rng.random((600, 800, 3), dtype=np.float32)
    mask = np.zeros((600, 800), np.float32)
    mask[200:260, 300:420] = 1.0

    nen = mb()
    print(f"1. nền                           {nen:9.1f} MB")
    t = time.perf_counter(); a1 = inpaint_lama.inpaint(anh, mask); l_lanh = time.perf_counter() - t
    t = time.perf_counter(); s1 = subject.detect(anh); s_lanh = time.perf_counter() - t
    t = time.perf_counter(); inpaint_lama.inpaint(anh, mask); l_am = time.perf_counter() - t
    t = time.perf_counter(); subject.detect(anh); s_am = time.perf_counter() - t
    buoi = mb()
    print(f"2. buổi LaMa + BiRefNet ×2       {buoi:9.1f} MB  (+{buoi - nen:.1f})")
    print(f"   LaMa lạnh {l_lanh * 1000:.0f} ms · ấm {l_am * 1000:.0f} ms — "
          f"BiRefNet lạnh {s_lanh * 1000:.0f} ms · ấm {s_am * 1000:.0f} ms")
    time.sleep(3)
    ranh = mb()
    print(f"3. rảnh 3 s (hạn 0 = không nhả)  {ranh:9.1f} MB   quét luồng nền: {nha_model.quet()}")
    ra = nha_model.quet(0)
    sau = mb()
    print(f"4. nhả (quet(0) = nút Dọn RAM)   {sau:9.1f} MB  (−{ranh - sau:.1f}; còn {sau - nen:+.1f} so nền)")
    for d in ra:
        print(f"   · {d['ten']:<14} −{(d['bytes'] or 0) / 2**20:9.1f} MB đo quanh reset()")
    t = time.perf_counter(); a2 = inpaint_lama.inpaint(anh, mask); l_lai = time.perf_counter() - t
    t = time.perf_counter(); s2 = subject.detect(anh); s_lai = time.perf_counter() - t
    print(f"5. lượt đầu sau nhả: LaMa {l_lai * 1000:.0f} ms (ấm {l_am * 1000:.0f}) · "
          f"BiRefNet {s_lai * 1000:.0f} ms (ấm {s_am * 1000:.0f})")
    trung = bool(np.array_equal(a1, a2) and np.array_equal(s1, s2))
    print(f"   trùng bit trước/sau nhả: {trung} · max|Δ| LaMa {float(np.abs(a1 - a2).max()):.3g} · "
          f"BiRefNet {float(np.abs(s1 - s2).max()):.3g}")
    ok = trung and (sau - nen) < 0.1 * (ranh - nen)
    print("ĐẠT" if ok else "KHÔNG ĐẠT — nhả xong mà footprint không về gần nền, hoặc lệch bit")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
