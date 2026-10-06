# -*- coding: utf-8 -*-
"""
GATE PHÓNG TO AI (Real-ESRGAN, 04/09) — `retouch/upscale.py` + bước `_phong_to_ai` của đường xuất.

Sáu điều được canh, và mỗi điều là một cách hỏng ĐÃ TỪNG xảy ra ở đâu đó trong repo này:

  1 · khổ ra ĐÚNG ×2/×4 — không làm tròn, không lệch một pixel ở ảnh không chia hết cho ô;
  2 · chạy theo Ô KHÔNG để lại ĐƯỜNG NỐI — so với bản chạy MỘT LƯỢT toàn khung, kèm một ca
      ĐỐI CHỨNG ÂM (lề 0) chứng minh phép đo còn khả năng bắt lỗi (lệ `test_tile.py` ca 2);
  3 · HUỶ giữa chừng ném ra ngoài và KHÔNG để lại file nào trên đĩa (kể cả `.part`) — gate EN-06;
  4 · THIẾU TRỌNG SỐ ⇒ một CÂU TIẾNG NGƯỜI, không phải traceback;
  5 · vượt TRẦN RAM ⇒ từ chối có lời kèm ba con số, không phải sập máy (bài học SeedVR2);
  6 · lô KHÔNG bật phóng to đi qua `_phong_to_ai` mà TRÙNG BIT bản cũ (no-op thật, không phải
      no-op trên giấy).

Bài 2 phải chạy được mà không cần đo trên ảnh lớn: nó hạ `TILE`/`LE` xuống rồi so với bản toàn
khung của CHÍNH ảnh nhỏ ấy — «đường nối» là một tính chất của phép ghép, không phải của khổ ảnh.

Thiếu trọng số ⇒ in BỎ QUA và trả 0 cho các bài cần mạng (lệ `test_cancel_trong_anh.py`): trọng
số nằm ngoài bản cài nên một máy sạch không có chúng, và một gate đỏ vì thiếu tài nguyên tuỳ chọn
là một gate người ta sẽ học cách bỏ qua.

Chạy:  engine/.venv/bin/python tests/test_upscale.py   (~60 s có trọng số, < 2 s khi thiếu)
"""
from __future__ import annotations

import os
import resource
import shutil
import sys
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import upscale  # noqa: E402

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "mat_pd.jpg"
#: Ảnh lớn để lấy SỐ ĐO thật (không tải ảnh mới — đây là ảnh bench sẵn có).
CORPUS = (Path(__file__).resolve().parents[1] / "bench" / "corpus" / "images" / "real"
          / "demo_train_10.JPG.jpg")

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


def _rgb(path: Path, box: tuple[int, int, int, int] | None = None) -> np.ndarray:
    im = cv2.imread(str(path))
    if box is not None:
        y0, y1, x0, x1 = box
        im = im[y0:y1, x0:x1]
    return cv2.cvtColor(im, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0


def _ram_dinh_mb() -> float:
    """RSS đỉnh của tiến trình. macOS trả BYTE (Linux trả KB) — quy về MB cho đúng cả hai."""
    r = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return r / 1e6 if sys.platform == "darwin" else r / 1e3


def _do_duong_noi(ghep: np.ndarray, chuan: np.ndarray, buoc_px: int) -> float:
    """
    «Bước nhảy THỪA» tại các đường nối, tính bằng /255.

    KHÔNG đo độ nhảy trần tại đường nối — làm thế là đếm chi tiết thật của ảnh (mi mắt, sợi tóc)
    thành đường nối, và ngưỡng dựng trên phép đo ấy sẽ xanh trên ảnh phẳng, đỏ trên ảnh nét. Đo
    PHẦN THỪA so với độ nhảy tại CÙNG chỗ trên bản chạy một lượt: ảnh ghép hoàn hảo ⇒ 0.
    """
    du: list[float] = []
    for xs in range(buoc_px, ghep.shape[1], buoc_px):
        a = np.abs(ghep[:, xs] - ghep[:, xs - 1]) * 255.0
        b = np.abs(chuan[:, xs] - chuan[:, xs - 1]) * 255.0
        du.append(float(np.abs(a - b).max()))
    for ys in range(buoc_px, ghep.shape[0], buoc_px):
        a = np.abs(ghep[ys] - ghep[ys - 1]) * 255.0
        b = np.abs(chuan[ys] - chuan[ys - 1]) * 255.0
        du.append(float(np.abs(a - b).max()))
    return max(du) if du else 0.0


def _psnr(a: np.ndarray, b: np.ndarray) -> float:
    mse = float(np.mean((a - b) ** 2))
    return 99.0 if mse <= 0 else 10.0 * np.log10(1.0 / mse)


# =================================================================================================
# 1 · KHỔ RA
# =================================================================================================

def bai_kho_ra() -> None:
    print("1 · khổ ra đúng ×2/×4")
    # 130×101 CỐ Ý không chia hết cho ô (ô test là 64): đây đúng chỗ mà một phép `//` thay cho
    # phép đệm-rồi-cắt sẽ hụt vài hàng cuối, và hụt vài hàng thì file vẫn mở được.
    src = _rgb(FIXTURE, (200, 301, 200, 330))
    h, w = src.shape[:2]
    for s in upscale.ty_le_san_sang():
        ra = upscale.nang_anh(src, s)
        ket(f"×{s}: {w}×{h} ⇒ {w * s}×{h * s}",
            ra.shape[:2] == (h * s, w * s), f"nhận {ra.shape[1]}×{ra.shape[0]}")
        ket(f"×{s}: mọi giá trị nằm trong 0..1",
            float(ra.min()) >= 0.0 and float(ra.max()) <= 1.0,
            f"[{ra.min():.3f} .. {ra.max():.3f}]")
        ket(f"×{s}: dtype float32 (không âm thầm lên float64 — gấp đôi RAM)",
            ra.dtype == np.float32, str(ra.dtype))


# =================================================================================================
# 2 · ĐƯỜNG NỐI
# =================================================================================================

#: Ngưỡng đã ĐO (04/09, fixture riêng cũ, ô 128 lề 32): bước nhảy thừa 8,1/255 · PSNR 56,7 dB.
#: Ngưỡng đặt rộng gấp ~1,5 lần số đo để không đỏ vì nhiễu suy diễn giữa hai bản onnxruntime,
#: nhưng vẫn CHẶT hơn ca lề-16 (34,4/255) — tức nó bắt được một lần ai đó hạ lề xuống.
#: Đo lại 26/09 trên fixture công khai `mat_pd.jpg` (TAY-C9): 0,91/255 · 76,5 dB; đối chứng lề 0 = 79,3/255
#: ⇒ hai ngưỡng vẫn tách đúng/sai, GIỮ nguyên (không siết theo một ảnh).
NGUONG_NOI = 12.0
NGUONG_PSNR = 50.0


def bai_duong_noi() -> None:
    print("2 · ghép theo ô không để lại đường nối (so bản chạy MỘT LƯỢT toàn khung)")
    s = 4 if 4 in upscale.ty_le_san_sang() else upscale.ty_le_san_sang()[0]
    src = _rgb(FIXTURE, (200, 456, 200, 456))          # 256×256, có mặt người → nhiều chi tiết

    tile_cu, le_cu = upscale.TILE, upscale.LE
    try:
        # BẢN CHUẨN = MỘT lượt suy diễn trên ĐÚNG khung 256×256, gọi thẳng `_suy_dien`.
        # KHÔNG đi qua `nang_anh(TILE=512, LE=0)`: đường ấy đệm gương ảnh lên 512×512 rồi cắt
        # lại, và phần đệm ĐỔI kết quả (~46 dB thay vì ~57). Một «bản chuẩn» tự nó đã qua một
        # phép biến đổi thì mọi con số đo ngược lại nó đều lệch — bài này đã đỏ đúng vì thế.
        chuan = np.clip(upscale._suy_dien(upscale._session(s), src), 0.0, 1.0)

        upscale.TILE, upscale.LE = 128, 32
        ghep = upscale.nang_anh(src, s)
        noi = _do_duong_noi(ghep, chuan, 128 * s)
        psnr = _psnr(ghep, chuan)
        ket(f"ô 128 lề 32: bước nhảy thừa tại đường nối ≤ {NGUONG_NOI}/255",
            noi <= NGUONG_NOI, f"{noi:.2f}/255")
        ket(f"ô 128 lề 32: PSNR so bản toàn khung ≥ {NGUONG_PSNR} dB",
            psnr >= NGUONG_PSNR, f"{psnr:.1f} dB")

        # ĐỐI CHỨNG ÂM — không có ca này thì một phép đo luôn trả 0 cũng «đạt».
        upscale.TILE, upscale.LE = 128, 0
        tho = upscale.nang_anh(src, s)
        noi0 = _do_duong_noi(tho, chuan, 128 * s)
        ket("đối chứng: lề 0 PHẢI vượt ngưỡng (chứng minh phép đo bắt được lỗi)",
            noi0 > NGUONG_NOI, f"{noi0:.2f}/255 > {NGUONG_NOI}")
    finally:
        upscale.TILE, upscale.LE = tile_cu, le_cu


# =================================================================================================
# 3 · HUỶ
# =================================================================================================

def bai_huy() -> None:
    print("3 · huỷ giữa chừng — ném ra ngoài, không để lại file nào")

    class HuyThu(RuntimeError):
        pass

    src = _rgb(FIXTURE, (200, 456, 200, 456))
    s = upscale.ty_le_san_sang()[0]
    tile_cu, le_cu = upscale.TILE, upscale.LE
    dem = [0]
    try:
        upscale.TILE, upscale.LE = 64, 16

        def moc(i: int, n: int) -> None:
            dem[0] = i
            if i >= 2:
                raise HuyThu("thử huỷ")

        try:
            upscale.nang_anh(src, s, moc)
            ket("ngoại lệ từ `moc` đi thẳng ra ngoài (KHÔNG bị nuốt)", False, "không ném")
        except HuyThu:
            ket("ngoại lệ từ `moc` đi thẳng ra ngoài (KHÔNG bị nuốt)", True, f"dừng ở ô {dem[0]}")
        except Exception as exc:                                  # noqa: BLE001
            ket("ngoại lệ từ `moc` đi thẳng ra ngoài (KHÔNG bị nuốt)", False,
                f"ném {type(exc).__name__}")
        ket("dừng SỚM, không chạy hết lô ô", dem[0] == 2, f"{dem[0]} ô đã chạy")
    finally:
        upscale.TILE, upscale.LE = tile_cu, le_cu

    # ── Mức FILE: cùng cú huỷ ấy đi qua `render_file` ────────────────────────────────────────
    from retouch.pipeline import Cancelled, render_file

    ra = Path(tempfile.mkdtemp(prefix="sky-upscale-huy-"))
    try:
        def cb(frac: float, giai_doan: str):
            return False if giai_doan == "phóng to" else None

        try:
            render_file({"path": str(FIXTURE)},
                        {"outputDir": str(ra), "format": "jpg", "upscale": s}, cb=cb)
            ket("`render_file` ném Cancelled khi huỷ ở bước «phóng to»", False, "không ném")
        except Cancelled:
            ket("`render_file` ném Cancelled khi huỷ ở bước «phóng to»", True)
        except Exception as exc:                                  # noqa: BLE001
            ket("`render_file` ném Cancelled khi huỷ ở bước «phóng to»", False,
                f"ném {type(exc).__name__}: {exc}")
        con = sorted(p.name for p in ra.iterdir())
        ket("KHÔNG file nào còn lại trong thư mục xuất (kể cả .part)", not con, str(con))
    finally:
        shutil.rmtree(ra, ignore_errors=True)


# =================================================================================================
# 4 · THIẾU TRỌNG SỐ  ·  5 · TRẦN RAM  ·  6 · NO-OP
# =================================================================================================

def bai_thieu_model() -> None:
    print("4 · thiếu trọng số ⇒ câu tiếng người, không phải traceback")
    rong = Path(tempfile.mkdtemp(prefix="sky-upscale-rong-"))
    kho_cu = os.environ.get(upscale.ENV_KHO)
    ss_cu, hong_cu = dict(upscale._SESSIONS), set(upscale._HONG)
    try:
        os.environ[upscale.ENV_KHO] = str(rong)
        upscale._SESSIONS.clear()
        upscale._HONG.clear()
        ket("kho rỗng ⇒ `ty_le_san_sang()` rỗng", upscale.ty_le_san_sang() == [])
        try:
            upscale.nang_anh(np.zeros((32, 32, 3), np.float32), 4)
            ket("ném ThieuTrongSo", False, "không ném")
        except upscale.ThieuTrongSo as exc:
            cau = str(exc)
            ket("ném ThieuTrongSo", True)
            # Ba thứ một câu lỗi phải nói: HỎNG GÌ · TÌM Ở ĐÂU · LÀM GÌ TIẾP.
            ket("câu lỗi nêu tên file trọng số", upscale.TEN_FILE[4] in cau)
            ket("câu lỗi nêu kho đang tra", str(rong) in cau)
            ket("câu lỗi chỉ đường làm tiếp (Trung tâm cấu hình)", "Trung tâm cấu hình" in cau)
            ket("câu lỗi là tiếng Việt, không phải mã", " " in cau and not cau.startswith("["),
                cau[:70] + "…")
        except Exception as exc:                                  # noqa: BLE001
            ket("ném ThieuTrongSo", False, f"ném {type(exc).__name__}")
    finally:
        if kho_cu is None:
            os.environ.pop(upscale.ENV_KHO, None)
        else:
            os.environ[upscale.ENV_KHO] = kho_cu
        upscale._SESSIONS.clear()
        upscale._SESSIONS.update(ss_cu)
        upscale._HONG.clear()
        upscale._HONG.update(hong_cu)
        shutil.rmtree(rong, ignore_errors=True)


def bai_tran_ram() -> None:
    print("5 · vượt trần RAM ⇒ từ chối có lời, không sập")
    tran = upscale.tran_pixel_ra()
    ket("trần > 0 và đọc được từ ramtran", tran > 0, f"{tran / 1e6:.0f} MP")
    # Khổ vừa đủ vượt trần ở ×4 — dựng mảng RỖNG (np.empty) chứ không tính gì: hàm phải từ chối
    # TRƯỚC khi chạm mạng, nên không tốn một giây suy diễn nào cho bài này.
    canh = int(np.sqrt(tran)) // 4 + 64
    try:
        upscale.nang_anh(np.empty((canh, canh, 3), np.float32), 4)
        ket("ném QuaTran", False, "không ném")
    except upscale.QuaTran as exc:
        cau = str(exc)
        ket("ném QuaTran", True)
        ket("câu lỗi nêu khổ ra và trần", "triệu điểm ảnh" in cau and "trần" in cau)
        ket("câu lỗi chỉ hai đường ra (hạ Khổ ảnh / chọn ×2)",
            "Khổ ảnh" in cau and "×2" in cau, cau[:90] + "…")
    except Exception as exc:                                      # noqa: BLE001
        ket("ném QuaTran", False, f"ném {type(exc).__name__}")


def bai_khong_bat() -> None:
    print("6 · lô KHÔNG bật phóng to ⇒ `_phong_to_ai` là no-op THẬT")
    from retouch import pipeline
    a = np.random.default_rng(7).random((40, 60, 3), dtype=np.float32)
    al = np.full((40, 60), 200, np.uint8)
    for st in ({}, {"upscale": 1}, {"upscale": None}, {"upscale": "rác"}, {"upscale": 3}):
        o, ao = pipeline._phong_to_ai(a, al, st, None)
        ket(f"settings={st!r} ⇒ trả CHÍNH mảng cũ (không copy, không đổi khổ)",
            o is a and ao is al)


# =================================================================================================
# 7 · SỐ ĐO THẬT
# =================================================================================================

def bai_do_that() -> None:
    print("7 · số đo trên ảnh thật (không phải một phép, chỉ ghi số)")
    if not CORPUS.is_file():
        print(f"  · BỎ QUA số đo ảnh lớn — không có {CORPUS.name}")
        anh = FIXTURE
    else:
        anh = CORPUS
    im = cv2.imread(str(anh))
    # Thu về 1600 px cạnh dài — đúng khổ preview mà mọi bài đo khác của repo dùng, và ×4 của nó
    # (6400 px) là khổ in thật. Đo trên 44,8 MP nguyên bản ở đây là 5 phút cho một dòng số.
    k = 1600 / max(im.shape[:2])
    if k < 1:
        im = cv2.resize(im, (round(im.shape[1] * k), round(im.shape[0] * k)),
                        interpolation=cv2.INTER_AREA)
    rgb = cv2.cvtColor(im, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
    mpx = rgb.shape[0] * rgb.shape[1] / 1e6
    for s in upscale.ty_le_san_sang():
        r0 = _ram_dinh_mb()
        t0 = time.perf_counter()
        ra = upscale.nang_anh(rgb, s)
        giay = time.perf_counter() - t0
        print(f"  · {anh.name} {rgb.shape[1]}×{rgb.shape[0]} ({mpx:.2f} MP) ×{s} ⇒ "
              f"{ra.shape[1]}×{ra.shape[0]} — {giay:.1f} s "
              f"({giay / mpx:.1f} s/MP vào) · EP {upscale.ep_dang_dung()} · "
              f"RAM đỉnh {_ram_dinh_mb():.0f} MB (trước {r0:.0f} MB)")
        del ra


def bai_xuat_file() -> None:
    print("8 · đường xuất thật — khổ file ×2 và metadata còn nguyên")
    from retouch.pipeline import render_file
    s = 2 if 2 in upscale.ty_le_san_sang() else upscale.ty_le_san_sang()[0]
    goc = cv2.imread(str(FIXTURE))
    ra = Path(tempfile.mkdtemp(prefix="sky-upscale-xuat-"))
    try:
        kq = render_file({"path": str(FIXTURE)},
                         {"outputDir": str(ra), "format": "jpg", "upscale": s})
        f = Path(kq["output"])
        ket("file có thật", f.is_file(), f.name)
        ket(f"khổ file = ×{s} khổ ảnh gốc",
            (kq["width"], kq["height"]) == (goc.shape[1] * s, goc.shape[0] * s),
            f"{kq['width']}×{kq['height']} (gốc {goc.shape[1]}×{goc.shape[0]})")
        from PIL import Image
        with Image.open(f) as im:
            ket("hồ sơ màu ICC còn trong file (đường ghi chung `_ghi_file_xuat`)",
                bool(im.info.get("icc_profile")),
                f"{len(im.info.get('icc_profile') or b'')} byte")
            ket("khổ PIL khớp khổ engine khai", im.size == (kq["width"], kq["height"]))
    finally:
        shutil.rmtree(ra, ignore_errors=True)


def main() -> int:
    san = upscale.ty_le_san_sang()
    print(f"kho trọng số: {upscale.kho()}")
    if not FIXTURE.is_file():
        print(f"BỎ QUA: không có {FIXTURE}")
        return 0

    # Ba bài này KHÔNG cần trọng số — chúng canh đúng phần phải đúng cả trên máy sạch.
    bai_thieu_model()
    bai_tran_ram()
    bai_khong_bat()

    if not san:
        print("\nBỎ QUA phần cần trọng số — chưa tải Real-ESRGAN "
              f"(chờ ở {upscale.kho()}). Ba bài không cần mạng ở trên vẫn đã chạy.")
    else:
        bai_kho_ra()
        bai_duong_noi()
        bai_huy()
        bai_do_that()
        bai_xuat_file()

    print(f"\n{OK} ✓ · {HONG} ✗ — {OK + HONG} phép")
    return 1 if HONG else 0


if __name__ == "__main__":
    sys.exit(main())
