# -*- coding: utf-8 -*-
"""
GATE TRẦN PHIÊN THEO RAM MÁY (hiệu năng 04/09) — `retouch/ramtran.py` là hàm THUẦN:
máy ≤ 16 GiB ⇒ 4 phiên, lớn hơn ⇒ 6; env `RETOUCH_SESSION_LIMIT` thắng; con số đi ra /health.

Không import cv2/numpy — chạy được cả trên máy chưa bootstrap (cùng hợp đồng với /health).

Chạy:  engine/.venv/bin/python tests/test_ram_tran.py   (< 1 s)
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import ramtran  # noqa: E402

OK = 0
HONG = 0


def ket(ten: str, dat: bool, chi_tiet: str = "") -> None:
    global OK, HONG
    if dat:
        OK += 1
        print(f"  ✓ {ten}" + (f" — {chi_tiet}" if chi_tiet else ""))
    else:
        HONG += 1
        print(f"  ✗ {ten}" + (f" — {chi_tiet}" if chi_tiet else ""))


def main() -> int:
    GIB = ramtran.GIB
    print("1 · chọn trần phiên theo RAM (thuần)")
    ket("8 GiB ⇒ 4", ramtran.gioi_han_phien(8 * GIB) == 4)
    ket("đúng 16 GiB (hw.memsize máy 16 GB = 17 179 869 184) ⇒ 4",
        ramtran.gioi_han_phien(17_179_869_184) == 4)
    ket("16 GiB + 1 byte ⇒ 6", ramtran.gioi_han_phien(16 * GIB + 1) == 6)
    ket("32 GiB ⇒ 6", ramtran.gioi_han_phien(32 * GIB) == 6)
    ket("không đọc được (0) ⇒ 4 — phía an toàn", ramtran.gioi_han_phien(0) == 4)

    print("2 · nhãn «chế độ N GB»")
    ket("8 GiB ⇒ chế độ 16", ramtran.che_do_gb(8 * GIB) == 16)
    ket("16 GiB ⇒ chế độ 16", ramtran.che_do_gb(16 * GIB) == 16)
    ket("32 GiB ⇒ chế độ 32", ramtran.che_do_gb(32 * GIB) == 32)
    ket("64 GiB ⇒ chế độ 64", ramtran.che_do_gb(64 * GIB) == 64)

    print("3 · env thắng, và chỉ khi hợp lệ")
    ket("RETOUCH_SESSION_LIMIT=3 ⇒ 3 dù RAM 64 GiB",
        ramtran.gioi_han_phien_hieu_luc({"RETOUCH_SESSION_LIMIT": "3",
                                         "RETOUCH_RAM_BYTES": str(64 * GIB)}) == 3)
    ket("RETOUCH_SESSION_LIMIT rác ⇒ theo RAM (64 GiB ⇒ 6)",
        ramtran.gioi_han_phien_hieu_luc({"RETOUCH_SESSION_LIMIT": "abc",
                                         "RETOUCH_RAM_BYTES": str(64 * GIB)}) == 6)
    ket("RETOUCH_SESSION_LIMIT=0 ⇒ bỏ qua (≥ 1 mới nhận), theo RAM 8 GiB ⇒ 4",
        ramtran.gioi_han_phien_hieu_luc({"RETOUCH_SESSION_LIMIT": "0",
                                         "RETOUCH_RAM_BYTES": str(8 * GIB)}) == 4)

    print("4 · bản khai cho /health và /cache")
    tt = ramtran.thong_tin({"RETOUCH_RAM_BYTES": str(16 * GIB)})
    ket("đủ bốn trường", set(tt) == {"ramBytes", "ramGb", "cheDoGb", "sessionLimit"}, str(sorted(tt)))
    ket("16 GiB ⇒ ramGb 16.0 · cheDoGb 16 · sessionLimit 4",
        tt["ramGb"] == 16.0 and tt["cheDoGb"] == 16 and tt["sessionLimit"] == 4, str(tt))
    tt0 = ramtran.thong_tin({"RETOUCH_RAM_BYTES": "0"})
    ket("RAM không đọc được ⇒ ramGb null, vẫn trần 4", tt0["ramGb"] is None and tt0["sessionLimit"] == 4)

    print("5 · máy đang chạy gate — đọc thật một lần")
    ram = ramtran.doc_ram_bytes()
    ket("đọc được RAM máy (> 1 GiB)", ram > GIB, f"{ram / GIB:.1f} GiB ⇒ trần {ramtran.gioi_han_phien(ram)} phiên")
    ket("lru_cache: hai lần gọi cùng một số", ramtran.doc_ram_bytes() == ram)

    print(f"\n{OK} ✓ · {HONG} ✗ — {OK + HONG} phép")
    return 1 if HONG else 0


if __name__ == "__main__":
    sys.exit(main())
