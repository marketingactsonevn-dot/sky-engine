# -*- coding: utf-8 -*-
"""
GATE CHỌN VÙNG (SAM 2.1 tiny, 04/09 chiều) — `retouch/segment_anything.py`.

KHUÔN BẢNG, cùng `test_detect.py`: mỗi phép là một DÒNG tự nói ĐẠT/HỎNG **kèm số đo của chính
nó**. Gần hết bài ở đây là «một con số so với một ngưỡng», và cột số là thứ cho biết ta còn cách
ngưỡng bao xa — điều một dấu ✓ không nói được, và là điều cần khi ai đó đổi sang `sam2.1-small`
hay sang một bản xuất ONNX khác.

BẢY ĐIỀU ĐƯỢC CANH, và điều nào cũng là một cách hỏng IM LẶNG (mạng vẫn chạy, vẫn ra mặt nạ,
chỉ là mặt nạ sai — không có gì đỏ lên để mà thấy):

  1 · BẤM MỘT ĐIỂM GIỮA NGƯỜI trên ảnh THẬT ⇒ mặt nạ phủ PHẦN LỚN người và KHÔNG tràn ra nền.
      Mốc đối chiếu là mặt nạ chủ thể của `subject.py` (BiRefNet) — thứ app đã tin để đổi nền,
      nên nó là mốc có sẵn và độc lập, không phải một con số tự chấm. Đây là bài DUY NHẤT chứng
      minh cả dây chuyền tiền xử lý ↔ encoder ↔ decoder ↔ đổi toạ độ khớp nhau: sai một mắt xích
      là mặt nạ lệch chỗ chứ không nổ;
  2 · BỘ NHỚ ĐỆM NHÚNG: cú bấm thứ hai trên cùng ảnh phải NHANH HƠN HẲN cú đầu. Đây là lý do tồn
      tại của cả tính năng (xem khối «ĐIỂM MẤU CHỐT» của module) — mất nó thì mỗi lần tinh chỉnh
      là 0,7 giây và không ai tinh chỉnh nữa. Ngưỡng ĐẶT THEO TỈ LỆ (≥ 5 lần) chứ không theo ms,
      để bài không đỏ trên một máy chậm hơn;
  3 · ĐỔI ẢNH ⇒ KHÔNG dùng nhầm nhúng cũ, và SỬA ẢNH tại chỗ cũng vậy (khoá có `mtime_ns`);
  4 · ĐIỂM ÂM có tác dụng THẬT — đo bằng hai ca đối chứng, kèm một ca nói rõ GIỚI HẠN của nó;
  5 · `cat_dai` kiểm THẲNG bằng mặt nạ dựng tay: nó là hàm thuần biến mặt nạ thành nét cọ, và
      một lỗi ở đây là mặt nạ đúng nhưng nét vẽ sai chỗ. Phải xanh cả trên máy chưa tải trọng số;
  6 · THIẾU TRỌNG SỐ ⇒ một CÂU TIẾNG NGƯỜI có chỉ đường, không phải traceback;
  7 · TRẦN RAM của bộ nhớ đệm là số ĐO ĐƯỢC từ `ramtran`, và `xoa_nho` trả đúng số byte đã thả.

Thiếu trọng số ⇒ in BỎ QUA cho phần cần mạng và vẫn chạy hết phần thuần (lệ `test_detect.py`):
trọng số nằm ngoài bản cài nên một máy sạch không có chúng, và một gate đỏ vì thiếu tài nguyên
tuỳ chọn là một gate người ta sẽ học cách bỏ qua.

Chạy:  engine/.venv/bin/python tests/test_sam.py    (~25 s có trọng số, < 1 s khi thiếu)
"""
from __future__ import annotations

import shutil
import sys
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import segment_anything as sam  # noqa: E402

GOC = Path(__file__).resolve().parents[1]
#: Ảnh THẬT có sẵn trong repo — KHÔNG tải ảnh mới, cùng lệ `test_detect.py`.
ANH_LON = GOC / "bench" / "corpus" / "images" / "real" / "demo_train_10.JPG.jpg"   # 5464×8192
ANH_NHO = GOC / "bench" / "corpus" / "images" / "ffhq" / "00293.png"               # 1024²
#: Người cầm ĐIỆN THOẠI — ca «chọn điện thoại, xoá cả người» của FEEDBACK 05/09 §1.4.
ANH_DIEN_THOAI = GOC / "bench" / "corpus" / "images" / "real" / "demo_train_6.jpg.jpg"
#: Hộp «cell phone 0,86» mà `retouch/detect.py` (YOLOX) trả cho ảnh ấy, đo 05/09 — ghim cứng để
#: bài này KHÔNG phụ thuộc trọng số YOLOX: nó đo phép CHỌN PHƯƠNG ÁN của SAM, không đo bộ dò.
HOP_DIEN_THOAI = [0.362695, 0.516893, 0.271284, 0.119229]

_SO_DAT = 0
_SO_HONG = 0
_MOC: list[str] = []


def phep(ten: str, dat: bool, do: str = "") -> bool:
    global _SO_DAT, _SO_HONG
    if dat:
        _SO_DAT += 1
    else:
        _SO_HONG += 1
    print(f"  {'ĐẠT ' if dat else 'HỎNG'} │ {ten:<52} │ {do}")
    return dat


def muc(ten: str) -> None:
    print(f"\n── {ten} " + "─" * max(0, 74 - len(ten)))


def _to_mat_na(r: dict, hw: tuple[int, int]) -> np.ndarray:
    """Dựng lại mặt nạ nhị phân TỪ CÂU TRẢ LỜI — tức là kiểm đúng thứ app nhận được, không phải
    một tensor nội bộ. Vẽ y như engine vá sẽ vẽ: một DẢI bề rộng `cao` dọc theo mỗi đoạn."""
    h, w = hw
    m = np.zeros((h, w), np.uint8)
    day = max(1, int(round(r["cao"] * max(w, h))))
    for y, x0, x1 in r["dai"]:
        cv2.line(m, (int(x0 * w), int(y * h)), (int(x1 * w), int(y * h)), 1, day)
    return m.astype(bool)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# PHẦN THUẦN — xanh cả trên máy chưa tải trọng số
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_cat_dai() -> None:
    muc("CẮT DẢI — mặt nạ → nét cọ, hàm thuần, không cần trọng số")

    # Hình chữ nhật dựng tay: mọi con số ra đều tính được bằng đầu, nên bài này bắt được cả lỗi
    # lệch nửa ô lẫn lỗi chuẩn hoá nhầm trục.
    m = np.zeros((100, 200), bool)
    m[20:60, 50:150] = True
    dai, cao = sam.cat_dai(m, lan=4)
    phep("chữ nhật 100×40 ⇒ đúng 4 dải, mỗi làn một đoạn", len(dai) == 4, f"{len(dai)} dải")
    phep("cao = chiều cao một làn, chuẩn hoá theo TRỤC DỌC",
         abs(cao - 10 / 100) < 1e-6, f"cao={cao} (chờ {10/100})")
    phep("x0/x1 đúng biên chuẩn hoá",
         all(abs(d[1] - 0.25) < 1e-6 and abs(d[2] - 0.75) < 1e-6 for d in dai),
         f"{dai[0][1]}..{dai[0][2]} (chờ 0.25..0.75)")
    phep("y các làn nằm trong đúng vùng mặt nạ",
         all(0.20 <= d[0] <= 0.60 for d in dai), f"y {dai[0][0]}..{dai[-1][0]}")

    # HAI KHỐI RỜI trên cùng một hàng — ca mà một bản «lấy min/max của hàng» sẽ nối liền hai vật
    # bằng một dải chạy qua khoảng nền ở giữa. Đúng loại lỗi vá thừa mà module này sinh ra để tránh.
    m2 = np.zeros((40, 100), bool)
    m2[10:30, 5:20] = True
    m2[10:30, 70:95] = True
    d2, _ = sam.cat_dai(m2, lan=2)
    phep("hai khối rời ⇒ hai đoạn mỗi làn, KHÔNG nối qua nền", len(d2) == 4, f"{len(d2)} đoạn")

    # HỢP CẢ LÀN, không lấy dòng giữa: một chi tiết mảnh chỉ có ở mép làn vẫn phải sống sót.
    m3 = np.zeros((40, 100), bool)
    m3[0, 10:90] = True                        # đúng MỘT dòng ở đỉnh
    d3, _ = sam.cat_dai(m3, lan=8)
    phep("chi tiết dày 1 dòng không biến mất (hợp cả làn)", len(d3) >= 1, f"{len(d3)} đoạn")

    phep("mặt nạ rỗng ⇒ không dải, cao 0", sam.cat_dai(np.zeros((10, 10), bool)) == ([], 0.0))
    phep(f"trần {sam.DAI_TOI_DA} dải được tôn trọng",
         len(sam.cat_dai(np.random.rand(400, 400) > 0.5, lan=sam.LAN_TOI_DA)[0]) <= sam.DAI_TOI_DA)


def bai_chon_theo_hop() -> None:
    muc("CHỌN PHƯƠNG ÁN — chấm thì lấy to nhất, HỘP thì lấy sát hộp nhất (hàm thuần)")
    # Đúng ba con số đo 05/09 trên ảnh người cầm điện thoại: PA0 cả người, PA2 điện thoại.
    dt = np.array([0.524, 0.009, 0.014], np.float32)
    iou = np.array([0.047, 0.595, 0.946], np.float32)
    phep("chỉ chấm ⇒ diện tích lớn nhất (luật cũ giữ nguyên)",
         sam._chon_phuong_an(dt) == 0, f"chọn {sam._chon_phuong_an(dt)}")
    phep("có hộp 3,2 % ⇒ KHÔNG chọn phương án 52 % khung",
         sam._chon_phuong_an(dt, iou, 0.0323) == 2,
         f"chọn {sam._chon_phuong_an(dt, iou, 0.0323)} (chờ 2 — iou 0,946, 1,4 % khung)")
    # Cả ba đều tràn hộp ⇒ lùi về iou cao nhất, không nổ, không trả −1.
    phep("mọi phương án đều tràn hộp ⇒ argmax iou",
         sam._chon_phuong_an(dt, iou, 0.001) == 2)
    # Hộp rỗng/thiếu iou ⇒ y luật chấm.
    phep("hộp diện tích 0 ⇒ y luật chấm", sam._chon_phuong_an(dt, iou, 0.0) == 0)


def bai_hop_dien_thoai() -> None:
    muc("HỘP ĐIỆN THOẠI TRÊN TAY NGƯỜI — mặt nạ phải là điện thoại, không phải người")
    if not ANH_DIEN_THOAI.is_file():
        phep("ảnh mẫu có sẵn", False, str(ANH_DIEN_THOAI))
        return
    p = str(ANH_DIEN_THOAI)
    x, y, w, h = HOP_DIEN_THOAI
    dt_hop = w * h
    r = sam.phan_vung_file(p, hop=HOP_DIEN_THOAI)
    phep("mặt nạ ≤ 1,6 × hộp (3,2 % khung)", r["dienTich"] <= dt_hop * sam.TRAN_TRAN_HOP,
         f"{r['dienTich']:.4f} khung, hộp {dt_hop:.4f}")
    hb = r["hopTyLe"]
    le = 0.03
    phep("hộp bao mặt nạ nằm quanh hộp gợi ý (±3 % khung)",
         hb[0] >= x - le and hb[1] >= y - le
         and hb[0] + hb[2] <= x + w + le and hb[1] + hb[3] <= y + h + le,
         f"{[round(v, 3) for v in hb]} so với {[round(v, 3) for v in HOP_DIEN_THOAI]}")
    phep("phương án được chọn có iou ≥ 0,85", r["diem"] >= 0.85, f"iou {r['diem']:.3f}")
    # Đối chứng: cùng ảnh, chấm giữa điện thoại KHÔNG kèm hộp — luật «to nhất» vẫn ra cả người.
    # Đó là hành vi ĐÃ KHAI cho chấm (Rộng hơn / Hẹp hơn chữa được), ghi lại để ai đọc bảng biết
    # vì sao danh sách vật thể phải gửi HỘP chứ không gửi tâm hộp.
    c = sam.phan_vung_file(p, [[x + w / 2, y + h / 2]], [1])
    _MOC.append(f"điện thoại: hộp ⇒ {r['dienTich']:.4f} khung (iou {r['diem']:.3f}) · "
                f"chấm giữa ⇒ {c['dienTich']:.4f} khung (iou {c['diem']:.3f})")


def bai_tran_ram() -> None:
    muc("TRẦN RAM — hỏi `ramtran`, không tự đọc lại")
    n = sam.so_o_nho()
    phep("số ô nhớ nằm trong khoảng đã khai",
         sam.O_NHO_TOI_THIEU <= n <= sam.O_NHO_TOI_DA,
         f"{n} ô × {sam.BYTE_MOT_NHO / 2**20:.0f} MiB = {n * sam.BYTE_MOT_NHO / 2**20:.0f} MiB")
    # 16 MiB CHẴN không phải trùng hợp — nó là kích thước ba tensor nhúng cộng lại, và một thay
    # đổi lặng lẽ ở đó (đổi sang model small) phải làm phép này đỏ chứ không phải làm RAM đầy.
    phep("BYTE_MOT_NHO = đúng 16 MiB", sam.BYTE_MOT_NHO == 16 * 2**20, f"{sam.BYTE_MOT_NHO} B")


def bai_thieu_trong_so() -> None:
    muc("THIẾU TRỌNG SỐ ⇒ CÂU TIẾNG NGƯỜI, không phải traceback")
    cu = sam.__dict__.get("_ENC")
    import os
    truoc = os.environ.get(sam.ENV_KHO)
    os.environ[sam.ENV_KHO] = tempfile.mkdtemp(prefix="sam-kho-rong-")
    sam.reset()
    try:
        con = sam.thieu_file()
        phep("kho rỗng ⇒ khai thiếu ĐỦ 4 file", len(con) == 4, f"thiếu {len(con)}/4")
        phep("co_model() = False", not sam.co_model())
        phep("trang_thai().sanSang = False", sam.trang_thai()["sanSang"] is False)
        try:
            sam.phan_vung_file(str(ANH_NHO), [[0.5, 0.5]], [1])
            phep("gọi khi thiếu ⇒ ThieuTrongSo", False, "không ném")
        except sam.ThieuTrongSo as exc:
            cau = str(exc)
            phep("gọi khi thiếu ⇒ ThieuTrongSo", True, f"«{cau[:56]}…»")
            phep("câu lỗi có ĐƯỜNG KHO", str(sam.kho()) in cau)
            phep("câu lỗi chỉ đường tới Trung tâm cấu hình", "Trung tâm cấu hình" in cau)
            phep("câu lỗi nói CỠ phải tải", "MB" in cau)
            phep("ThieuTrongSo là RuntimeError (route khỏi thêm nhánh except)",
                 isinstance(exc, RuntimeError))
        except Exception as exc:                        # noqa: BLE001
            phep("gọi khi thiếu ⇒ ThieuTrongSo", False, f"ném {type(exc).__name__}")
    finally:
        if truoc is None:
            os.environ.pop(sam.ENV_KHO, None)
        else:
            os.environ[sam.ENV_KHO] = truoc
        sam.reset()
        _ = cu


def bai_goi_y_sai() -> None:
    muc("GỢI Ý SAI ⇒ ValueError, không phải một mặt nạ bịa")
    for ten, kw in (("không điểm, không hộp", dict(diem=[], nhan=[])),
                    ("số nhãn lệch số điểm", dict(diem=[[0.5, 0.5], [0.1, 0.1]], nhan=[1]))):
        try:
            sam.phan_vung(np.zeros((64, 64, 3), np.uint8), **kw)
            phep(ten, False, "không ném")
        except ValueError as exc:
            phep(ten, True, f"«{exc}»")
        except sam.ThieuTrongSo:
            # Máy chưa tải trọng số: phép này vẫn có nghĩa ở tầng «không âm thầm trả mặt nạ».
            phep(ten, True, "chưa có trọng số — phiên chặn trước, vẫn không trả mặt nạ")
        except Exception as exc:                        # noqa: BLE001
            phep(ten, False, f"ném {type(exc).__name__}")


# ═════════════════════════════════════════════════════════════════════════════════════════════
# PHẦN CẦN TRỌNG SỐ
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_mot_diem(duong: Path, ten: str) -> None:
    muc(f"MỘT ĐIỂM GIỮA NGƯỜI — {ten}")
    from retouch import subject

    bgr = cv2.imread(str(duong), cv2.IMREAD_COLOR)
    h, w = bgr.shape[:2]
    chu = subject.detect(bgr)
    if chu is None:
        phep("mốc đối chiếu (BiRefNet) có sẵn", False, "thiếu models/birefnet_lite.onnx")
        return
    moc = cv2.resize(chu.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR) > 0.5
    ys, xs = np.nonzero(moc)
    # Bấm đúng TRỌNG TÂM chủ thể, không phải tâm khung: tâm khung của một ảnh chân dung dọc có
    # thể rơi vào nền, và khi đó bài này đo một chuyện khác hẳn với chuyện nó định đo.
    px, py = float(xs.mean()) / w, float(ys.mean()) / h

    r = sam.phan_vung_file(str(duong), [[px, py]], [1], no=0.0)
    mat = _to_mat_na(r, (h, w))
    chung = np.logical_and(mat, moc).sum()
    phu = chung / max(1, moc.sum())
    tran = np.logical_and(mat, ~moc).sum() / max(1, mat.sum())
    iou = chung / max(1, np.logical_or(mat, moc).sum())

    phep("mặt nạ phủ PHẦN LỚN chủ thể (≥ 0,60)", phu >= 0.60, f"phủ {phu:.3f}")
    phep("KHÔNG tràn ra nền (≤ 0,15 diện tích mặt nạ)", tran <= 0.15, f"tràn {tran:.3f}")
    phep("IoU với mặt nạ chủ thể ≥ 0,55", iou >= 0.55, f"IoU {iou:.3f}")
    # Hộp bao phải bao đúng phần mặt nạ đang có — lệch ở đây nghĩa là app vẽ danh sách/khung xem
    # trước ở một chỗ còn nét cọ đổ ở chỗ khác.
    hb = r["hopTyLe"]
    trong_bien = (0.0 <= hb[0] <= 1.0 and 0.0 <= hb[1] <= 1.0
                  and hb[0] + hb[2] <= 1.0001 and hb[1] + hb[3] <= 1.0001)
    phep("hopTyLe nằm trong khung", trong_bien, f"{[round(v, 3) for v in hb]}")
    phep("khung trả về đúng khổ file", r["khung"] == {"w": w, "h": h}, f"{w}×{h}")
    phep("trả đủ BA phương án để app cho bấm «Hẹp hơn»", len(r["phuongAn"]) == 3)
    phep("phương án được chọn là phương án LỚN NHẤT (luật đã khai)",
         r["chon"] == max(r["phuongAn"], key=lambda x: x["dienTich"])["i"],
         f"chọn {r['chon']}, diện tích {[round(x['dienTich'], 3) for x in r['phuongAn']]}")
    _MOC.append(f"{ten}: phủ {phu:.3f} · tràn {tran:.3f} · IoU {iou:.3f} · "
                f"{len(r['dai'])} dải · encoder {r['msEncoder']:.0f} ms · "
                f"decoder {r['msDecoder']:.1f} ms")


def bai_nho_nhung() -> None:
    muc("BỘ NHỚ ĐỆM NHÚNG — lý do tồn tại của cả tính năng")
    sam.xoa_nho()

    t0 = time.perf_counter()
    a = sam.phan_vung_file(str(ANH_LON), [[0.5, 0.55]], [1])
    ms1 = (time.perf_counter() - t0) * 1000.0
    t0 = time.perf_counter()
    b = sam.phan_vung_file(str(ANH_LON), [[0.5, 0.55]], [1])
    ms2 = (time.perf_counter() - t0) * 1000.0

    phep("cú bấm đầu KHÔNG lấy từ nhớ", a["tuNho"] is False, f"{ms1:.0f} ms")
    phep("cú bấm thứ hai LẤY TỪ NHỚ", b["tuNho"] is True, f"{ms2:.0f} ms")
    phep("cú thứ hai nhanh hơn cú đầu ≥ 5 lần", ms2 * 5 <= ms1,
         f"{ms1:.0f} ms → {ms2:.0f} ms (nhanh gấp {ms1 / max(1e-6, ms2):.1f})")
    phep("encoder KHÔNG chạy lại (msEncoder = 0)", b["msEncoder"] == 0.0)
    # Cùng gợi ý, cùng ảnh ⇒ cùng mặt nạ. Lệch nghĩa là bộ nhớ đệm trả nhúng của một ảnh khác —
    # đúng loại hỏng im lặng tệ nhất: nhanh hơn, và sai.
    phep("mặt nạ từ nhớ TRÙNG mặt nạ tính mới",
         a["dai"] == b["dai"] and a["cao"] == b["cao"],
         f"{len(a['dai'])} dải, diện tích {a['dienTich']:.4f} ↔ {b['dienTich']:.4f}")
    phep("byteNho đếm đúng số mục đang giữ",
         sam.byte_nho() == sam.BYTE_MOT_NHO, f"{sam.byte_nho() / 2**20:.0f} MiB")

    # ĐỔI ẢNH ⇒ nhúng khác. Không có phép này thì một bộ nhớ đệm khoá sai vẫn xanh hết bảng.
    c = sam.phan_vung_file(str(ANH_NHO), [[0.5, 0.55]], [1])
    phep("ảnh khác ⇒ tính lại, không dùng nhầm nhúng cũ", c["tuNho"] is False,
         f"khung {c['khung']['w']}×{c['khung']['h']}")

    # SỬA ẢNH TẠI CHỖ ⇒ nhúng cũ phải hết hiệu lực. App này ghi đè lên chính file ảnh là chuyện
    # thường, và một khoá chỉ có đường dẫn sẽ trả mặt nạ của tấm CŨ mà không có gì đỏ lên.
    tam = Path(tempfile.mkdtemp(prefix="sam-mtime-")) / "anh.png"
    shutil.copy(ANH_NHO, tam)
    d1 = sam.phan_vung_file(str(tam), [[0.5, 0.55]], [1])
    cv2.imwrite(str(tam), cv2.flip(cv2.imread(str(ANH_NHO)), 1))
    d2 = sam.phan_vung_file(str(tam), [[0.5, 0.55]], [1])
    phep("ghi đè lên chính file ⇒ nhúng cũ hết hiệu lực",
         d1["tuNho"] is False and d2["tuNho"] is False, "cả hai lượt đều tính lại")
    shutil.rmtree(tam.parent, ignore_errors=True)

    phep("xoa_nho() trả đúng SỐ BYTE đã thả",
         sam.xoa_nho() > 0 and sam.byte_nho() == 0, "sau khi thả: 0 B")
    _MOC.append(f"nhớ nhúng: cú đầu {ms1:.0f} ms → cú sau {ms2:.0f} ms "
                f"(nhanh gấp {ms1 / max(1e-6, ms2):.1f}; encoder {a['msEncoder']:.0f} ms, "
                f"decoder {b['msDecoder']:.1f} ms)")


def bai_diem_am() -> None:
    muc("ĐIỂM ÂM — có tác dụng thật, và giới hạn thật")
    p = str(ANH_LON)
    NEN = [0.05, 0.05]        # góc phông, chắc chắn là nền
    MAT = [0.50, 0.35]        # trên mặt người

    # Ngưỡng 0,1 % chứ không «bằng 0 tuyệt đối»: decoder trả LOGIT rồi ta cắt ở 0, nên vài chục
    # pixel lẻ trên một lưới 256² là nhiễu của phép cắt, không phải một vật được chọn.
    chi_am = sam.phan_vung_file(p, [NEN], [0], phuong_an=0, no=0.0)
    phep("một điểm ÂM trơ trọi ⇒ mặt nạ RỖNG", chi_am["dienTich"] <= 0.001,
         f"diện tích {chi_am['dienTich']:.6f}")

    hai_duong = sam.phan_vung_file(p, [NEN, MAT], [1, 1], phuong_an=0, no=0.0)
    duong_am = sam.phan_vung_file(p, [NEN, MAT], [1, 0], phuong_an=0, no=0.0)
    co = 1.0 - duong_am["dienTich"] / max(1e-9, hai_duong["dienTich"])
    phep("đổi điểm thứ hai từ DƯƠNG sang ÂM ⇒ mặt nạ co ≥ 30 %", co >= 0.30,
         f"{hai_duong['dienTich']:.4f} → {duong_am['dienTich']:.4f} (co {co * 100:.0f} %)")
    phep("thêm điểm dương thứ hai ⇒ mặt nạ NỞ RA",
         hai_duong["dienTich"] > sam.phan_vung_file(p, [NEN], [1], phuong_an=0,
                                                    no=0.0)["dienTich"],
         f"nở lên {hai_duong['dienTich']:.4f}")

    # GIỚI HẠN, đo và ghi lại — không phải một phép sẽ đỏ, mà một con số để lần sau khỏi đi đo
    # lại: điểm âm KHÔNG đục lỗ giữa một vật SAM tin là một khối liền. Cây cọ tô bớt làm việc đó.
    a = sam.phan_vung_file(p, [[0.5, 0.55]], [1], phuong_an=0, no=0.0)
    b = sam.phan_vung_file(p, [[0.5, 0.55], [0.72, 0.68]], [1, 0], phuong_an=0, no=0.0)
    phep("điểm âm GIỮA VẬT không làm mặt nạ nở ra", b["dienTich"] <= a["dienTich"] + 1e-6,
         f"{a['dienTich']:.4f} → {b['dienTich']:.4f} "
         f"(chỉ co {(1 - b['dienTich'] / a['dienTich']) * 100:.1f} % — dùng cọ tô bớt)")
    _MOC.append(f"điểm âm: {hai_duong['dienTich']:.4f} → {duong_am['dienTich']:.4f} "
                f"(co {co * 100:.0f} %) · âm trơ trọi ⇒ {chi_am['dienTich']:.4f}")


def bai_phuong_an_va_no() -> None:
    muc("PHƯƠNG ÁN & NỞ — hai núm mà app bấm thẳng")
    p = str(ANH_NHO)
    ds = [sam.phan_vung_file(p, [[0.5, 0.42]], [1], phuong_an=k, no=0.0)["dienTich"]
          for k in range(3)]
    phep("ba phương án cho ba diện tích KHÁC nhau", len(set(ds)) == 3,
         f"{[round(v, 4) for v in ds]}")
    phep("phuongAn ngoài khoảng bị kẹp, không nổ",
         sam.phan_vung_file(p, [[0.5, 0.42]], [1], phuong_an=9)["chon"] == 2, "9 ⇒ 2")

    khong_no = sam.phan_vung_file(p, [[0.5, 0.42]], [1], phuong_an=0, no=0.0)["dienTich"]
    co_no = sam.phan_vung_file(p, [[0.5, 0.42]], [1], phuong_an=0,
                               no=sam.NO_MAC_DINH)["dienTich"]
    phep("nở mặc định làm mặt nạ RỘNG RA (đón bóng + viền nhoè)", co_no > khong_no,
         f"{khong_no:.4f} → {co_no:.4f} (+{(co_no / khong_no - 1) * 100:.1f} %)")


def bai_chi_vao_dau_chon_do() -> None:
    muc("CHỈ VÀO ĐÂU CHỌN ĐÓ — hai điểm khác nhau phải cho hai vật khác nhau")
    p = str(ANH_LON)
    nguoi = sam.phan_vung_file(p, [[0.50, 0.55]], [1], no=0.0)
    vat = sam.phan_vung_file(p, [[0.18, 0.33]], [1], no=0.0)     # bông phấn trên tay
    phep("bấm vào người ⇒ mặt nạ LỚN", nguoi["dienTich"] > 0.30,
         f"{nguoi['dienTich']:.4f} khung")
    phep("bấm vào vật nhỏ ⇒ mặt nạ NHỎ", vat["dienTich"] < 0.10,
         f"{vat['dienTich']:.4f} khung")
    phep("hộp bao của vật nhỏ nằm quanh chỗ bấm",
         vat["hopTyLe"][0] <= 0.18 <= vat["hopTyLe"][0] + vat["hopTyLe"][2]
         and vat["hopTyLe"][1] <= 0.33 <= vat["hopTyLe"][1] + vat["hopTyLe"][3],
         f"{[round(v, 3) for v in vat['hopTyLe']]}")
    _MOC.append(f"chỉ đâu chọn đó: người {nguoi['dienTich']:.4f} · "
                f"vật nhỏ {vat['dienTich']:.4f} khung")


def bai_file_hong() -> None:
    muc("FILE — câu chỉ đúng chỗ, không phải AttributeError ở tận đáy")
    try:
        sam.phan_vung_file("/khong/co/file/nao.jpg", [[0.5, 0.5]], [1])
        phep("file không có ⇒ FileNotFoundError", False, "không ném")
    except FileNotFoundError as exc:
        phep("file không có ⇒ FileNotFoundError", True, f"«{exc}»")
    d = Path(tempfile.mkdtemp(prefix="sam-rac-")) / "rac.png"
    d.write_bytes(b"khong phai anh")
    try:
        sam.phan_vung_file(str(d), [[0.5, 0.5]], [1])
        phep("file hỏng ⇒ FileNotFoundError có lý do", False, "không ném")
    except FileNotFoundError as exc:
        phep("file hỏng ⇒ FileNotFoundError có lý do", "hỏng" in str(exc), f"«{exc}»")
    shutil.rmtree(d.parent, ignore_errors=True)


def main() -> int:
    print(f"kho trọng số : {sam.kho()}")
    print(f"EP ưu tiên   : {sam._thu_tu_ep()[0]}")

    bai_cat_dai()
    bai_chon_theo_hop()
    bai_tran_ram()
    bai_goi_y_sai()
    bai_thieu_trong_so()

    if not sam.co_model():
        print(f"\nBỎ QUA phần cần trọng số — còn thiếu {sam.thieu_file()} ở {sam.kho()}. "
              "Bốn bài thuần ở trên vẫn đã chạy.")
    else:
        bai_mot_diem(ANH_NHO, "ffhq/00293.png 1024²")
        bai_mot_diem(ANH_LON, "real/demo_train_10 5464×8192")
        bai_nho_nhung()
        bai_diem_am()
        bai_phuong_an_va_no()
        bai_chi_vao_dau_chon_do()
        bai_hop_dien_thoai()
        bai_file_hong()

    if _MOC:
        muc("SỐ ĐO (máy này, hôm nay)")
        for d in _MOC:
            print(f"      {d}")
        print(f"      nạp hai phiên: {sam.LOAD_MS:.0f} ms trên {sam.ep_dang_dung()}")

    print(f"\n{'═' * 80}\nTỔNG: {_SO_DAT} ĐẠT · {_SO_HONG} HỎNG — {_SO_DAT + _SO_HONG} phép")
    return 1 if _SO_HONG else 0


if __name__ == "__main__":
    sys.exit(main())
