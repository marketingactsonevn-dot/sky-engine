#!/usr/bin/env python3
"""
CỔNG «KHAI BƯỚC» — `npm run check:retouch:khai-buoc` (HM-RT-32).

    ../engine/.venv/bin/python scripts/retouch/check-khai-buoc.py

VÌ SAO CÓ CỔNG NÀY. Thêm một BƯỚC vào chuỗi Retouch phải nhớ tám chỗ (khối «THÊM MỘT BƯỚC MỚI THÌ ĐỤNG
ĐÂU — TÁM CHỖ» ở đầu `engine/retouch/pipeline.py`), và bước đổi màu còn chỗ thứ chín là đường GPU của đoạn
Camera Raw. Hai trong tám chỗ «quên là im lặng» và tới 23/09 chỉ có chú thích canh — đã có một ca sống
(`vanep` thiếu trong `_BUOC_APPLY`). Cổng này gom MỌI máy canh của các chỗ ấy vào MỘT lệnh, để người thêm
bước chạy đúng một lệnh là biết mình đã quên chỗ nào:

    ②     test_khai_buoc.py        tên `step()` ⟺ `_BUOC_APPLY` (AST, hai chiều) + 5 đối chứng tiêm lỗi
    ③ ④   test_doan_khai.py        bản khai đoạn `DOAN_PORTRAIT.doc` / vân tay lược đồ
    ⑤     test_cache_key_fields.py phía của điểm cắt PortraitCache (tiêm bug, render thật)
    ⑦     test_registry.py         núm + ô Trung tâm cấu hình
    ⑧     test_param_wiring.py     bản sao TypeScript của cây params (`types.ts`)
    GPU   test_gpu_khai.py         mỗi trường `ColorParams`/núm màu: GPU tính trong trần, hoặc khai lý do
                                   rơi CPU (`color_gpu.du_dieu_kien`) + 3 đối chứng phá đường GPU

Chạy qua `engine/tests/run_all.py` (một chủ phán cho mọi file — không chép bộ chạy thứ hai). Thêm phần của
riêng cổng này: in rõ đường GPU đã KIỂM THẬT hay «CHƯA KIỂM» (máy không mlx ⇒ các ca GPU bị pytest bỏ qua,
run_all chỉ in một con số «bỏ qua» — không đủ để người đọc log biết nửa cổng chưa chạy).

ĐỐI CHỨNG ĐỎ nằm TRONG các file test (chạy mỗi lượt, không phải một lần rồi ghi vào chú thích).
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

GOC = Path(__file__).resolve().parents[3]
ENGINE = GOC / "engine"
sys.path.insert(0, str(ENGINE))

FILE = ("test_khai_buoc.py", "test_doan_khai.py", "test_cache_key_fields.py",
        "test_registry.py", "test_param_wiring.py", "test_gpu_khai.py")


def main() -> int:
    from retouch import reshape
    co_gpu = reshape._gpu_nen_ok() and reshape._mlx_core() is not None
    dong_gpu = ("đường GPU đoạn màu: KIỂM THẬT (mlx + Metal có mặt)" if co_gpu else
                "⚠ đường GPU đoạn màu: CHƯA KIỂM — máy không có mlx/Metal; các ca GPU của "
                "test_gpu_khai.py bị bỏ qua, chỉ phần CPU chạy")
    print(dong_gpu, flush=True)

    r = subprocess.run([sys.executable, str(ENGINE / "tests" / "run_all.py"), "--only", ",".join(FILE)],
                       cwd=ENGINE, capture_output=True, text=True)
    sys.stdout.write(r.stdout)
    sys.stderr.write(r.stderr)

    # Số phép = case pytest ĐẠT (dòng tổng của run_all) + số file kiểu cũ đã chạy thẳng.
    m = re.search(r"case đạt (\d+)", r.stdout)
    k = re.search(r"chủ kiểu cũ: (\d+) file", r.stdout)
    so = (int(m.group(1)) if m else 0) + (int(k.group(1)) if k else 0)
    thay = [f for f in FILE if re.search(rf"\b{re.escape(f)}\b", r.stdout)]
    if len(thay) != len(FILE):
        print(f"✗ check:retouch:khai-buoc — run_all chỉ phán {len(thay)} trên {len(FILE)} file: "
              f"thiếu {sorted(set(FILE) - set(thay))}")
        return 1
    if r.returncode != 0:
        print(f"✗ check:retouch:khai-buoc — có file đỏ (mã {r.returncode}); {dong_gpu}")
        return 1
    print(f"✓ check:retouch:khai-buoc — {so} phép · {len(FILE)} file · "
          f"{'GPU kiểm thật' if co_gpu else 'GPU CHƯA KIỂM'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
