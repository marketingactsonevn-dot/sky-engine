#!/usr/bin/env python3
"""
BẪY §C-21 — engine chạy `--parent-watch` phải TỰ TẮT khi tiến trình cha chết (ống stdin đóng).

    engine/.venv/bin/python -m pytest engine/tests/test_tu_tat_theo_cha.py -q

Luật có hai vế: launcher (app Tauri `lib.rs`, `app/scripts/dev.mjs`) giữ ống stdin, engine chạy với
`--parent-watch`. File này canh vế ENGINE bằng tiến trình THẬT, đúng lệnh app dùng
(`python -m server.serve --bind 127.0.0.1 --port 0 --parent-watch`, cwd = `engine/`):

  1. có cờ, cha đóng stdin ⇒ tiến trình thoát mã 0 trong `HAN_THOAT_S` và cổng đóng theo;
  2. ĐỐI CHỨNG — không cờ, cha đóng stdin ⇒ tiến trình VẪN SỐNG sau gấp đôi thời gian ca 1 đã cần
     (sàn `SAN_DOI_CHUNG_S`). Thiếu ca này thì ca 1 xanh cả khi engine chết vì một lý do khác
     (boot hỏng, stdout vỡ) — tức gate xanh mà không đo cái cờ.

`HAN_THOAT_S` = lưới cứng 6 s của `_shutdown_soon` + 2 s: đường sạch (httpd.shutdown → os._exit)
đo 23/09 là 0,17–0,23 s trên engine đang phục vụ, nhưng lời hứa của engine là «không quá lưới
cứng», nên hạn đặt theo lời hứa. Đối chứng đỏ đã chạy 23/09: bỏ `--parent-watch` khỏi ca 1 ⇒ ĐỎ
sau 8 s.

Mọi tiến trình con chạy trong nhóm riêng và bị giết cả nhóm ở `finally` — một bài kiểm tự tắt mà
tự để rò tiến trình là tự vả vào chính luật nó canh.
"""
from __future__ import annotations

import os
import queue
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

import pytest

ENGINE = Path(__file__).resolve().parents[1]

HAN_THOAT_S = 8.0
HAN_READY_S = 90.0
SAN_DOI_CHUNG_S = 2.0
READY = "RETOUCH_SERVICE_READY http://"


class _Engine:
    """Một tiến trình `server.serve` thật; stdout được hút liên tục để ống không đầy mà chặn con."""

    def __init__(self, co_co: bool) -> None:
        lenh = [sys.executable, "-u", "-m", "server.serve", "--bind", "127.0.0.1", "--port", "0"]
        if co_co:
            lenh.append("--parent-watch")
        env = dict(os.environ, RETOUCH_THREADS="2")
        self.p = subprocess.Popen(
            lenh, cwd=str(ENGINE), env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, start_new_session=(os.name == "posix"))
        self.dong: queue.Queue[str] = queue.Queue()
        self.nhat_ky: list[str] = []
        threading.Thread(target=self._hut, daemon=True).start()

    def _hut(self) -> None:
        for raw in iter(self.p.stdout.readline, b""):
            s = raw.decode("utf-8", "replace").rstrip()
            self.nhat_ky.append(s)
            self.dong.put(s)

    def cho_ready(self) -> int:
        """Chờ dòng READY, trả cổng thật."""
        het = time.monotonic() + HAN_READY_S
        while time.monotonic() < het:
            if self.p.poll() is not None:
                break
            try:
                s = self.dong.get(timeout=0.2)
            except queue.Empty:
                continue
            if s.startswith(READY):
                return int(s.rsplit(":", 1)[1])
        raise AssertionError("engine không in READY — nhật ký:\n" + "\n".join(self.nhat_ky[-30:]))

    def giet(self) -> None:
        """Giết CẢ NHÓM (kể cả cháu nếu có), rồi gặt con."""
        try:
            if os.name == "posix":
                os.killpg(self.p.pid, signal.SIGKILL)
            elif self.p.poll() is None:
                self.p.kill()
        except (ProcessLookupError, PermissionError):
            pass
        try:
            self.p.wait(timeout=5)
        except subprocess.TimeoutExpired:
            pass


def _dang_phuc_vu(port: int) -> None:
    """Một GET /health trả 200 — chắc chắn vòng `serve_forever` ĐÃ chạy trước khi «cha chết».

    Đóng stdin ngay sau dòng READY là thử một ca dễ hơn thật: `httpd.shutdown()` đến trước
    `serve_forever` thì vòng ấy thoát ngay lượt đầu (đo 0,004 s), còn engine đang phục vụ thì phải
    đợi vòng `select` (≤ 0,5 s) nhận cờ tắt — ca của app thật."""
    with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=60) as r:
        assert r.status == 200, r.status


def _cong_dong(port: int) -> bool:
    try:
        socket.create_connection(("127.0.0.1", port), timeout=1).close()
        return False
    except OSError:
        return True


def _thoat_sau_khi_dong_stdin() -> float:
    """Ca 1. Trả số giây từ lúc đóng stdin tới lúc tiến trình thoát."""
    e = _Engine(co_co=True)
    try:
        port = e.cho_ready()
        _dang_phuc_vu(port)
        t0 = time.monotonic()
        e.p.stdin.close()                    # «tiến trình cha chết» — đúng thứ kernel làm với ống
        try:
            rc = e.p.wait(timeout=HAN_THOAT_S)
        except subprocess.TimeoutExpired:
            raise AssertionError(
                f"--parent-watch: đóng stdin {HAN_THOAT_S:.0f} s mà engine chưa thoát — nhật ký:\n"
                + "\n".join(e.nhat_ky[-20:])) from None
        dt = time.monotonic() - t0
        assert rc == 0, (f"engine thoát mã {rc} (không sạch) — nhật ký:\n"
                         + "\n".join(e.nhat_ky[-20:]))
        assert _cong_dong(port), f"engine đã thoát mà cổng {port} còn nhận kết nối"
        return dt
    finally:
        e.giet()


_DO: dict[str, float] = {}


def test_co_parent_watch_dong_stdin_thi_tu_tat():
    _DO["thoat_s"] = _thoat_sau_khi_dong_stdin()


def test_doi_chung_khong_co_thi_van_song():
    cho = max(SAN_DOI_CHUNG_S, 2.0 * _DO.get("thoat_s", SAN_DOI_CHUNG_S))
    e = _Engine(co_co=False)
    try:
        _dang_phuc_vu(e.cho_ready())
        e.p.stdin.close()
        time.sleep(cho)
        assert e.p.poll() is None, (
            f"KHÔNG có --parent-watch mà engine vẫn chết sau khi đóng stdin (mã {e.p.returncode}) "
            "— ca có cờ không còn chứng minh được gì. Nhật ký:\n" + "\n".join(e.nhat_ky[-20:]))
    finally:
        e.giet()


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
