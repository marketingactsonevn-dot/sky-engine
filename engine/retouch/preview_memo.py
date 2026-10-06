"""Đệm một đoạn da trên một phiên preview. Bỏ đệm không đổi pixel hay đường export."""
from __future__ import annotations

import threading
import numpy as np


class MemoAnh:
    """Một ô, tối đa 64 MiB. So đầy đủ ảnh đầu vào; không băm thưa và không lấy gần đúng."""
    def __init__(self, max_bytes: int = 64 * 1024 * 1024):
        self.max_bytes = max_bytes
        self.src = self.out = None
        self.key = None
        self.pending = False
        self.active = True
        self._lock = threading.Lock()

    def get(self, src, key):
        with self._lock:
            if self.active and self.key == key and self.src is not None and np.array_equal(self.src, src):
                return self.out, self.pending
        return None

    def put(self, src, out, key, pending=False):
        # Chỉ copy vùng mặt, không giữ view trỏ về cả ảnh. Quá trần thì chạy bình thường.
        if src.nbytes + out.nbytes > self.max_bytes:
            self.clear()
            return
        a, b = src.copy(), out.copy()
        a.flags.writeable = b.flags.writeable = False
        with self._lock:
            if self.active:
                self.src, self.out, self.key, self.pending = a, b, key, bool(pending)

    def activate(self):
        with self._lock:
            self.active = True

    def clear(self):
        with self._lock:
            self.src = self.out = self.key = None
            self.pending = False
            self.active = False

    def nbytes(self):
        with self._lock:
            return sum(a.nbytes for a in (self.src, self.out) if a is not None)
