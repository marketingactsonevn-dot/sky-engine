#!/usr/bin/env python3
"""
DỰNG LẠI fixture `mat_pd.jpg` từ nguồn công khai (TAY-C9, chốt 26/09) — nguồn, giấy phép, băm: `NGUON.md` cùng thư mục.

Ảnh gốc: chân dung chính thức NASA (miền công cộng, PD-USGov-NASA) trên Wikimedia Commons, GHIM bằng sha256.
Cắt hộp cố định rồi thu INTER_AREA về 713×1069 — đúng khổ + khung (IPD ≈ 0,2 bề rộng, tâm mặt ở ~⅓ cao) của
fixture riêng cũ `mat_demo.jpg` (không bao giờ commit) để các test dán/thu theo khổ cũ khỏi đổi hình học.

Bản đã commit là CHUẨN; script này chứng minh nó tái lập được. Mã hoá JPEG của OpenCV khác phiên bản có thể ra
byte khác ⇒ so bằng PIXEL (lệch ≤ 2/255 ⇒ cùng ảnh), không bắt byte trùng.

Chạy:  engine/.venv/bin/python tests/fixtures/lay_mat_pd.py [--ghi]    (không `--ghi` = chỉ so với bản đã commit)
"""
from __future__ import annotations

import argparse
import hashlib
import ssl
import sys
import urllib.request
from pathlib import Path

import certifi
import cv2
import numpy as np

URL = "https://upload.wikimedia.org/wikipedia/commons/d/dc/Jasmin_Moghbeli_official_portrait.jpg"
SHA256_GOC = "2cf379a9e6f6bce0e5a320b623895c56601ca378806e5d83a11a5a7592766677"   # 4800×6000, 3 282 419 B
HOP = (1145, 72, 2474, 3710)          # x, y, rộng, cao trên ảnh gốc
KHO = (713, 1069)
RA = Path(__file__).resolve().parent / "mat_pd.jpg"


def dung() -> np.ndarray:
    # User-Agent CHUNG, cố ý không mang email/tên/định danh người nào (L2, 27/09): chính sách UA của Wikimedia gợi ý
    # kèm địa chỉ liên hệ — KHÔNG làm theo. Một request 26/09 (gọi tay, ngoài script này) đã gửi email của Boss trong
    # header này; request ấy không rút lại được — sửa script chỉ chặn lần sau.
    req = urllib.request.Request(URL, headers={"User-Agent": "sky-engine-fixture/1"})
    # Python của python.org không đọc kho chứng chỉ macOS ⇒ dùng bó `certifi` của venv.
    with urllib.request.urlopen(req, timeout=120, context=ssl.create_default_context(cafile=certifi.where())) as r:
        b = r.read()
    h = hashlib.sha256(b).hexdigest()
    if h != SHA256_GOC:
        sys.exit(f"sha256 ảnh gốc lệch: {h} ≠ {SHA256_GOC} — nguồn đã đổi, KHÔNG dựng")
    goc = cv2.imdecode(np.frombuffer(b, np.uint8), cv2.IMREAD_COLOR)
    x, y, w, hh = HOP
    return cv2.resize(goc[y:y + hh, x:x + w], KHO, interpolation=cv2.INTER_AREA)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ghi", action="store_true", help="ghi đè mat_pd.jpg (chỉ khi dựng lần đầu)")
    ghi = ap.parse_args().ghi
    moi = dung()
    if ghi:
        cv2.imwrite(str(RA), moi, [cv2.IMWRITE_JPEG_QUALITY, 95])
        print(f"đã ghi {RA.name} · sha256 {hashlib.sha256(RA.read_bytes()).hexdigest()}")
        return 0
    cu = cv2.imread(str(RA))
    if cu is None:
        sys.exit(f"thiếu {RA.name}")
    lech = np.abs(cu.astype(np.int16) - cv2.imdecode(cv2.imencode(".jpg", moi, [cv2.IMWRITE_JPEG_QUALITY, 95])[1],
                                                       cv2.IMREAD_COLOR).astype(np.int16))
    print(f"lệch pixel so với bản đã commit: max {int(lech.max())}/255 · trung bình {lech.mean():.4f}")
    return 0 if lech.max() <= 2 else 1


if __name__ == "__main__":
    sys.exit(main())
