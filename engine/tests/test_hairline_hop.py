#!/usr/bin/env python3
"""
MỌC GEODESIC TRONG HỘP PHẢI TRÙNG BIT VỚI MỌC TRÊN CẢ KHUNG — đối chứng 26/08/2026.

VÌ SAO CÓ FILE NÀY. `masks.hairline_reclaim` thu hồi dải chân tóc bằng bốn vòng
«nở rồi giao với vùng đủ điều kiện, giữ hạt gốc». Trước 26/08 bốn vòng ấy chạy trên CẢ khung
45 MP, và vì hạt gốc là toàn bộ mask da nên `core.dilate_ellipse` phải làm việc trên hộp bao
cỡ khuôn mặt (đo: 3 890 ms cho bốn vòng ở ảnh mặt to). Nay chúng chỉ chạy trong hộp bao của
`eligible` — hành lang chân tóc — nới đúng một bán kính.

Lập luận nằm trong docstring của `masks.moc_geodesic_mem`. File này là phần KIỂM: nó dựng lại
bản CŨ (nguyên văn phép tính trên cả khung) rồi bắt hai bên ra cùng một mảng, từng bit, trên
những hình dạng cố tình khó — hạt gốc rời rạc, vùng đủ điều kiện dính mép ảnh, vùng đủ điều
kiện chia làm hai cụm cách nhau xa hơn tầm mọc, và ca không mọc được gì.

Mask là thứ nhân vào MỌI phép chạm da, nên lệch một pixel ở đây là lệch ảnh giao khách —
đó là lý do ngưỡng ở đây là 0, không phải 1/255.

    engine/.venv/bin/python tests/test_hairline_hop.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from retouch.core import dilate_ellipse, feather  # noqa: E402
from retouch.masks import moc_geodesic_mem        # noqa: E402


def _ban_cu(cur: np.ndarray, eligible: np.ndarray, r: int, fk: int) -> np.ndarray | None:
    """Nguyên văn phép tính TRÊN CẢ KHUNG của bản trước 26/08 — thước để so."""
    if not eligible.any():
        return None
    cur8 = cur.astype(np.uint8)
    grown = cur8
    for _ in range(4):
        grown = cv2.bitwise_or(
            cv2.bitwise_and(dilate_ellipse(grown, r).astype(np.uint8), eligible), cur8)
    added = (grown > 0) & (eligible > 0)
    if not added.any():
        return None
    return feather(added.astype(np.float32), fk)


def _canh(h: int, w: int, hop, dac: bool = True) -> np.ndarray:
    m = np.zeros((h, w), np.uint8)
    y0, y1, x0, x1 = hop
    m[y0:y1, x0:x1] = 1
    if not dac:                       # đục lỗ cho mask rời rạc, giống mask thật
        rng = np.random.default_rng(3)
        m[y0:y1, x0:x1] &= (rng.random((y1 - y0, x1 - x0)) > 0.35).astype(np.uint8)
    return m


#: (tên, cur, eligible, r, fk) — mỗi ca nhắm một cách hộp có thể sai.
def _ca():
    H, W = 320, 400
    yield ("hành lang nằm giữa, hạt gốc là mảng lớn",
           _canh(H, W, (150, 300, 60, 340)), _canh(H, W, (90, 160, 80, 320)), 9, 11)
    yield ("hành lang DÍNH MÉP TRÊN của ảnh",
           _canh(H, W, (60, 300, 60, 340)), _canh(H, W, (0, 70, 0, 200)), 12, 15)
    yield ("hành lang dính MÉP PHẢI + mép dưới (có chồng lên hạt gốc)",
           _canh(H, W, (0, 260, 0, 300)), _canh(H, W, (250, 320, 280, 400)), 8, 9)
    yield ("hạt gốc RỜI RẠC (mask thật có lỗ)",
           _canh(H, W, (150, 300, 60, 340), dac=False),
           _canh(H, W, (90, 160, 80, 320)), 7, 9)
    yield ("hành lang XA hạt gốc hơn tầm mọc 4r — phải ra None cả hai bên",
           _canh(H, W, (280, 320, 0, 400)), _canh(H, W, (0, 30, 0, 400)), 5, 7)
    yield ("hành lang phủ KÍN khung (hộp = cả ảnh, không còn gì để cắt)",
           _canh(H, W, (150, 300, 60, 340)), np.ones((H, W), np.uint8), 6, 7)
    yield ("bán kính LỚN so với khung (lề tràn ra ngoài ảnh)",
           _canh(H, W, (140, 300, 60, 340)), _canh(H, W, (60, 150, 40, 360)), 45, 51)
    yield ("hành lang là HAI CỤM cách xa nhau",
           _canh(H, W, (150, 300, 60, 340)),
           (_canh(H, W, (100, 150, 0, 60)) | _canh(H, W, (100, 150, 340, 400))), 10, 13)
    # ── CA DUY NHẤT PHÂN BIỆT ĐƯỢC LỀ `r` VỚI LỀ `r − 1` (mũi soát thêm 26/08) ──────────────
    # Tám ca trên đều để hạt gốc là một MẢNG LỚN chồng hoặc kề sát hành lang, nên mọi pixel mép
    # hộp đã mọc được từ bên trong: đo thử thì bản cắt lề `r − 1` VÀ `r − 2` vẫn ra 0 pixel lệch
    # ở cả tám — tức lưới không canh chính con số mà cả lập luận dựa vào. Ở đây hạt gốc là một
    # CHẤM nằm NGOÀI hộp `eligible`, cách mép hộp ĐÚNG `r`: nó là nguồn duy nhất, và pixel mép
    # hộp chỉ với tới nó khi lát cắt còn giữ nó. Đối chứng đã chạy: lề `r` → 0 pixel lệch (thu
    # hồi 810 px), lề `r − 1` → `None` trong khi bản cả-khung thu hồi 810 px.
    yield ("hạt gốc là CHẤM ngoài hộp, cách mép hộp đúng r (canh chính con số lề)",
           _canh(H, W, (104, 106, 151, 153)), _canh(H, W, (100, 110, 100, 140)), 12, 9)


def test_moc_trong_hop_trung_bit_voi_ca_khung() -> None:
    for ten, cur, el, r, fk in _ca():
        moi = moc_geodesic_mem(cur > 0, el, r, fk)
        cu = _ban_cu(cur > 0, el, r, fk)
        if cu is None or moi is None:
            print(f"  {ten:56s} → cả hai {'None' if cu is None and moi is None else 'LỆCH'}")
            assert cu is None and moi is None, f"{ten}: một bên None, bên kia không"
            continue
        d = float(np.abs(moi - cu).max())
        n = int((moi != cu).sum())
        print(f"  {ten:56s} → max|Δ| {d:.3e} · px lệch {n}")
        assert n == 0, f"{ten}: {n} pixel lệch, max|Δ| {d}"


def test_ghi_vao_khung_co_san_khong_lam_ban_ngoai_hop() -> None:
    """`ra=` cho phép mượn khung 0 có sẵn — phải không để lại rác ngoài vùng thu hồi."""
    H, W = 200, 240
    cur = _canh(H, W, (100, 190, 40, 200))
    el = _canh(H, W, (60, 105, 60, 180))
    ra = np.zeros((H, W), np.float32)
    r1 = moc_geodesic_mem(cur > 0, el, 8, 9, ra=ra)
    r2 = moc_geodesic_mem(cur > 0, el, 8, 9)
    assert r1 is not None and r2 is not None
    assert r1 is ra, "phải ghi vào chính khung được đưa vào"
    assert int((r1 != r2).sum()) == 0, "mượn khung có sẵn cho kết quả khác khung tự cấp phát"
    print(f"  ghi vào khung mượn: 0 pixel lệch · tổng khác 0 {int((r1 > 0).sum())} px")


def main() -> int:
    hong = 0
    for ten, fn in sorted(globals().items()):
        if ten.startswith("test_") and callable(fn):
            print(f"\n▸ {ten}")
            try:
                fn()
                print("  ĐẠT")
            except AssertionError as e:
                hong += 1
                print(f"  HỎNG — {e}")
    print(f"\n{'ĐẠT' if not hong else f'HỎNG {hong} mục'}")
    return 1 if hong else 0


if __name__ == "__main__":
    raise SystemExit(main())
