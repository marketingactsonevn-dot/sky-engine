"""BÀN ĐO VIEW-01 · dựng tấm XEM THỬ thật cho `chay-do-clip.mjs` — đúng byte mà `/preview` trả
(`pipeline.render_preview` → JPEG q88), để Chrome giải mã đúng thứ app thật giải mã.

    cd engine && .venv/bin/python ../app/scripts/retouch/chrome/clip-fixture.py <thư mục ra>

Việc nặng (mở ảnh 45 MP + dò mặt): bọc bằng khoá việc nặng của phiên nếu đang chạy song song.
Ảnh: một tấm phông trắng CHÁY thật · cùng tấm ấy bị ép BẾT · cùng tấm ấy hạ sáng (đầu ra hết cháy) · một
tấm ĐỐI CHỨNG gần như không chạm biên · cặp ICC AdobeRGB / sRGB cùng nội dung (`engine/bench/icc`).
"""
import json
import sys
import time
from pathlib import Path

import cv2
import numpy as np

KHO = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(KHO / 'engine'))
from retouch import pipeline  # noqa: E402

ra = Path(sys.argv[1])
ra.mkdir(parents=True, exist_ok=True)
DEMO = KHO / 'Demo' / 'Ảnh Raw demo'
ICC = KHO / 'engine' / 'bench' / 'icc'
VIEC = [
    ('p1_chay', DEMO / 'demo_train_14.JPG', {}),
    ('p1_bet', DEMO / 'demo_train_14.JPG', {'color': {'exposure': -1.2, 'blacks': -100, 'shadows': -100, 'contrast': 100}}),
    # Hạ sáng: ĐẦU RA hết cháy dù nguồn JPEG đã mất chi tiết — đúng điều nhãn «ảnh đầu ra» nói.
    ('p1_hacuu', DEMO / 'demo_train_14.JPG', {'color': {'exposure': -1.0}}),
    ('p2_doichung', DEMO / 'demo_train_3.jpg.jpg', {}),
    ('icc_adobergb', ICC / 'goc_adobergb.png', {}),
    ('icc_srgb', ICC / 'goc_srgb.png', {}),
]
kq = {}
for ten, duong, params in VIEC:
    t0 = time.time()
    jpg, _meta = pipeline.render_preview(str(duong), params)
    (ra / f'{ten}.jpg').write_bytes(jpg)
    d = cv2.imdecode(np.frombuffer(jpg, np.uint8), cv2.IMREAD_COLOR)
    kq[ten] = {
        'nguon': duong.name, 'params': params, 'kho': [int(d.shape[1]), int(d.shape[0])], 'byte': len(jpg),
        'giay': round(time.time() - t0, 2),
        'cv2_soHi': int((d.max(2) >= 254).sum()), 'cv2_soLo': int((d.max(2) <= 1).sum()),
        'cv2_hi255': int((d.max(2) >= 255).sum()),
    }
    print(ten, kq[ten], flush=True)
# ĐỐI CHỨNG cho đường ICC: đếm «ngây thơ» trên pixel THÔ của file AdobeRGB (vứt hồ sơ màu) phải KHÁC
# con số đi qua đường được hỗ trợ — không thế thì cặp ảnh này không phân biệt được gì.
tho = cv2.imread(str(ICC / 'goc_adobergb.png'), cv2.IMREAD_COLOR)
tho_s = cv2.imread(str(ICC / 'goc_srgb.png'), cv2.IMREAD_COLOR)
kq['icc_doi_chung'] = {
    'adobergb_pixelTho_soHi254': int((tho.max(2) >= 254).sum()),
    'srgb_pixelTho_soHi254': int((tho_s.max(2) >= 254).sum()),
    'kho': [int(tho.shape[1]), int(tho.shape[0])],
}
print('icc_doi_chung', kq['icc_doi_chung'])
(ra / 'fixtures.json').write_text(json.dumps(kq, indent=1, ensure_ascii=False))
