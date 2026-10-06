"""
HUỶ HỢP TÁC CHO `/preview` THEO SỐ THẾ HỆ (HM-KT-06) — sổ các lượt xem trước ĐANG TÍNH.

VẤN ĐỀ: `AbortController` của app chỉ đóng socket, Python vẫn tính hết khung (doc đầu
`usePreviewScheduler.ts`). Một khung nét lỗi thời đang dựng GIỮ khoá phiên, nên khung chốt xếp sau
nó — cú buông tay, cú đổi ảnh, cú mở Xuất — phải chờ trọn phần còn lại: tới ~0,4–1,5 s trên ảnh
studio với công thức đầy đủ (đo `bench/do_khe_buoc.py`).

CÁCH: app đánh số mỗi lượt `/preview` bằng THẾ HỆ của chính nó (`job.gen` — tăng dần, cấp lúc
dispatch) và gửi kèm `theHe`. Engine ghi lượt vào sổ này suốt lúc dựng. `POST /preview-huy {theHe}`
bật cờ huỷ cho mọi lượt ĐANG TÍNH có số ≤ `theHe`; lượt ấy tự dừng ở RANH BƯỚC kế tiếp (lời `step()`
của `apply`, cùng móc mà đường xuất dùng làm điểm huỷ — `pipeline._moc_apply`) bằng `Cancelled`.

VÌ SAO LÀ SỔ LƯỢT ĐANG TÍNH chứ không phải «một con số thế hệ mới nhất» toàn tiến trình: `gen` của app
đếm lại từ 0 mỗi lần webview nạp lại. Một mức sàn toàn cục nhớ số cũ (500) sẽ giết MỌI lượt của app
vừa nạp lại (số 1, 2, …) — app chết đứng mà không có lỗi nào. Cờ nằm trên TỪNG LƯỢT đã ghi sổ trước
lúc lệnh huỷ tới, nên lượt tới SAU lệnh huỷ không bao giờ bị dính, bất kể số của nó.

VẮNG `theHe` (app cũ, lượt tương tác, làm ấm, `/jobs`) ⇒ không ghi sổ ⇒ `pipeline` dựng `progress` y như
trước (None khi thước bước tắt) ⇒ đường dựng không đổi một bit. Thuần thư viện chuẩn.
"""
from __future__ import annotations

import threading
from contextlib import contextmanager
from typing import Iterator

_KHOA = threading.Lock()
#: id(cờ) → cờ. Dict chứ không set: cờ là object thường, và sổ phải xoá đúng cái đã ghi.
_DANG_TINH: dict[int, "Co"] = {}


class Co:
    """Cờ huỷ của MỘT lượt xem trước. `huy` chỉ đổi False → True, một chiều, dưới `_KHOA`;
    luồng dựng đọc không khoá (gán bool là nguyên tử trong CPython) ở mỗi ranh bước."""

    __slots__ = ("the_he", "huy")

    def __init__(self, the_he: int) -> None:
        self.the_he = int(the_he)
        self.huy = False


def huy(the_he: int) -> int:
    """Bật cờ huỷ cho mọi lượt ĐANG TÍNH có số ≤ `the_he`. Trả số lượt vừa bị bật (0 = không lượt nào —
    lượt ấy đã xong, hoặc chưa từng ghi sổ). Không chặn, không chờ: lượt bị huỷ tự dừng ở ranh bước kế."""
    n = 0
    with _KHOA:
        for co in _DANG_TINH.values():
            if co.the_he <= the_he and not co.huy:
                co.huy = True
                n += 1
    return n


def so_dang_tinh() -> int:
    """Số lượt đang ghi sổ — cho test và chẩn đoán."""
    with _KHOA:
        return len(_DANG_TINH)


@contextmanager
def luot(the_he: int) -> Iterator["Co | None"]:
    """Ghi sổ một lượt trong suốt khối `with`. `the_he <= 0` (app không gửi số) ⇒ không ghi sổ, trả None."""
    if the_he <= 0:
        yield None
        return
    co = Co(the_he)
    with _KHOA:
        _DANG_TINH[id(co)] = co
    try:
        yield co
    finally:
        with _KHOA:
            _DANG_TINH.pop(id(co), None)
