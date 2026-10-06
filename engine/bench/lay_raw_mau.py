#!/usr/bin/env python3
"""
LẤY BỐN FILE RAW MẪU về `engine/bench/raw/` — đối chứng dương của `check:raw:giaima`.

    engine/.venv/bin/python engine/bench/lay_raw_mau.py

VÌ SAO LÀ MỘT SCRIPT TẢI, KHÔNG PHẢI BỐN FILE TRONG GIT. Giấy phép của chúng không cho phát
hành lại qua kho này (CC BY-NC-SA · GPL-3.0 · CC0 · ảnh NASA — xem `raw/GHI-NGUON.md`), và 57
MB nhị phân trong lịch sử git là thứ không lấy ra được nữa. Đây đúng nếp `bootstrap.MODEL_SPECS`
của kho: URL ghim + số byte ghim + sha256 ghim, tải xong kiểm cả ba rồi mới nhận.

GHIM SHA256 CHỨ KHÔNG CHỈ GHIM URL: `raw.githubusercontent.com/…/master/…` trỏ vào một NHÁNH,
không vào một commit — chủ kho đẩy một commit mới là nội dung đổi dưới chân ta mà URL vẫn thế.
Một bàn đo đọc phải file khác với file đã đo là một bàn đo nói dối mà không ai biết.
"""
from __future__ import annotations

import hashlib
import sys
import urllib.request
from pathlib import Path

RA = Path(__file__).resolve().parent / "raw"

#: (tên đích, URL, byte, sha256). Bốn máy ảnh khác hãng, bốn cách nén RAW khác nhau — CR3 là
#: khuôn ISO-BMFF, ARW/NEF là khuôn TIFF, CR2 là sRAW đã nội suy sẵn (ca biên của `half_size`).
MAU = [
    ("canon_m50.CR3",
     "https://raw.githubusercontent.com/lclevy/canon_cr3/master/samples/IMG_0483_craw.CR3",
     14_143_217,
     "f44c0f2f24f99bbe9dfa99bb9c861327eac87cafe8d881377fe8e80b9c0326b1"),
    ("sony_a7m3.ARW",
     "https://raw.pixls.us/data/Sony/ILCE-7M3/_DSC0009.ARW",
     25_639_680,
     "250784580ea527442c09004417bb0eead484f2bf3ee8f9121a776ac65bb50d0f"),
    ("nikon.NEF",
     "https://raw.githubusercontent.com/letmaik/rawpy/main/test/iss030e122639.NEF",
     10_656_312,
     "5922721d13f11795557d97fdeb0a60b900086c402bc82a848ff280d15b99ffd4"),
    ("canon40d.CR2",
     "https://raw.githubusercontent.com/letmaik/rawpy/main/test/RAW_CANON_40D_SRAW_V103.CR2",
     6_800_865,
     "152382ce4dbf644899d12b41b4c577f07638aa3ec5745ac344c36bad93826125"),
]


def _sha(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for khoi in iter(lambda: f.read(1 << 20), b""):
            h.update(khoi)
    return h.hexdigest()


def main() -> int:
    RA.mkdir(parents=True, exist_ok=True)
    hong = 0
    for ten, url, byte, sha in MAU:
        dich = RA / ten
        if dich.is_file() and dich.stat().st_size == byte and _sha(dich) == sha:
            print(f"✓ {ten:16s} đã có, sha khớp")
            continue
        print(f"→ tải {ten} ({byte / 1e6:.1f} MB) từ {url}")
        tam = dich.with_suffix(dich.suffix + ".part")
        try:
            urllib.request.urlretrieve(url, tam)          # noqa: S310 — URL ghim cứng ở trên
        except Exception as e:                            # noqa: BLE001
            print(f"✗ {ten}: tải hỏng — {e}")
            tam.unlink(missing_ok=True)
            hong += 1
            continue
        co = tam.stat().st_size
        if co != byte:
            print(f"✗ {ten}: {co} byte, ghim {byte} — KHÔNG nhận")
            tam.unlink(missing_ok=True)
            hong += 1
            continue
        co_sha = _sha(tam)
        if co_sha != sha:
            print(f"✗ {ten}: sha256 {co_sha[:16]}…, ghim {sha[:16]}… — KHÔNG nhận")
            tam.unlink(missing_ok=True)
            hong += 1
            continue
        tam.replace(dich)
        print(f"✓ {ten:16s} {co} byte, sha khớp")
    print(f"\n{'✅' if hong == 0 else '❌'} {len(MAU) - hong}/{len(MAU)} file sẵn sàng ở {RA}")
    return 1 if hong else 0


if __name__ == "__main__":
    sys.exit(main())
