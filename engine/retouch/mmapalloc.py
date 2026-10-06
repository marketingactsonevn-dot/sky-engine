# -*- coding: utf-8 -*-
"""
Cắm bộ cấp phát mmap cho MẢNG LỚN của numpy (EN-03, 22/08/2026) — xem `native/mmap_alloc.c`.

VẤN ĐỀ NGƯỜI DÙNG THẤY: xuất xong một lô, engine NGỒI KHÔNG vẫn giữ 9–10 GB (Activity Monitor),
`/cache/drop` báo đã nhả mà con số không xuống — trông như rò RAM. Thật ra là libmalloc macOS 26
giữ lại mọi khối lớn đã free, không trả hệ điều hành (bằng chứng đo trong file C). Máy 16–24 GB
mở thêm Lightroom là swap.

CÁCH CẮM: numpy ≥ 1.22 cho thay bộ cấp phát dữ liệu qua `PyDataMem_SetHandler` (C-API, KHÔNG
có API Python). Ta lấy con trỏ hàm từ bảng `_ARRAY_API` (capsule numpy xuất ra cho extension)
ở chỉ số 304/305 — ghim theo numpy 2.0.2 của venv (`bootstrap.py` ghim phiên bản), và TỰ KIỂM
trước khi tin: gọi GetHandler (305) phải trả capsule tên «mem_handler» có name
«default_allocator»; sai là không cắm, engine chạy như cũ. Handler là CONTEXTVAR theo luồng,
nên phải cắm ở MỌI luồng: bọc `threading.Thread._bootstrap_inner` để luồng mới nào cũng cắm
trước khi chạy; luồng chính cắm ngay lúc `install()`.

AN TOÀN: mảng numpy nhớ handler của chính nó → free luôn về đúng bộ cấp phát, kể cả khi
handler của luồng đã đổi. Ngưỡng 32 MB (chỉnh qua RETOUCH_MMAP_THRESHOLD_MB) nằm trên mọi mảng
preview 1600 px nên đường kéo thanh không đổi một micro giây. Tắt: RETOUCH_MMAP_ALLOC=0.

ĐO 22/08 (demo_train_13 45 MP, preset nặng, `tests/test_ram_xuat.py`): RSS đỉnh 10,4 GB → ~6,5 GB,
RSS sau khi xuất xong 10,2 GB → ~2,4 GB; thời gian +~10 % (page-fault lần chạm đầu).
"""
from __future__ import annotations

import ctypes
import logging
import os
import sys
import threading
from pathlib import Path

_LOG = logging.getLogger(__name__)

_LIB: "ctypes.CDLL | None" = None
_HANDLER = None          # PyDataMem_Handler — PHẢI sống mãi (numpy giữ con trỏ thô vào nó)
_CAPSULE = None          # capsule «mem_handler» bọc _HANDLER
_SET = None              # PyDataMem_SetHandler
_DA_CAM = False
_LOCK = threading.Lock()


class _Allocator(ctypes.Structure):
    _fields_ = [("ctx", ctypes.c_void_p),
                ("malloc", ctypes.c_void_p),
                ("calloc", ctypes.c_void_p),
                ("realloc", ctypes.c_void_p),
                ("free", ctypes.c_void_p)]


class _Handler(ctypes.Structure):
    _fields_ = [("name", ctypes.c_char * 127),
                ("version", ctypes.c_uint8),
                ("allocator", _Allocator)]


def _duong_dylib() -> Path:
    return Path(__file__).resolve().parent / "native" / "libmmapalloc.dylib"


def kha_dung() -> bool:
    return sys.platform == "darwin" and _duong_dylib().is_file() \
        and os.environ.get("RETOUCH_MMAP_ALLOC", "1") != "0"


def _bang_api():
    """Bảng con trỏ C-API của numpy — `_ARRAY_API` là capsule không tên."""
    import numpy._core._multiarray_umath as mu
    cap = mu._ARRAY_API
    get = ctypes.pythonapi.PyCapsule_GetPointer
    get.restype = ctypes.c_void_p
    get.argtypes = [ctypes.py_object, ctypes.c_char_p]
    base = get(cap, None)
    if not base:
        raise RuntimeError("_ARRAY_API rỗng")
    return ctypes.cast(base, ctypes.POINTER(ctypes.c_void_p))


def _ten_handler(capsule) -> str:
    get = ctypes.pythonapi.PyCapsule_GetPointer
    get.restype = ctypes.c_void_p
    get.argtypes = [ctypes.py_object, ctypes.c_char_p]
    p = get(capsule, b"mem_handler")
    return ctypes.cast(p, ctypes.POINTER(_Handler)).contents.name.decode("ascii", "replace")


_LUONG = threading.local()


def _cam_luong_nay() -> None:
    """Đặt handler cho luồng hiện tại (contextvar)."""
    if _SET is not None and _CAPSULE is not None:
        _SET(_CAPSULE)
        _LUONG.da_cam = True


def dam_bao_luong() -> None:
    """
    Gọi ở đầu các cửa nặng (`render_file`, `render_tile`, `session_for`): luồng sinh ra TRƯỚC
    lúc `install()` (worker `JOBS`, kết nối keep-alive mở sớm) chưa có handler trong contextvar
    của nó — đặt một lần cho luồng đó rồi thôi (thread-local, ~100 ns mỗi lần kiểm).
    """
    if _DA_CAM and not getattr(_LUONG, "da_cam", False):
        try:
            _cam_luong_nay()
        except Exception:                          # noqa: BLE001
            _LUONG.da_cam = True                   # không thử lại mãi trong luồng này


def install(threshold_mb: int | None = None) -> bool:
    """
    Cắm bộ cấp phát. Trả True nếu đã cắm (hoặc cắm từ trước); False = không cắm được,
    engine chạy y như cũ — KHÔNG ném, đây là tối ưu, không phải tính năng.
    """
    global _LIB, _HANDLER, _CAPSULE, _SET, _DA_CAM
    with _LOCK:
        if _DA_CAM:
            return True
        if not kha_dung():
            return False
        try:
            import numpy as np
            if not np.__version__.startswith("2."):
                _LOG.info("mmapalloc: numpy %s không phải 2.x — không cắm", np.__version__)
                return False
            api = _bang_api()
            getf = ctypes.PYFUNCTYPE(ctypes.py_object)(api[305])            # PYFUNCTYPE: GIỮ GIL (C-API)
            setf = ctypes.PYFUNCTYPE(ctypes.py_object, ctypes.py_object)(api[304])
            mac_dinh = getf()
            if _ten_handler(mac_dinh) != "default_allocator":
                _LOG.warning("mmapalloc: chỉ số C-API không khớp (GetHandler trả %r) — không cắm",
                             _ten_handler(mac_dinh))
                return False

            lib = ctypes.CDLL(str(_duong_dylib()))
            mb = threshold_mb or int(os.environ.get("RETOUCH_MMAP_THRESHOLD_MB", "32"))
            lib.rt_set_threshold.argtypes = [ctypes.c_size_t]
            lib.rt_set_threshold(int(mb) << 20)
            lib.rt_live_bytes.restype = ctypes.c_size_t
            lib.rt_calls.restype = ctypes.c_size_t

            h = _Handler()
            h.name = b"retouch_mmap"
            h.version = 1
            h.allocator.ctx = None
            h.allocator.malloc = ctypes.cast(lib.rt_malloc, ctypes.c_void_p).value
            h.allocator.calloc = ctypes.cast(lib.rt_calloc, ctypes.c_void_p).value
            h.allocator.realloc = ctypes.cast(lib.rt_realloc, ctypes.c_void_p).value
            h.allocator.free = ctypes.cast(lib.rt_free, ctypes.c_void_p).value

            new = ctypes.pythonapi.PyCapsule_New
            new.restype = ctypes.py_object
            new.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_void_p]
            cap = new(ctypes.addressof(h), b"mem_handler", None)

            _LIB, _HANDLER, _CAPSULE, _SET = lib, h, cap, setf
            _cam_luong_nay()

            # Mọi luồng MỚI cũng phải cắm: contextvar không truyền sang luồng con (3.12).
            goc = threading.Thread._bootstrap_inner

            def _bootstrap_inner(self):           # noqa: ANN001
                try:
                    _cam_luong_nay()
                except Exception:                  # noqa: BLE001
                    pass
                return goc(self)
            threading.Thread._bootstrap_inner = _bootstrap_inner      # type: ignore[attr-defined]

            # Tự kiểm: mảng lớn phải đi mmap, mảng nhỏ thì không.
            n0 = lib.rt_calls()
            a = np.empty((mb << 20) // 4 + 16, np.float32)
            b = np.empty(1024, np.float32)
            ok = lib.rt_calls() == n0 + 1
            del a, b
            if not ok or lib.rt_live_bytes() != 0:
                _LOG.warning("mmapalloc: tự kiểm hỏng (calls %d→%d, live %d) — vẫn để cắm nhưng báo",
                             n0, lib.rt_calls(), lib.rt_live_bytes())
            _DA_CAM = True
            _LOG.info("mmapalloc: đã cắm, ngưỡng %d MB", mb)
            return True
        except Exception as exc:                   # noqa: BLE001
            _LOG.warning("mmapalloc: không cắm được (%s: %s) — engine chạy như cũ",
                         type(exc).__name__, exc)
            return False


def live_bytes() -> int:
    """Byte đang nằm trong mảng mmap (0 khi không cắm) — cho `/cache` và test."""
    return int(_LIB.rt_live_bytes()) if _LIB is not None else 0


def da_cam() -> bool:
    return _DA_CAM
