#!/usr/bin/env python3
"""
KHOẢNG CÁCH XEM ↔ XUẤT — thứ NGƯỜI DÙNG DUYỆT (preview `quality="fast"`) so với thứ HỌ NHẬN
(`quality="exact"` ở độ phân giải gốc), sau khi trừ nền do thu nhỏ.

Bàn đo, không phải cổng: cổng canh hai cửa preview↔xuất trùng bit ở CÙNG khổ là
`tests/test_duyet_sao_xuat_vay.py` (`npm run check:motcua`). Hàm này đo khoảng cách GIỮA HAI KHỔ —
thứ không thể bằng 0 — cho bàn soi `retouch_contact_sheet.py` và người đo tay.

    engine/.venv/bin/python engine/bench/compare_quality.py <ảnh> [khổ-preview]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch import geometry, pipeline, reshape  # noqa: E402
from retouch.params import RetouchParams, preset_for  # noqa: E402


def compare_quality(path: str | Path, params: RetouchParams | None = None,
                    preview_size: int = pipeline.PREVIEW_MAX) -> dict[str, Any]:
    """
    Đo khoảng cách giữa thứ NGƯỜI DÙNG DUYỆT và thứ HỌ NHẬN.

    Cách đo: render ở kích thước preview, render ở độ phân giải gốc, thu bản gốc về kích thước
    preview, rồi so hai ảnh. Nhưng phải TRỪ NỀN trước — bản thân việc thu nhỏ ảnh gốc đã sinh
    sai khác so với proxy dù không chỉnh gì. Không trừ nền thì mọi số đo phóng đại lên nhiều lần.

    Trả về `delta` là sai khác CÒN LẠI sau khi trừ nền. Đây là con số duy nhất đáng nhìn.
    """
    p = params or preset_for("female")
    t = pipeline._tuning()

    small, _ = pipeline._load(path, preview_size)
    full, _ = pipeline._load(path, None)

    a = pipeline.apply(small, p, t, quality="fast", lama_nen=False)
    # Chụp lời khai GPU NGAY TẠI ĐÂY, trước lượt "exact": `reshape.GPU_LAST` bị ghi đè ở MỌI
    # lời gọi solve kể cả đường CPU (nhánh `else` đặt used=False, reason="cong-dong"), nên đọc
    # sau lượt exact là luôn ra False dù nhánh fast vừa chạy GPU thật.
    fast_dung_gpu = bool(reshape.GPU_LAST.get("used"))
    b = pipeline.apply(full, p, t, quality="exact")

    # MỐC SO SÁNH PHẢI ĐI QUA CÙNG BƯỚC HÌNH HỌC. `small`/`full` là ảnh chưa chỉnh gì; từ khi
    # có `geometry`, `a`/`b` có thể đã bị cắt và xoay, nên trừ thẳng là lệch shape — và nếu ép
    # resize cho khớp thì "nền nhiễu" đo được sẽ gồm cả sai khác do cắt, tức vô nghĩa.
    #
    # Chỉ trả giá dò mặt lần nữa khi hình học THỰC SỰ bật. Mặt ở đây dò trên ảnh CHƯA chỉnh
    # màu, còn `apply()` dò sau bước màu — lệch vài phần nghìn độ ở `roll`, tức dưới 1px, và
    # chỉ khi bật eye_alignment. Chấp nhận được cho một hàm đo.
    if not geometry.is_identity(p.crop):
        small = geometry.apply(small, p.crop, geometry.face_anchor(small))
        full = geometry.apply(full, p.crop, geometry.face_anchor(full))

    to_a = lambda img: cv2.resize(img, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_AREA)
    base = to_a(full)
    small = to_a(small) if small.shape[:2] != a.shape[:2] else small

    noise = float(np.abs(base - small).mean()) * 255
    raw = float(np.abs(a - to_a(b)).mean()) * 255
    effect = float(np.abs(a - small).mean()) * 255

    return {
        "preview_px": f"{a.shape[1]}x{a.shape[0]}",
        "full_px": f"{b.shape[1]}x{b.shape[0]}",
        "noise_floor": round(noise, 3),
        "raw_delta": round(raw, 3),
        "delta": round(max(0.0, raw - noise), 3),
        "effect": round(effect, 3),
        "delta_pct_of_effect": round(max(0.0, raw - noise) / max(effect, 1e-6) * 100, 1),
        # PHÉP ĐO PHẢI TỰ KHAI NÓ ĐO CÁI GÌ: nhánh "fast" ở trên đi đúng đường preview của app,
        # nên khi `RETOUCH_GPU=1` thì `delta` GỒM CẢ sai số GPU — và đó là CHỦ ĐÍCH, vì thứ
        # người dùng duyệt lúc ấy chính là bản GPU. Không ép CPU ở đây (ép là đo một cấu hình
        # không ai chạy); thay vào đó khai thẳng để hai lần đo khác cờ không bị so mù với nhau.
        # Giá trị chụp NGAY SAU nhánh fast (xem `fast_dung_gpu` ở trên) — đọc muộn là bị nhánh
        # exact đè thành False.
        "reshape_gpu": fast_dung_gpu,
    }


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    kho = int(sys.argv[2]) if len(sys.argv) > 2 else pipeline.PREVIEW_MAX
    print(json.dumps(compare_quality(sys.argv[1], preview_size=kho), ensure_ascii=False, indent=2))
