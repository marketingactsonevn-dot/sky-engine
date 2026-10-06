# -*- coding: utf-8 -*-
"""
GATE MŨI RB §6B (28/08/2026) — Ổ CHẾT KHÔNG ĐƯỢC TREO WORKER: mọi cú chạm đĩa của
`core.imread` phải đi qua `doc_file_co_bien`, và cửa ấy phải (1) NGẮT có biên khi nguồn
không nhúc nhích, (2) KHÔNG đánh oan ổ chậm còn tiến độ, (3) trùng nội dung đường đọc cũ.

VÌ SAO CÓ FILE NÀY: `np.fromfile`/`open`/`stat` chặn TRONG SYSCALL — trên ổ đã rút, mount
mạng đứt, chúng có thể không bao giờ trả về. Worker xuất giữ job vĩnh viễn, Cancel vô nghĩa
(cờ huỷ chỉ kiểm giữa các bước), UI kẹt «đang xuất» mãi. Fix: cú đọc nằm trong luồng daemon,
luồng gọi chờ theo NHỊP TIẾN ĐỘ (không phải timeout tổng), quá `_DOC_TREO_GIAY` giây không
một byte nào về thì ném `NguonKhongPhanHoi` NÊU TÊN nguồn.

GIẢ LẬP TREO BẰNG FIFO (yêu cầu mũi RB): `open(fifo, 'rb')` chặn thật trong syscall cho tới
khi có đầu ghi — đúng hành vi của một ổ chết, không cần rút ổ thật. Toàn bộ test chạy dưới
`signal.alarm(60)`: nếu ai gỡ mất cơ chế biên, test này ĐỎ (SIGALRM) chứ không treo cả gate
— tức gate tự chứng minh đỏ được bằng chính cấu trúc của nó (đã thử mutation lúc dựng:
vô hiệu vòng soi `nhip` trong `doc_file_co_bien` → ca 1 đỏ vì alarm; gỡ `doc_file_co_bien`
khỏi `imread` → ca 3 đỏ).

NGƯỠNG 20 s CÓ SỐ ĐO: ca 5 đo và IN nhịp chunk đầu trên chính máy đang chạy gate — SSD local
đo 28/08: ~0,4 ms/chunk 8 MB, cách ngưỡng ~50 000 lần; ổ mạng chỉ cần ≥1 byte tiến độ mỗi
20 s là không bao giờ bị ngắt (ca 2 chứng minh: tổng thời gian đọc VƯỢT ngưỡng vẫn xanh).

Chạy:  engine/.venv/bin/python tests/test_doc_treo.py   (~8 s)
"""
from __future__ import annotations

import os
import signal
import sys
import tempfile
import threading
import time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import core  # noqa: E402
from retouch.core import NguonKhongPhanHoi, doc_file_co_bien, imread  # noqa: E402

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
    # LƯỚI AN TOÀN CỦA CHÍNH GATE: cơ chế biên bị gỡ thì test phải ĐỎ, không được treo.
    signal.alarm(60)

    with tempfile.TemporaryDirectory(prefix="doc-treo-") as tmp:
        san = Path(tmp)

        # ── 1 · FIFO treo hẳn (không đầu ghi) → ngắt có biên, lỗi NÊU TÊN nguồn ────────────
        print("1 · nguồn treo vĩnh viễn (FIFO không đầu ghi) → NguonKhongPhanHoi trong biên")
        fifo = san / "o-chet.fifo"
        os.mkfifo(fifo)
        t0 = time.monotonic()
        loi: BaseException | None = None
        try:
            # Tiêm thân đọc chặn THẬT trong syscall open() — mô phỏng stat/read trên ổ chết.
            doc_file_co_bien(fifo, timeout=0.8,
                             _doc=lambda p, nhip: open(p, "rb").read())
        except NguonKhongPhanHoi as exc:
            loi = exc
        mat = time.monotonic() - t0
        ket("ném NguonKhongPhanHoi (không treo, không trả None)", isinstance(loi, NguonKhongPhanHoi))
        ket("ngắt trong biên (0,8s + nhịp soi ≤ 3s)", 0.7 <= mat <= 3.0, f"{mat:.2f}s")
        ket("thông điệp NÊU TÊN nguồn hỏng", loi is not None and str(fifo) in str(loi))
        ket("mang .filename cho service.py chọn đường dẫn in ra",
            getattr(loi, "filename", None) == str(fifo))
        ket("là OSError — rơi đúng lớp bắt per-ảnh của _render_batch (X3), lô không chết theo",
            isinstance(loi, OSError))

        # ── 2 · Ổ CHẬM CÒN TIẾN ĐỘ không bị đánh oan: tổng thời gian VƯỢT ngưỡng vẫn xanh ──
        print("2 · fifo nhỏ giọt (chậm nhưng còn tiến độ) → KHÔNG bị ngắt dù tổng > ngưỡng")
        cham = san / "o-cham.fifo"
        os.mkfifo(cham)
        MIENG = b"x" * 4096

        def _ghi_nho_giot() -> None:
            with open(cham, "wb") as f:
                for _ in range(6):
                    f.write(MIENG)
                    f.flush()
                    time.sleep(0.4)          # mỗi miếng cách 0,4s — tổng ~2,4s > timeout 1,0s

        def _doc_theo_mieng(p: Path, nhip: list[float]) -> bytearray:
            gom = bytearray()
            with open(p, "rb") as f:
                while True:
                    c = f.read(4096)
                    nhip[0] = time.monotonic()   # đúng hợp đồng heartbeat của _doc_bytes_tho
                    if not c:
                        return gom
                    gom += c

        nguoi_ghi = threading.Thread(target=_ghi_nho_giot, daemon=True)
        nguoi_ghi.start()
        t0 = time.monotonic()
        du_lieu = doc_file_co_bien(cham, timeout=1.0, _doc=_doc_theo_mieng)
        mat = time.monotonic() - t0
        nguoi_ghi.join()
        ket("đọc trọn 6 miếng không bị ngắt", du_lieu is not None and len(du_lieu) == 6 * 4096,
            f"{len(du_lieu or b'')} byte")
        ket("tổng thời gian thật sự vượt timeout (chứng minh đồng hồ đặt lại theo tiến độ)",
            mat > 1.5, f"{mat:.2f}s > 1,0s timeout")

        # ── 3 · imread PHẢI đi qua cửa biên — gỡ dây là đỏ ngay tại đây ────────────────────
        print("3 · imread nối dây vào doc_file_co_bien (mutation-proof)")
        goc = core.doc_file_co_bien
        try:
            def _no(path, timeout=None, _doc=None):
                raise NguonKhongPhanHoi(Path(path), 0.0)
            core.doc_file_co_bien = _no
            try:
                imread(san / "bat-ky.jpg")
                ket("imread chạm đĩa qua doc_file_co_bien", False, "không ném — imread đi đường khác")
            except NguonKhongPhanHoi:
                ket("imread chạm đĩa qua doc_file_co_bien", True)
        finally:
            core.doc_file_co_bien = goc

        # ── 4 · HỒI QUY: nội dung + hợp đồng cũ giữ nguyên từng bit ────────────────────────
        print("4 · hồi quy đường đọc: trùng bit bản cũ, None-contract giữ nguyên")
        rng = np.random.default_rng(2808)
        anh = (rng.random((240, 320, 3)) * 255).astype(np.uint8)
        jpg = san / "ảnh thử unicode.jpg"        # tên unicode: đúng lý do np.fromfile tồn tại
        ok, buf = cv2.imencode(".jpg", anh)
        assert ok
        buf.tofile(str(jpg))

        cu = cv2.imdecode(np.fromfile(str(jpg), dtype=np.uint8), cv2.IMREAD_COLOR)   # đường CŨ
        moi = imread(jpg, cv2.IMREAD_COLOR)
        ket("imread trùng BIT đường np.fromfile cũ",
            moi is not None and cu is not None and moi.shape == cu.shape and int((moi != cu).sum()) == 0)
        ket("bytes qua cửa biên trùng read_bytes", bytes(doc_file_co_bien(jpg) or b"") == jpg.read_bytes())
        ket("file không tồn tại → None (như cũ)", imread(san / "khong-co.jpg") is None)
        ket("thư mục → None (như cũ)", imread(san) is None)
        rong = san / "rong.jpg"
        rong.write_bytes(b"")
        ket("file 0 byte → None (như cũ)", imread(rong) is None)
        ket("FIFO (không phải file thường) → None (như cũ)", imread(fifo) is None)

        # ── 5 · SỐ ĐO BIỆN MINH NGƯỠNG — in ra mỗi lần chạy để số luôn tươi ───────────────
        print("5 · đo nhịp tiến độ trên ổ local — biện minh ngưỡng 20s")
        lon = san / "lon.bin"
        lon.write_bytes(os.urandom(24 * 1024 * 1024))     # 24 MB = 3 chunk 8 MB
        t0 = time.monotonic()
        du = doc_file_co_bien(lon)
        mat = time.monotonic() - t0
        nhip_chunk = mat / 3
        print(f"    · ổ local: 24 MB / 3 chunk trong {mat * 1000:.1f} ms "
              f"(~{nhip_chunk * 1000:.1f} ms/chunk) — ngưỡng {core._DOC_TREO_GIAY:.0f}s "
              f"cách xa ×{core._DOC_TREO_GIAY / max(nhip_chunk, 1e-9):,.0f}")
        ket("đọc đủ 24 MB", du is not None and len(du) == 24 * 1024 * 1024)
        ket("nhịp chunk local < ngưỡng/100 (biên an toàn ≥ 2 bậc)",
            nhip_chunk < core._DOC_TREO_GIAY / 100, f"{nhip_chunk * 1000:.1f} ms")
        ket("ngưỡng chỉnh được qua env RETOUCH_DOC_TREO_GIAY (có đường thoát cho ổ đặc biệt)",
            core._DOC_TREO_GIAY == float(os.environ.get("RETOUCH_DOC_TREO_GIAY", "20")))

    signal.alarm(0)
    print(f"\n{OK} ✓ · {HONG} ✗ — {OK + HONG} phép")
    return 1 if HONG else 0


if __name__ == "__main__":
    sys.exit(main())
