# -*- coding: utf-8 -*-
"""
TRẦN PHIÊN THEO RAM MÁY (hiệu năng 04/09) — hàm THUẦN, KHÔNG import cv2/numpy.

`server/serve.py` đọc RAM máy MỘT LẦN lúc boot (`sysctl hw.memsize` trên macOS, fallback
`os.sysconf`) rồi đặt `RETOUCH_SESSION_LIMIT`; `pipeline._SESSION_LIMIT` đọc từ đây lúc import.
Máy ≤ 16 GiB giữ 4 phiên thay vì 6: §K10 đo một phiên nét 1600 tới 221,58 MB — sáu phiên là
vượt xa trần tổng 480 MB của `masks._TRAN_TONG_BYTES`, và vòng dọn theo trần phải vét liên tục.

KHÔNG đụng `_CACHE_OWNER_LIMIT` (K5), `_GPU_LOCK` (K8), `move_to_end` (K10) — file này chỉ
chọn MỘT con số, và con số ấy đi ra `/health` + `/cache` để app nói đúng «chế độ 16 GB».
"""
from __future__ import annotations

import functools
import os
import subprocess
import sys
from typing import Mapping

GIB = 1024 ** 3
#: `hw.memsize` của máy 16 GB là ĐÚNG 17 179 869 184 — so «≤» ở đây là so bằng với máy 16 GB.
NGUONG_16GB = 16 * GIB
PHIEN_MAY_NHO = 4
PHIEN_MAC_DINH = 6
#: serve.py đặt lúc boot; người/test đặt trước thì THẮNG (setdefault).
ENV_LIMIT = "RETOUCH_SESSION_LIMIT"
#: Số byte RAM đã đọc lúc boot — /health và /cache khai lại cùng một con số, không đọc lại.
ENV_RAM = "RETOUCH_RAM_BYTES"


@functools.lru_cache(maxsize=1)
def doc_ram_bytes() -> int:
    """RAM vật lý (byte); 0 = không đọc được. Nhớ kết quả: gọi nhiều lần cũng chỉ một lần sysctl."""
    if sys.platform == "darwin":
        try:
            out = subprocess.run(["sysctl", "-n", "hw.memsize"], capture_output=True,
                                 text=True, timeout=2).stdout.strip()
            v = int(out)
            if v > 0:
                return v
        except Exception:  # noqa: BLE001 — thiếu sysctl/timeout: rơi xuống fallback
            pass
    try:
        v = int(os.sysconf("SC_PAGE_SIZE")) * int(os.sysconf("SC_PHYS_PAGES"))
        if v > 0:
            return v
    except (ValueError, OSError, AttributeError):
        pass
    return 0


def gioi_han_phien(ram_bytes: int) -> int:
    """≤ 16 GiB (hoặc KHÔNG đọc được = 0, chọn phía an toàn) ⇒ 4; lớn hơn ⇒ 6."""
    return PHIEN_MAY_NHO if ram_bytes <= NGUONG_16GB else PHIEN_MAC_DINH


#: SỐ SUẤT XUẤT CHẠY CÙNG LÚC TRONG MỘT LÔ (C09, 12/09) — `server/service._render_batch` đọc.
#:
#: VÌ SAO THEO RAM chứ không theo số lõi: đo `bench/do_xuat_song_song.py` (3 ảnh 44,76 MP, máy
#: 18 lõi) cho nối tiếp 32,55 s · footprint đỉnh 8 244 MB, còn 3 LUỒNG 15,54 s (2,09×) ·
#: footprint đỉnh 9 909 MB. Tức thời gian mua được bằng RAM: nền một ảnh 45 MP đã 8,2 GB, mỗi
#: suất thêm chỉ ~0,8 GB — rẻ trên máy lớn, nhưng máy 16 GB thì nền ấy ĐÃ sát trần
#: (WS-RETOUCH: «máy 16 GB vẫn sát trần với ảnh 45 MP»), nên máy 16 GB giữ ĐÚNG 1 suất và
#: không đổi một byte hành vi so với hôm nay.
#:
#: TRẦN 3, KHÔNG PHẢI «SỐ LÕI / 2» — và lý do là một con số, không phải một linh cảm. Đo
#: `getrusage` quanh chính `_render_batch` (4 ảnh 45 MP, máy 18 lõi): MỘT suất đã ăn **5,38 nhân
#: trung bình** (258,14 s CPU / 47,96 s lô) vì bản thân một lượt render đã đa luồng sẵn
#: (`core.POOL` + OpenCV); ba suất chỉ nâng lên **7,19 nhân** (240,46 s CPU / 33,43 s lô). Tức
#: lời khai gốc của C09 «máy 18 lõi nằm không 4/5 thời gian» là SAI — máy đã bận sẵn gần một
#: phần ba, và suất thêm vào chỉ lấp chỗ trống còn lại. Lợi biên đo được: suất 2 = +36 %, suất
#: 3 = +10 %; suất thứ tư mua thêm RAM mà gần như không mua thêm nhân. Đây là một TRẦN: hạ
#: được thì hạ, đừng nới.
XUAT_SONG_SONG_MAY_NHO = 1
NGUONG_32GB = 32 * GIB
XUAT_SONG_SONG_TRAN = 3
#: Người/test đặt trước thì THẮNG — cùng lệ `RETOUCH_SESSION_LIMIT`. Đây cũng là cửa để kỹ
#: thuật viên ép về 1 khi nghi chính đường song song.
ENV_XUAT_SONG_SONG = "RETOUCH_XUAT_SONG_SONG"


def so_luong_xuat_song_song(ram_bytes: int) -> int:
    """≤ 16 GiB (hoặc KHÔNG đọc được = 0, chọn phía an toàn) ⇒ 1 · ≤ 32 GiB ⇒ 2 · hơn ⇒ 3."""
    if ram_bytes <= NGUONG_16GB:
        return XUAT_SONG_SONG_MAY_NHO
    if ram_bytes <= NGUONG_32GB:
        return 2
    return XUAT_SONG_SONG_TRAN


def so_luong_xuat_song_song_hieu_luc(env: Mapping[str, str] | None = None) -> int:
    """Số suất THẬT lô xuất dùng: `RETOUCH_XUAT_SONG_SONG` (≥ 1) thắng; thiếu thì theo RAM."""
    env = os.environ if env is None else env
    v = _doc_int(env, ENV_XUAT_SONG_SONG, 1)
    if v is not None:
        return min(v, XUAT_SONG_SONG_TRAN)
    return so_luong_xuat_song_song(ram_bytes_hieu_luc(env))


def che_do_gb(ram_bytes: int) -> int:
    """Nhãn «chế độ N GB» cho UI: ≤ 16 GiB ⇒ 16; ngoài ra là GiB làm tròn (32, 64…)."""
    if ram_bytes <= NGUONG_16GB:
        return 16
    return max(17, int(round(ram_bytes / GIB)))


def _doc_int(env: Mapping[str, str], khoa: str, san: int) -> int | None:
    raw = (env.get(khoa) or "").strip()
    if not raw:
        return None
    try:
        v = int(raw)
    except ValueError:
        return None
    return v if v >= san else None


def ram_bytes_hieu_luc(env: Mapping[str, str] | None = None) -> int:
    """RAM đã ghi ở env (boot) thắng; thiếu thì đọc máy."""
    env = os.environ if env is None else env
    v = _doc_int(env, ENV_RAM, 0)
    return v if v is not None else doc_ram_bytes()


def gioi_han_phien_hieu_luc(env: Mapping[str, str] | None = None) -> int:
    """Trần THẬT pipeline dùng: `RETOUCH_SESSION_LIMIT` (số nguyên ≥ 1) thắng; thiếu thì theo RAM."""
    env = os.environ if env is None else env
    v = _doc_int(env, ENV_LIMIT, 1)
    return v if v is not None else gioi_han_phien(ram_bytes_hieu_luc(env))


def thong_tin(env: Mapping[str, str] | None = None) -> dict:
    """
    Bốn trường cho /health và /cache: ramBytes · ramGb (1 chữ số) · cheDoGb · sessionLimit.

    CỐ Ý KHÔNG kèm `xuatSongSong` (C09): `test_ram_tran.py` khoá bộ trường này đúng bằng bốn,
    và một hàm thuần có hợp đồng đã khoá thì không phải chỗ để cộng thêm. Số suất xuất đi ra
    ngoài qua `service._health` — đúng chỗ `tranTongBytes` đã đi, và cùng một lý do.
    """
    ram = ram_bytes_hieu_luc(env)
    return {
        "ramBytes": ram,
        "ramGb": round(ram / GIB, 1) if ram else None,
        "cheDoGb": che_do_gb(ram),
        "sessionLimit": gioi_han_phien_hieu_luc(env),
    }


def dat_env_luc_boot() -> dict:
    """serve.py gọi MỘT lần trước khi nạp service: ghi RAM đã đọc + trần phiên vào env (setdefault)."""
    ram = ram_bytes_hieu_luc()
    os.environ.setdefault(ENV_RAM, str(ram))
    os.environ.setdefault(ENV_LIMIT, str(gioi_han_phien(ram)))
    return thong_tin()
