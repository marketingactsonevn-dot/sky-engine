# -*- coding: utf-8 -*-
"""
GATE PHỤC HỒI CHI TIẾT (RestoreFormer, 04/09) — `retouch/face_restore.py` + bước `restore` của
`pipeline._portrait`.

Bảy điều được canh, và mỗi điều là một cách hỏng CỤ THỂ của đúng bài toán này:

  1 · CƯỜNG ĐỘ 0 trả về CHÍNH mảng vào — trùng bit VÀ trùng đối tượng. Một bản «no-op» đi qua
      đường phục hồi rồi trả một bản sao bằng nhau vẫn là một bản đã cấp phát 537 MB cho không.
  2 · ẢNH KHÔNG CÓ MẶT không đổi một pixel nào, kể cả khi hai núm bật hết cỡ.
  3 · KHÔNG CÓ ĐƯỜNG VIỀN quanh vùng dán — đo BƯỚC NHẢY của ảnh-hiệu tại vành mặt nạ, kèm một ca
      ĐỐI CHỨNG ÂM (mặt nạ gần như cứng) chứng minh phép đo còn khả năng bắt lỗi. Đây là bài
      quan trọng nhất của cả file: một bộ phục hồi mặt hỏng thì hỏng ở đúng chỗ này, và nó hỏng
      theo kiểu KHÔNG ném gì cả.
  4 · NHIỀU MẶT xử lý ĐỦ — không phải chỉ mặt to nhất.
  5 · THIẾU TRỌNG SỐ ⇒ một CÂU TIẾNG NGƯỜI có chỉ đường, không phải traceback.
  6 · vượt TRẦN RAM ⇒ từ chối có lời kèm ba con số (bài học SeedVR2, xem `upscale.py`).
  7 · HUỶ giữa chừng ném ra ngoài, không bị nuốt — đó là đường `pipeline._bao` dùng.

Kèm một bài SỐ ĐO (giây · RAM đỉnh) để báo cáo có con số thật, và một bài DANH TÍNH: sau khi
phục hồi ở cường độ 100, dò lại mốc khuôn mặt phải còn khớp — một model làm đẹp mà đổi khuôn mặt
thì nó không dùng được cho ảnh khách, dù ảnh ra có nét đến đâu.

Ảnh lấy từ `bench/corpus` sẵn có (KHÔNG tải ảnh mới). Thiếu trọng số ⇒ in BỎ QUA cho các bài cần
mạng và vẫn chạy ba bài không cần — cùng lệ `test_upscale.py`: trọng số nằm ngoài bản cài, và một
gate đỏ vì thiếu tài nguyên tuỳ chọn là một gate người ta sẽ học cách bỏ qua.

Chạy:  engine/.venv/bin/python tests/test_face_restore.py   (~30 s có trọng số, < 5 s khi thiếu)
"""
from __future__ import annotations

import os
import resource
import sys
import time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import face_restore as fr        # noqa: E402
from retouch import landmarks                 # noqa: E402

_CORPUS = Path(__file__).resolve().parents[1] / "bench" / "corpus" / "images"
#: Một mặt, IPD 256 — khổ ảnh 1024 nên hệ số căn ~0,46, tức đi qua CẢ nhánh bù tần cao.
MOT_MAT = _CORPUS / "ffhq" / "00293.png"
#: Hai mặt IPD 288 và 259 — bài «nhiều mặt» phải thấy CẢ HAI vùng đổi.
HAI_MAT = _CORPUS / "ffhq" / "41004.png"
#: Ảnh 45 MP thật của Đại ca — chỉ dùng cho bài SỐ ĐO.
ANH_LON = _CORPUS / "real" / "demo_train_10.JPG.jpg"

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


def _ram_dinh_mb() -> float:
    """RSS đỉnh của tiến trình. macOS trả BYTE (Linux trả KB) — quy về MB cho đúng cả hai."""
    v = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return v / 1e6 if sys.platform == "darwin" else v / 1e3


def _doc(p: Path) -> "tuple[np.ndarray, list]":
    bgr = cv2.imread(str(p))
    if bgr is None:
        raise FileNotFoundError(p)
    return bgr.astype(np.float32) / 255.0, landmarks.detect(bgr)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BA BÀI KHÔNG CẦN TRỌNG SỐ — chúng canh đúng phần phải đúng cả trên MÁY SẠCH
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_khong_bat() -> None:
    """
    Hai núm ở 0 ⇒ trả CHÍNH mảng vào.

    Kiểm `is`, không chỉ `array_equal`: hai mảng bằng nhau vẫn là hai lần cấp phát, và ở 45 MP
    float32 đó là 537 MB cho một lượt không làm gì. `is` là cách duy nhất phân biệt hai thứ ấy.

    Chạy KHI KHO RỖNG (env trỏ thư mục không có model) để chứng minh cửa trùng-bit đứng TRƯỚC
    cả phép hỏi đĩa: một preset không bật núm nào không được phép ném `ThieuTrongSo`.
    """
    print("\n[1] Không bật núm nào — trùng bit, và không hỏi tới model")
    img = np.random.default_rng(7).random((64, 64, 3), dtype=np.float32)
    gia = type("F", (), {})()                 # `faces` không rỗng để cửa kia không che mất cửa này
    cu = os.environ.get(fr.ENV_KHO)
    os.environ[fr.ENV_KHO] = "/khong-co-thu-muc-nay-04-09"
    try:
        ket("cả hai núm ở 0 ⇒ TRẢ CHÍNH mảng vào (`is`)",
            fr.phuc_hoi(img, [gia], cuong_do_mat=0, cuong_do_da=0) is img)
        ket("núm âm/giá trị lạ vẫn bị kẹp về 0 ⇒ vẫn trùng đối tượng",
            fr.phuc_hoi(img, [gia], cuong_do_mat=-30, cuong_do_da=0) is img)
    finally:
        if cu is None:
            os.environ.pop(fr.ENV_KHO, None)
        else:
            os.environ[fr.ENV_KHO] = cu


def bai_khong_co_mat() -> None:
    """Không có khuôn mặt ⇒ không đổi gì, kể cả khi hai núm bật hết cỡ."""
    print("\n[2] Ảnh không có mặt — hai núm 100 vẫn không đổi một pixel")
    y, x = np.mgrid[0:256, 0:256].astype(np.float32) / 255.0
    img = np.stack([x, y, (x + y) / 2], axis=2).astype(np.float32)
    thay = landmarks.detect((img * 255).astype(np.uint8))
    ket("`landmarks.detect` không thấy mặt nào trên ảnh dốc màu", not thay,
        f"{len(thay)} mặt")
    ra = fr.phuc_hoi(img, thay, cuong_do_mat=100, cuong_do_da=100)
    ket("trả CHÍNH mảng vào (`is`)", ra is img)


def bai_thieu_model() -> None:
    """
    Thiếu trọng số ⇒ `ThieuTrongSo` với một câu ĐỌC ĐƯỢC, không phải traceback ONNX.

    Ba điều bị canh trong câu ấy, vì thiếu một là người dùng đọc xong vẫn không biết làm gì:
    tên file · chỗ bấm để tải · kho đang tra.
    """
    print("\n[3] Thiếu trọng số — câu tiếng người, không traceback")
    img = np.random.default_rng(3).random((512, 512, 3), dtype=np.float32)
    bgr = (img * 255).astype(np.uint8)
    mat = landmarks.detect(cv2.imread(str(MOT_MAT)))
    cu = os.environ.get(fr.ENV_KHO)
    os.environ[fr.ENV_KHO] = "/khong-co-thu-muc-nay-04-09"
    fr.reset()
    try:
        cau = ""
        try:
            fr.phuc_hoi(img, mat, cuong_do_mat=50)
        except fr.ThieuTrongSo as exc:
            cau = str(exc)
        except Exception as exc:               # noqa: BLE001 — CHÍNH nó là thứ bài này cấm
            cau = f"!! {type(exc).__name__}: {exc}"
        ket("ném đúng `ThieuTrongSo`, không phải lỗi khác", cau.startswith("Chưa có"),
            cau[:70])
        ket("câu nói TÊN FILE", fr.TEN_FILE in cau)
        ket("câu chỉ ĐƯỜNG ĐI (Trung tâm cấu hình)", "Trung tâm cấu hình" in cau)
        ket("câu nói KHO ĐANG TRA", "/khong-co-thu-muc-nay-04-09" in cau)
        ket("không có dấu vết traceback trong câu", "Traceback" not in cau and "\n" not in cau)
        ket("`co_model()` = False khi kho rỗng", not fr.co_model())
        _ = bgr                                # giữ tham chiếu, tránh cảnh báo biến thừa
    finally:
        if cu is None:
            os.environ.pop(fr.ENV_KHO, None)
        else:
            os.environ[fr.ENV_KHO] = cu
        fr.reset()


def bai_tran_ram() -> None:
    """
    Vượt trần RAM ⇒ `QuaTran` kèm BA con số. Ép RAM máy xuống bằng env `RETOUCH_RAM_BYTES` —
    `ramtran.ram_bytes_hieu_luc` đọc nó trước khi hỏi `sysctl`, nên bài này không cần một máy nhỏ.
    """
    print("\n[4] Trần RAM — từ chối có lời, không sập máy")
    tran_that = fr.tran_pixel_hop()
    cu = os.environ.get(fr.__dict__["ramtran"].ENV_RAM)
    os.environ[fr.__dict__["ramtran"].ENV_RAM] = str(1024 * 1024)      # 1 MiB
    try:
        ket("trần co theo RAM máy (1 MiB ⇒ trần rất nhỏ)",
            fr.tran_pixel_hop() < 100_000, f"{fr.tran_pixel_hop()} px")
        img, mat = _doc(MOT_MAT)
        if not mat:
            return ket("có mặt trong ảnh mẫu", False)
        cau = ""
        try:
            fr.phuc_hoi(img, mat, cuong_do_mat=100)
        except fr.QuaTran as exc:
            cau = str(exc)
        except fr.ThieuTrongSo:
            return ket("BỎ QUA bài trần RAM — chưa có trọng số", True)
        ket("ném `QuaTran`", cau.startswith("Hộp khuôn mặt"), cau[:70])
        ket("câu có ĐỦ BA con số (khổ hộp · triệu điểm ảnh · trần)",
            "×" in cau and "triệu điểm ảnh" in cau and "vượt trần" in cau)
        ket("câu chỉ CÁCH HẠ XUỐNG", "Khổ ảnh" in cau)
    finally:
        if cu is None:
            os.environ.pop(fr.__dict__["ramtran"].ENV_RAM, None)
        else:
            os.environ[fr.__dict__["ramtran"].ENV_RAM] = cu
        ket("trần trở lại con số thật sau khi bỏ env", fr.tran_pixel_hop() == tran_that,
            f"{tran_that / 1e6:.0f} triệu px")


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BÀI ĐƯỜNG VIỀN — TRỌNG TÂM CỦA CẢ FILE
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _khoang_cach_ky(face, hw: tuple) -> np.ndarray:
    """
    KHOẢNG CÁCH CÓ DẤU tới đường bao `Face.oval`, tính bằng pixel: âm trong mặt, dương ngoài mặt.
    Đây là trục để trải ảnh-hiệu ra thành một đường cong theo bán kính.
    """
    trong = np.zeros(hw, np.uint8)
    cv2.fillPoly(trong, [np.round(face.oval).astype(np.int32)], 255)
    d_ngoai = cv2.distanceTransform((trong == 0).astype(np.uint8), cv2.DIST_L2, 5)
    d_trong = cv2.distanceTransform((trong > 0).astype(np.uint8), cv2.DIST_L2, 5)
    return (d_ngoai - d_trong).astype(np.float32)


def _buoc_theo_ban_kinh(d: np.ndarray, ky: np.ndarray, xa: int = 20) -> "tuple[float, list]":
    """
    Bước nhảy lớn nhất của HỒ SƠ THEO BÁN KÍNH của ảnh-hiệu quanh viền mặt.

    VÌ SAO KHÔNG ĐO THẲNG `max |∇(ra − gốc)|` Ở VÀNH — bản đầu của gate này làm đúng thế và nó
    đo SAI, đo được: nó cho 12,7/255 trên một bản dán KHÔNG có đường viền nào nhìn thấy. Lý do là
    một đẳng thức, không phải một cảm nhận:

        ∇(w·Δ) = (∇w)·Δ  +  w·(∇Δ)          Δ = bản phục hồi − gốc, w = mặt nạ

    Số hạng ĐẦU là đường viền (mặt nạ đổi đột ngột). Số hạng SAU là mạng dựng sợi tóc và mi khác
    ảnh gốc ở ngay mép mặt — nó LỚN, nó ĐÚNG, và nó không phải lỗi. Một phép đo cộng cả hai rồi
    lấy max thì luôn đọc ra số hạng thứ hai.

    Cách tách chúng: đường viền là một cạnh chạy VÒNG QUANH mặt ở gần như cùng một bán kính, còn
    khác biệt kết cấu rải rác và đổi dấu. Nên trải ảnh-hiệu theo khoảng cách có dấu tới viền, lấy
    TRUNG BÌNH trên mỗi vành 1 px (trung bình trên hàng nghìn pixel ⇒ phần rải rác triệt tiêu,
    phần chạy vòng quanh thì không), rồi đo bước nhảy giữa hai vành kề nhau. Một mặt nạ cứng cho
    một bậc dựng đứng tại đúng vành 0; một mặt nạ mềm cho một dốc thoải trải trên vài chục vành.
    """
    dm = np.abs(d).max(axis=2) if d.ndim == 3 else np.abs(d)
    ho_so = []
    for r in range(-xa, xa + 1):
        o = (ky >= r) & (ky < r + 1)
        # BỎ QUA VÀNH RỖNG, không ghi 0 vào chỗ ấy. `distanceTransform` trả 0 cho pixel NỀN, nên
        # `ky` nhảy từ −1 sang +1 và vành `[0, 1)` không bao giờ có pixel nào. Bản đầu ghi 0.0 vào
        # đó và tự chế ra một «bước nhảy» bằng cả biên độ ngay giữa hồ sơ — một cái hố do phép đo
        # đào ra, không phải một đường viền của ảnh. Nó làm gate ĐỎ trên một bản dán đúng.
        if o.any():
            ho_so.append((r, float(dm[o].mean())))
    b = max(abs(ho_so[i + 1][1] - ho_so[i][1]) for i in range(len(ho_so) - 1))
    return b, [v for _, v in ho_so]


def bai_duong_vien() -> None:
    """
    Không có đường viền quanh vùng dán — và ca ĐỐI CHỨNG ÂM chứng minh phép đo bắt được lỗi.

    Đối chứng âm dựng bằng cách hạ `_MEM_IPD`/`_CO_IPD` xuống gần 0, tức bỏ dải mềm. Đúng khuôn
    «lề 0» của `test_upscale.py`: một ngưỡng mà cả bản đúng LẪN bản hỏng đều qua là một ngưỡng
    không canh gì cả.
    """
    print("\n[5] Đường viền quanh vùng dán — đo bước nhảy tại vành mặt")
    img, mat = _doc(MOT_MAT)
    if not mat:
        return ket("có mặt trong ảnh mẫu", False)
    face = mat[0]
    ky = _khoang_cach_ky(face, img.shape[:2])
    # NỀN = biên độ đổi ở SÂU TRONG mặt (0,3·IPD tính từ viền vào). Mọi con số dưới đây đo bằng
    # TỈ LỆ với nó chứ không bằng /255, và đó là điều làm phép đo này có nghĩa: «bậc 1/255» là
    # to hay nhỏ còn tuỳ mạng đổi nhiều hay ít trên tấm ảnh ấy. Tỉ lệ thì không — nó trả lời
    # đúng câu phải hỏi: *một vành 1 px có ôm bao nhiêu PHẦN của toàn bộ thay đổi?* Mặt nạ cứng
    # dồn gần như tất cả vào một vành (tỉ lệ ≈ 1); mặt nạ mềm trải ra vài chục vành (≈ 1/vài chục).
    sau = ky < -0.3 * face.ipd

    ra = fr.phuc_hoi(img, mat, cuong_do_mat=100)
    b_mem, hs_mem = _buoc_theo_ban_kinh(ra - img, ky)
    nen_mem = float(np.abs(ra - img).max(2)[sau].mean())
    ti_mem = b_mem / max(nen_mem, 1e-9)

    # ĐỐI CHỨNG ÂM: mặt nạ CỨNG HẲN — thay luôn `_mem_oval` bằng một bản 0/1 không co, không mờ.
    # Vặn `_MEM_IPD` xuống 1e-4 là chưa đủ cứng: `_mem_oval` còn một sàn `max(1.0, …)` cho sigma,
    # nên nó vẫn trải bậc ra 3 px và ca đối chứng suýt lọt qua ngưỡng. Đối chứng phải là ca hỏng
    # THẬT, không phải một ca gần hỏng.
    that = fr._mem_oval

    def cung(hop_hw, oval, ipd):
        m = np.zeros(hop_hw, np.float32)
        cv2.fillPoly(m, [np.round(oval).astype(np.int32)], 1.0)
        return m

    fr._mem_oval = cung
    try:
        ra_cung = fr.phuc_hoi(img, mat, cuong_do_mat=100)
    finally:
        fr._mem_oval = that
    b_cung, _ = _buoc_theo_ban_kinh(ra_cung - img, ky)
    ti_cung = b_cung / max(float(np.abs(ra_cung - img).max(2)[sau].mean()), 1e-9)

    # NGƯỠNG 0,10 — không một vành 1 px nào được ôm quá 10% tổng thay đổi. Với dải mềm sigma
    # 0,10·IPD thì giá trị lý thuyết là ~1/(2,5·sigma) ≈ 1,6% trên khuôn mặt IPD 256, nên 10% để
    # rộng gấp sáu cho mọi khuôn mặt và mọi khổ ảnh — mà ca đối chứng ngay dưới vẫn vượt nó xa.
    print(f"      hồ sơ ‖Δ‖ theo bán kính (×255, quanh viền): "
          f"{[round(v * 255, 1) for v in hs_mem[14:26]]} · nền {nen_mem * 255:.1f}/255")
    ket("không vành 1 px nào ôm > 10% tổng thay đổi (mặt nạ mềm)", ti_mem <= 0.10,
        f"{ti_mem * 100:.1f}% · bậc {b_mem * 255:.3f}/255")
    ket("ĐỐI CHỨNG ÂM: mặt nạ cứng phải VƯỢT ngưỡng (phép đo còn bắt được lỗi)",
        ti_cung > 0.10, f"{ti_cung * 100:.0f}% — gấp {ti_cung / max(ti_mem, 1e-9):.0f} lần")

    # Ngoài vành mặt nạ thì KHÔNG một pixel nào được đổi: mạng không có việc gì ở tóc và phông.
    ngoai = np.zeros(img.shape[:2], np.uint8)
    cv2.fillPoly(ngoai, [np.round(face.oval).astype(np.int32)], 255)
    ngoai = cv2.dilate(ngoai, cv2.getStructuringElement(
        cv2.MORPH_ELLIPSE, (2 * int(0.5 * face.ipd) + 1,) * 2)) == 0
    ket("ngoài vùng mặt (nới 0,5·IPD) không đổi một pixel",
        float(np.abs(ra - img).max(2)[ngoai].max()) * 255.0 < 0.5,
        f"maxΔ {float(np.abs(ra - img).max(2)[ngoai].max()) * 255.0:.3f}/255")


def bai_cuong_do() -> None:
    """Cường độ là một phép HOÀ TUYẾN TÍNH — 50 phải nằm đúng giữa 0 và 100."""
    print("\n[6] Cường độ hoà tuyến tính giữa gốc và bản phục hồi")
    img, mat = _doc(MOT_MAT)
    if not mat:
        return ket("có mặt trong ảnh mẫu", False)
    a100 = fr.phuc_hoi(img, mat, cuong_do_mat=100)
    a50 = fr.phuc_hoi(img, mat, cuong_do_mat=50)
    giua = (img + a100) / 2.0
    lech = float(np.abs(a50 - giua).max()) * 255.0
    ket("50 = trung điểm của 0 và 100 (lệch < 0,5/255)", lech < 0.5, f"{lech:.4f}/255")


def bai_nhieu_mat() -> None:
    """Nhiều mặt ⇒ MỌI mặt được xử lý, không phải mỗi mặt to nhất."""
    print("\n[7] Nhiều khuôn mặt — mặt nào cũng được xử lý")
    img, mat = _doc(HAI_MAT)
    ket("ảnh mẫu có ≥ 2 mặt", len(mat) >= 2, f"{len(mat)} mặt")
    if len(mat) < 2:
        return
    ra = fr.phuc_hoi(img, mat, cuong_do_mat=100)
    d = np.abs(ra - img).max(2)
    for i, f in enumerate(mat):
        m = np.zeros(img.shape[:2], np.uint8)
        cv2.fillPoly(m, [np.round(f.oval).astype(np.int32)], 255)
        ti_le = float((d[m > 0] > 1 / 255).mean()) * 100.0
        ket(f"mặt #{i + 1} (IPD {f.ipd:.0f}) có pixel đổi", ti_le > 20.0, f"{ti_le:.0f}% đổi")


def bai_huy() -> None:
    """`moc` ném ⇒ ngoại lệ đi THẲNG ra ngoài, không bị nuốt — đường `pipeline._bao` dùng."""
    print("\n[8] Huỷ giữa chừng — ngoại lệ của `moc` không bị nuốt")
    img, mat = _doc(HAI_MAT)
    if not mat:
        return ket("có mặt trong ảnh mẫu", False)

    class Huy(RuntimeError):
        pass

    dem = [0]

    def moc(_i, _n):
        dem[0] += 1
        raise Huy("huỷ")

    ra = None
    try:
        ra = fr.phuc_hoi(img, mat, cuong_do_mat=100, moc=moc)
    except Huy:
        ket("ngoại lệ từ `moc` ném ra ngoài nguyên vẹn", True)
    else:
        ket("ngoại lệ từ `moc` ném ra ngoài nguyên vẹn", False, f"trả về {type(ra)}")
    ket("huỷ ở MẶT ĐẦU TIÊN, không chờ hết mọi mặt", dem[0] == 1, f"{dem[0]} tick")


def bai_danh_tinh() -> None:
    """
    Sau phục hồi ở cường độ 100, dò lại mốc khuôn mặt phải còn khớp — TRÊN NHIỀU ẢNH.

    ĐO TRÊN SÁU ẢNH, KHÔNG MỘT — và đó là bài học rút ra ngay trong đợt dựng gate này. Bản đầu
    chạy đúng một ảnh (`00293.png`) và đọc 3,5% IPD; con số ấy trông như «mạng vẽ lại chút ít» và
    suýt được viết vào một ngưỡng 4%. Chạy thêm bảy ảnh mới lộ ra sự thật: ảnh xấu nhất lệch
    **41% IPD** vì HỘP CẮT VÀO MẠNG quá nhỏ (xem khối «HAI HỘP» trong `face_restore.py`) — một
    lỗi thật, không phải đặc tính của model. Một ngưỡng hiệu chỉnh theo một tấm ảnh sẽ đóng dấu
    xanh cho đúng con bug ấy.

    HAI PHÉP, mỗi phép bắt một loại hồi quy khác nhau:
      · TRUNG VỊ ≤ 3% IPD — canh sự trôi từ từ (ai đó đổi phép nội suy, đổi mốc căn).
      · MỖI ẢNH ≤ 8% IPD — canh sự SẬP (đúng con bug hộp cắt: 41%). Nới tay có chủ ý, vì phổ đo
        được ở cường độ 100 trên tám ảnh ffhq là 1,2 – 7,0% và hai đầu trên là hai ảnh KHÓ thật:
        một ảnh có micro che khoé môi, một ảnh cười lớn nheo mắt — chỗ mạng buộc phải đoán.
    Ngưỡng theo IPD chứ không theo pixel, cùng lệ mọi ngưỡng hình học của engine này.
    """
    print("\n[9] Danh tính — mốc khuôn mặt không dịch chỗ (6 ảnh)")
    anh = sorted((_CORPUS / "ffhq").glob("*.png"))[:6]
    if len(anh) < 3:
        return ket("có đủ ảnh chân dung trong corpus", False, f"{len(anh)} ảnh")
    p95s: list[float] = []
    for p in anh:
        img, mat = _doc(p)
        if not mat:
            continue
        ra = fr.phuc_hoi(img, mat, cuong_do_mat=100)
        lai = landmarks.detect((np.clip(ra, 0, 1) * 255).astype(np.uint8))
        if len(lai) != len(mat):
            ket(f"{p.name}: số mặt không đổi sau phục hồi", False,
                f"{len(mat)} → {len(lai)}")
            continue
        d = np.linalg.norm(lai[0].pts - mat[0].pts, axis=1)
        p95s.append(float(np.percentile(d, 95)) / mat[0].ipd * 100.0)
    print("      p95 mỗi ảnh (% IPD): " + " · ".join(f"{v:.2f}" for v in p95s))
    ket("đo được trên ≥ 3 ảnh", len(p95s) >= 3, f"{len(p95s)} ảnh")
    if not p95s:
        return
    ket("TRUNG VỊ p95 lệch mốc ≤ 3% IPD", float(np.median(p95s)) <= 3.0,
        f"{float(np.median(p95s)):.2f}% IPD")
    ket("MỖI ảnh ≤ 8% IPD (canh ca sập, xem docstring)", max(p95s) <= 8.0,
        f"tệ nhất {max(p95s):.2f}% IPD")


def bai_do_that() -> None:
    """SỐ ĐO cho báo cáo: giây và RAM đỉnh, trên ảnh 45 MP THẬT của Đại ca."""
    print("\n[10] Số đo thật — ảnh 45 MP")
    if not ANH_LON.is_file():
        return ket("có ảnh bench 45 MP", False, str(ANH_LON))
    bgr = cv2.imread(str(ANH_LON))
    img = bgr.astype(np.float32) / 255.0
    t0 = time.perf_counter()
    mat = landmarks.detect(bgr)
    t_do = time.perf_counter() - t0
    ram0 = _ram_dinh_mb()
    t0 = time.perf_counter()
    ra = fr.phuc_hoi(img, mat, cuong_do_mat=80)
    t_ph = time.perf_counter() - t0
    ram1 = _ram_dinh_mb()
    hop = ra is not img
    print(f"      ảnh {bgr.shape[1]}×{bgr.shape[0]} ({bgr.shape[0] * bgr.shape[1] / 1e6:.1f} MP) · "
          f"{len(mat)} mặt (IPD {mat[0].ipd:.0f}) · dò {t_do:.2f} s")
    print(f"      phục hồi {t_ph:.2f} s · EP {fr.ep_dang_dung()} · "
          f"RAM đỉnh {ram0:.0f} → {ram1:.0f} MB")
    ket("có đổi pixel trên ảnh 45 MP", hop)
    # 1,15 s/mặt + phí dán trên một hộp mặt lớn. Trần 8 s là hàng rào chống hồi quy (ví dụ ai đó
    # vô tình bỏ hộp làm việc và dán trên toàn khung 45 MP), không phải một mục tiêu hiệu năng.
    ket("dưới 8 s cho một mặt trên ảnh 45 MP", t_ph < 8.0, f"{t_ph:.2f} s")


def bai_trang_thai() -> None:
    """`trang_thai()` — bản khai chẩn đoán: đủ khoá, và từng khoá khớp phép đo sống."""
    print("\n[11] Bản khai trạng thái `trang_thai()`")
    tt = fr.trang_thai()
    can = {"sanSang", "kho", "file", "byte", "thieu", "ep", "epUuTien",
           "tranPixelHop", "msMoiMat", "napMs", "khoMang", "heSoDa"}
    ket("đủ 12 khoá", can <= set(tt), f"thiếu {sorted(can - set(tt))}")
    ket("`sanSang` khớp `co_model()`", tt["sanSang"] == fr.co_model())
    ket("`thieu` rỗng ⇔ sẵn sàng", bool(tt["thieu"]) != tt["sanSang"])
    ket("`khoMang` = 512 (khổ cố định trong đồ thị ONNX)", tt["khoMang"] == 512)


def main() -> int:
    print(f"kho trọng số: {fr.kho()}")
    for p in (MOT_MAT, HAI_MAT):
        if not p.is_file():
            print(f"BỎ QUA: không có {p}")
            return 0

    # Bốn bài này KHÔNG cần trọng số — chúng canh đúng phần phải đúng cả trên máy sạch.
    bai_khong_bat()
    bai_khong_co_mat()
    bai_thieu_model()
    bai_trang_thai()

    if not fr.co_model():
        print(f"\nBỎ QUA phần cần trọng số — chưa tải RestoreFormer (chờ ở {fr.kho()}). "
              f"Bốn bài không cần mạng ở trên vẫn đã chạy.")
    else:
        bai_tran_ram()
        bai_duong_vien()
        bai_cuong_do()
        bai_nhieu_mat()
        bai_huy()
        bai_danh_tinh()
        bai_do_that()

    print(f"\n{OK} ✓ · {HONG} ✗ — {OK + HONG} phép")
    return 1 if HONG else 0


if __name__ == "__main__":
    sys.exit(main())
