#!/usr/bin/env python3
"""Làn RV (R1 + R2) — dựng fixture cho lượt native Retouch (làn AC). Chạy từ gốc kho:
    engine/.venv/bin/python app/scripts/tukiem/dung-fixture-r1r2.py

Ra (cạnh file này; ảnh KHÔNG commit — dẫn xuất từ corpus FFHQ bị gitignore):
  sau_mat.jpg / sau_mat_b.jpg — ảnh ghép 6 mặt FFHQ (cùng ảnh `test_recipe7`/`test_ghep_mat`): luật mặt bản 6 bỏ mặt IPD
                                lớn nhất ⇒ mặt cũ 0/1/2 = mặt mới 1/2/3, mặt cũ 3 rơi.
  phien-r1-r2.json            — phiên Retouch bản 6: ảnh 1 son riêng mặt cũ 0 (đỏ) + mặt cũ 2 (xanh) ⇒ Nâng cấp phải thành
                                mặt 1/3, son ở NGUYÊN người; ảnh 2 son riêng mặt cũ 3 ⇒ Nâng cấp phải BỊ CHẶN (công thức
                                nguyên, một thông báo); ảnh 3 = RAW canon_m50.CR3 bản 6 (R2: Before dựng lại khi nâng).
"""
import json
from pathlib import Path

import cv2
import numpy as np

DAY = Path(__file__).resolve().parent
KHO = DAY.parents[3]
FFHQ = KHO / "engine" / "bench" / "corpus" / "images" / "ffhq"
GHEP = ("00000.png", "00293.png", "00586.png", "00879.png", "01172.png", "01464.png")
CR3 = KHO / "engine" / "bench" / "raw" / "canon_m50.CR3"

anh = np.vstack([np.hstack([cv2.resize(cv2.imread(str(FFHQ / GHEP[r * 3 + c])), (512, 512), interpolation=cv2.INTER_AREA)
                            for c in range(3)]) for r in range(2)])
for ten in ("sau_mat.jpg", "sau_mat_b.jpg"):
    assert cv2.imwrite(str(DAY / ten), anh, [cv2.IMWRITE_JPEG_QUALITY, 95])


def bo(index: int, mau: list) -> dict:
    return {"index": index, "enabled": True, "lips": {"amount": 90.0, "color": mau}}


DO, XANH = [0.1, 0.1, 0.9], [0.9, 0.3, 0.1]      # BGR 0..1
phien = {
    "format": "retouch-session", "version": 1, "photoId": str(DAY / "sau_mat.jpg"), "selectedIds": [], "section": "makeup",
    "photos": [
        {"path": str(DAY / "sau_mat.jpg"), "rating": 0, "params": {"pipeline_version": 6, "makeup": {"faces": [bo(0, DO), bo(2, XANH)]}}},
        {"path": str(DAY / "sau_mat_b.jpg"), "rating": 0, "params": {"pipeline_version": 6, "makeup": {"faces": [bo(3, DO)]}}},
        {"path": str(CR3), "rating": 0, "params": {"pipeline_version": 6, "color": {"exposure": 0.2}}},
    ],
}
(DAY / "phien-r1-r2.json").write_text(json.dumps(phien, ensure_ascii=False, indent=1), encoding="utf-8")
print("ok", DAY)
