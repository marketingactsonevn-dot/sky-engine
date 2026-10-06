# -*- coding: utf-8 -*-
"""
ÁP LỰC BỘ NHỚ CỦA MÁY (TAY-A12, chốt 26/09 — «xem trước thích nghi cho máy ít RAM») — hàm THUẦN stdlib, không cv2/numpy.

Tín hiệu ĐO, không đoán theo dung lượng RAM: macOS tự khai mức áp lực VM của cả máy (`kern.memorystatus_vm_pressure_level`
= 1 bình thường · 2 cảnh báo · 4 nguy — cùng con số mà vòng «Memory Pressure» của Activity Monitor tô xanh/vàng/đỏ) và tỉ lệ
bộ nhớ còn dùng được (`kern.memorystatus_level`, 0–100). Đọc bằng `sysctlbyname` (ctypes, ~µs), nhớ 1 s — đường nóng
`/preview` hỏi mỗi khung.

Ba bậc ra ngoài: 0 bình thường · 1 cảnh báo · 2 nguy. Không đọc được (không phải macOS) ⇒ 0 (hành vi cũ từng bit).
`RETOUCH_AP_LUC_RAM=0|1|2` THẮNG — cửa giả lập cho phép thử và kỹ thuật viên (máy 128 GB không bao giờ tự lên bậc 1, nên
không có cửa này thì không ai kiểm được nhánh máy nhỏ). Người dùng nhánh: `pipeline` (khổ khung tạm), `service` (số suất
xuất song song, hoãn ô 1:1 khi đang xuất). Không bậc nào tắt sửa ảnh, không bậc nào đổi khung nét/xuất.
"""
from __future__ import annotations

import ctypes
import ctypes.util
import os
import sys
import threading
import time

ENV = "RETOUCH_AP_LUC_RAM"
_NHO_S = 1.0
_KHOA = threading.Lock()
_NHO: dict = {"luc": -1e9, "v": None}
_LIBC = None


def _sysctl_int(ten: str) -> "int | None":
    global _LIBC
    if sys.platform != "darwin":
        return None
    try:
        if _LIBC is None:
            _LIBC = ctypes.CDLL(ctypes.util.find_library("c"), use_errno=True)
        v = ctypes.c_int64(0)
        n = ctypes.c_size_t(ctypes.sizeof(v))
        if _LIBC.sysctlbyname(ten.encode(), ctypes.byref(v), ctypes.byref(n), None, ctypes.c_size_t(0)) != 0:
            return None
        # sysctl trả int32 cho hai khoá này — đọc đúng số byte nó ghi.
        return int(v.value & 0xFFFFFFFF) if n.value == 4 else int(v.value)
    except Exception:  # noqa: BLE001 — thiếu libc/ký hiệu: coi như không đọc được
        return None


def doc() -> dict:
    """`{muc: 0|1|2, nguon: 'env'|'sysctl'|'khong-doc-duoc', vm: mức thô của macOS | None, conDung: % | None}`."""
    ep = os.environ.get(ENV, "").strip()
    if ep in ("0", "1", "2"):
        return {"muc": int(ep), "nguon": "env", "vm": None, "conDung": None}
    gio = time.monotonic()
    with _KHOA:
        if _NHO["v"] is not None and gio - _NHO["luc"] < _NHO_S:
            return dict(_NHO["v"])
    vm = _sysctl_int("kern.memorystatus_vm_pressure_level")
    con = _sysctl_int("kern.memorystatus_level")
    muc = 0 if vm is None or vm <= 1 else (1 if vm == 2 else 2)
    ra = {"muc": muc, "nguon": "sysctl" if vm is not None else "khong-doc-duoc", "vm": vm, "conDung": con}
    with _KHOA:
        _NHO.update(luc=gio, v=ra)
    return dict(ra)


def muc() -> int:
    return int(doc()["muc"])


if __name__ == "__main__":
    # Tự kiểm: cửa giả lập thắng; sysctl của máy này đọc ra một bậc hợp lệ.
    os.environ[ENV] = "2"
    assert doc() == {"muc": 2, "nguon": "env", "vm": None, "conDung": None}
    del os.environ[ENV]
    d = doc()
    assert d["muc"] in (0, 1, 2), d
    print("ok", d)
