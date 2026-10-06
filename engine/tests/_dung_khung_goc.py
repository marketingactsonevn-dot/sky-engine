# -*- coding: utf-8 -*-
"""Dựng hai khung của ảnh kiểm bằng CÂY ENGINE ĐƯỢC CHỈ ĐỊNH, ghi `_goc_tam.npz` cạnh file này.

Chạy trong tiến trình RIÊNG (xem `test_cong_tac_va_mun.test_mac_dinh_trung_bit_voi_cay_goc`): hai
cây cùng tên gói `retouch`, nạp chung một tiến trình là cái import trước thắng.

    python _dung_khung_goc.py <engine-root>
"""
import sys
from pathlib import Path

import numpy as np

ENGINE = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(ENGINE))

from retouch import masks, pipeline  # noqa: E402

ANH = ENGINE.parent / 'Demo/Ảnh Raw demo/demo_train_19.JPG'
KHO_XEM = 1024

p = pipeline.preset_for('female')
p.color.exposure, p.color.temperature, p.color.contrast = 0.35, 12.0, 14.0
p.blemish.blemish_amount = 62.0
p.skin.textured_smoothing = 45.0

t = pipeline._tuning()
src, _ = pipeline._load(ANH, KHO_XEM)
faces = pipeline.faces_at(ANH, max(src.shape[:2]), t)
assert faces, f'cây gốc không dò ra mặt trên {ANH}'

xuat = pipeline.apply(src, p, t, quality='exact', faces=faces)      # đường XUẤT: không caches
cs = []
for f in faces:
    box = pipeline._crop_for(src.shape[:2], f, t, p)
    sub, sub_face = pipeline._crop(src, f, box)
    cs.append(masks.MaskCache(sub, sub_face, t))
xem = pipeline.apply(src, p, t, quality='fast', faces=faces, caches=cs, lama_nen=False)

np.savez_compressed(Path(__file__).parent / '_goc_tam.npz', xuat=xuat, xem=xem)
