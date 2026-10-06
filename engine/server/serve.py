#!/usr/bin/env python3
"""
Điểm khởi chạy dịch vụ Retouch.

    python -m server.serve --bind 127.0.0.1 --port 0

Cùng lệnh với FastCut::Engine (`server/serve.py` bên đó), để hai app gộp lại thì tầng khởi
chạy không phải đổi.

`--port 0` cho hệ điều hành chọn cổng rảnh; tiến trình cha đọc dòng
`RETOUCH_SERVICE_READY http://host:port` trên stdout để biết cổng thật. Cố định một cổng là
xung đột với chính mình khi mở hai cửa sổ, hoặc với một app khác trên máy người dùng.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

# Chạy được cả `python -m server.serve` (từ thư mục engine) lẫn `python server/serve.py`.
# Không có dòng này thì `import service` không resolve ở cách gọi thứ hai.
_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

# Console Windows mặc định không phải UTF-8 — in tiếng Việt sẽ ném UnicodeEncodeError và
# dịch vụ chết ngay dòng log đầu tiên.
if os.name == "nt":
    for _s in (sys.stdout, sys.stderr):
        try:
            _s.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

# =================================================================================================
# TRẦN LUỒNG — PHẢI ĐẶT Ở ĐÂY, TRƯỚC MỌI `import` NẶNG
# =================================================================================================
#
# ĐIỀU NGƯỜI DÙNG THẤY: mở hai cửa sổ app, hoặc vừa xuất một mẻ vừa kéo thanh trượt ở ảnh khác,
# thì cả hai bên đều chậm hơn khi làm một mình. Nguyên nhân không phải máy yếu: mỗi tiến trình
# engine tưởng cả máy là của riêng nó. OpenCV lấy hết nhân, `core.POOL` lấy thêm, onnxruntime
# lấy thêm nữa. Hai tiến trình như vậy là hơn hai chục luồng tranh mười nhân — hệ điều hành đổi
# ngữ cảnh liên tục và KHÔNG AI xong sớm hơn.
#
# VÌ SAO PHẢI Ở ĐÂY chứ không trong `service.py`: OpenBLAS, OpenMP và onnxruntime đọc mấy biến
# môi trường dưới đây ĐÚNG MỘT LẦN, lúc thư viện được nạp. Đặt sau `import cv2` là đặt vào chỗ
# không ai còn đọc — thứ hỏng im lặng nhất: không lỗi, không log, chỉ là trần không có tác dụng.
#
# TRẦN MẶC ĐỊNH = SỐ NHÂN HIỆU NĂNG, không phải "một nửa số nhân". Trường hợp thường gặp nhất
# vẫn là một lượt, một ảnh — hạ trần ở đó là mất tốc độ thật, và đó không phải thứ đang chữa.
# Trên Apple Silicon, hai nhân tiết kiệm điện chạy chậm hơn nhiều lần, nên ném việc cho chúng
# trong một phép có rào đồng bộ chỉ khiến tám nhân nhanh ngồi chờ. Máy khác thì lùi về
# "tổng nhân trừ hai" — vẫn chừa chỗ cho giao diện và cho tiến trình engine thứ hai.
def _thread_cap() -> int:
    raw = (os.environ.get("RETOUCH_THREADS") or "").strip()
    total = os.cpu_count() or 4
    if raw:
        try:
            n = int(raw)
            if n >= 1:
                return min(n, total)
        except ValueError:
            pass
    if sys.platform == "darwin":
        try:
            import subprocess
            v = int(subprocess.run(["sysctl", "-n", "hw.perflevel0.logicalcpu"],
                                   capture_output=True, text=True, timeout=2).stdout.strip())
            if 1 <= v <= total:
                return v
        except Exception:
            pass
    return max(2, total - 2)


_CAP = _thread_cap()
os.environ["RETOUCH_THREADS"] = str(_CAP)          # để `retouch.core` dùng ĐÚNG con số này
for _var in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS",
             "NUMEXPR_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ.setdefault(_var, str(_CAP))

# =================================================================================================
# LOG SỚM — TRƯỚC KHI `service.log()` CÓ MẶT (SH-06, 22/08)
# =================================================================================================
# Engine chết lúc `from service import main` (file server/*.py hỏng sau một lần cài đè, framework
# Python thiếu thư viện chuẩn, site-packages mất…) thì traceback chỉ ra stderr — và `engine.log`,
# file README bảo người dùng gửi kèm khi báo lỗi, KHÔNG có một dòng nào của phiên đó. Vỏ app
# (lib.rs) nay hứng stderr vào `engine-stderr.log`, nhưng engine.log vẫn phải tự nói «tôi chết
# ở đâu» — đó là file duy nhất ai cũng biết đường tới.
#
# Thư mục là bản CHÉP của `service._user_data_dir()` (không import được service — chính nó
# đang hỏng). `RETOUCH_LOG_DIR` là cửa cho phép thử, không dành cho người dùng.
#
# MÃ THOÁT 87 = «chết lúc nạp service» — phân biệt với 86 (shim: thiếu Python 3.12) và với
# mã 1 chung chung; lib.rs dịch mã này thành câu cho Header.
EXIT_BOOT_IMPORT = 87


def _thu_muc_log() -> Path:
    if os.environ.get("RETOUCH_LOG_DIR"):
        return Path(os.environ["RETOUCH_LOG_DIR"])
    if sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support" / "RetouchEngine"
    elif sys.platform.startswith("win"):
        base = Path(os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")) / "RetouchEngine"
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")) / "retouch-engine"
    return base / "logs"


def _ghi_log_som(msg: str) -> None:
    """In stderr VÀ nối vào engine.log (cùng khuôn dòng với `service.log`). Nuốt mọi lỗi ghi —
    log là đường phụ, không được phép che mất traceback gốc đang in ra stderr."""
    try:
        print(msg, file=sys.stderr, flush=True)
    except Exception:  # noqa: BLE001
        pass
    try:
        import time
        d = _thu_muc_log()
        d.mkdir(parents=True, exist_ok=True)
        with (d / "engine.log").open("a", encoding="utf-8") as fh:
            for line in msg.rstrip("\n").split("\n"):
                fh.write(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {line}\n")
    except Exception:  # noqa: BLE001
        pass


def _nap_service():
    """`from service import main` có lưới: nổ ở đâu cũng để lại traceback trong engine.log."""
    try:
        from service import main  # noqa: E402
        return main
    except BaseException:  # noqa: BLE001 — SystemExit/KeyboardInterrupt lúc import cũng là «chết lúc nạp»
        import traceback
        _ghi_log_som(
            "[boot] engine chết lúc nạp server/service.py — build "
            f"{os.environ.get('SKY_BUILD', '?')} · python {sys.version.split()[0]} · {sys.executable}\n"
            + traceback.format_exc()
        )
        raise SystemExit(EXIT_BOOT_IMPORT)


# =================================================================================================
# TRẦN PHIÊN THEO RAM MÁY (hiệu năng 04/09) — đọc `sysctl hw.memsize` MỘT LẦN, TRƯỚC
# khi nạp service: `pipeline._SESSION_LIMIT` đọc env lúc import. ≤ 16 GB ⇒ 4 phiên thay vì 6.
# `retouch.ramtran` thuần stdlib (không cv2) nên đứng trước import nặng vẫn an toàn; nổ thì
# pipeline tự đọc RAM lấy, không có gì để chết ở đây.
# =================================================================================================
if str(_HERE.parent) not in sys.path:
    sys.path.insert(0, str(_HERE.parent))
try:
    from retouch import ramtran as _ramtran
    _RAM = _ramtran.dat_env_luc_boot()
except Exception:  # noqa: BLE001
    _RAM = None

main = _nap_service()

if __name__ == "__main__":
    # OpenCV có bộ điều phối luồng RIÊNG, không đọc `OMP_NUM_THREADS` khi build bằng backend
    # mặc định — nên phải gọi thẳng. Sau `import` là đúng lúc: `setNumThreads` có hiệu lực cho
    # mọi lời gọi sau đó, khác hẳn mấy biến môi trường ở trên.
    try:
        import cv2
        cv2.setNumThreads(_CAP)
    except Exception:
        pass
    try:
        sys.exit(main())
    except SystemExit:
        raise
    except BaseException:  # noqa: BLE001
        # Nổ trong serve() trước READY (cổng không bind được, signal handler lỗi…) — cùng lưới.
        import traceback
        _ghi_log_som("[boot] engine chết trước khi sẵn sàng\n" + traceback.format_exc())
        raise SystemExit(EXIT_BOOT_IMPORT)
