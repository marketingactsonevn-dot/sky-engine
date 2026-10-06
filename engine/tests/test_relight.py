# -*- coding: utf-8 -*-
"""
GATE ÁNH SÁNG 3D (04/09) — `retouch/relight.py` + bước `pipeline._anh_sang_3d`.

Bảy điều được canh. Mỗi điều là một LỜI HỨA cụ thể của hai cái núm, và một lời hứa không đo được
thì không phải lời hứa:

  1 · CƯỜNG ĐỘ 0 ⇒ ảnh ra TRÙNG BIT ảnh vào (cả hai núm). Không «gần bằng», không «sai số
      float» — trùng bit, và hàm còn trả về CHÍNH mảng vào.
  2 · ĐÈN TỪ TRÁI làm nửa TRÁI sáng lên nhiều hơn nửa PHẢI (đo trung bình độ sáng hai nửa), và
      đèn từ PHẢI đảo đúng dấu ấy — ĐỐI CHỨNG này là thứ phân biệt «một ngọn đèn có hướng» với
      «một nấc tăng phơi sáng», tức đúng cách hỏng mà cả file `relight.py` sinh ra để tránh.
  3 · KHÔNG CÓ PIXEL CHÁY MỚI quá ngưỡng — phép kẹp mềm phải giữ được lời hứa của nó.
  4 · SẮC ĐỘ KHÔNG ĐỔI: hue của mọi pixel giữ nguyên (phép nhân một hệ số cho cả ba kênh).
  5 · KHỬ BÓNG làm GIẢM độ lệch sáng giữa hai bên MẶT trên một ảnh CÓ BÓNG THẬT.
  6 · THIẾU MODEL ⇒ một CÂU TIẾNG NGƯỜI, không phải traceback.
  7 · VƯỢT TRẦN RAM ⇒ từ chối có lời kèm ba con số (bài học SeedVR2), không phải sập máy.

HAI BÀI ĐO TRÊN HAI MẶT NẠ KHÁC NHAU, VÀ ĐÓ LÀ CHỦ Ý. Bài 2 hỏi «ngọn đèn có hướng không» nên
chia đôi theo TRỌNG TÂM CHỦ THỂ, trọng số bằng mặt nạ chủ thể — đèn cố ý chỉ rọi lên chủ thể, và
chia đôi KHUNG ở đây là đo xem người mẫu đứng lệch về bên nào (bản đầu chia theo khung và bài
đối chứng ĐỎ vì đúng lý do ấy). Bài 5 hỏi «bóng trên MẶT có nhạt đi không» nên chia theo trọng
tâm VÙNG DA — đo cả khung ở đó là đo cái phông, thứ mà phép khử bóng cố ý không đụng tới.

MỘT ĐIỀU PHẢI NÓI TRƯỚC VỀ CON SỐ CỦA BÀI 5. Phép khử bóng khớp một mô hình chiếu sáng theo pháp
tuyến rồi chỉ nâng PHẦN DƯ; nửa mặt tối vì quay khỏi đèn nằm gọn trong mô hình ấy nên nó KHÔNG
đụng vào — đó là khối, không phải bóng đổ. Nên trên một ảnh mà cả nửa mặt chìm trong bóng, chỉ số
«lệch sáng hai bên» giảm ÍT, và giảm ít là kết quả ĐÚNG chứ không phải một phép yếu. Ngưỡng của
gate vì vậy đặt ở «giảm thật sự», không đặt ở một tỉ lệ phần trăm to cho đẹp.

Ảnh dùng đều là ảnh ĐÃ CÓ trong `bench/corpus` — không tải ảnh mới.

Thiếu trọng số ⇒ in BỎ QUA và vẫn chạy trọn ba bài không cần model (lệ `test_upscale.py`): model
nằm ngoài bản cài, và một gate đỏ vì thiếu tài nguyên tuỳ chọn là một gate người ta học cách bỏ qua.

Chạy:  engine/.venv/bin/python tests/test_relight.py    (~25 s có model, < 2 s khi thiếu)
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import relight  # noqa: E402

CORPUS = Path(__file__).resolve().parents[1] / "bench" / "corpus" / "images"
#: Chân dung nắng gắt, BÓNG ĐỔ THẬT cắt ngang mắt và má trái. Đây là ảnh của bài 5.
ANH_BONG = CORPUS / "ffhq" / "02929.png"
#: Chân dung ánh sáng đều — dùng cho bài đèn ảo, để phần thay đổi đo được là của ĐÈN chứ không
#: phải của một cái bóng có sẵn.
ANH_DEU = CORPUS / "ffhq" / "00293.png"

#: Khổ làm việc của gate. Đủ lớn để `faceparse` và model chiều sâu chạy đúng chế độ thật, đủ nhỏ
#: để cả bộ gate dưới nửa phút.
KHO = 1024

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


def _doc(p: Path) -> np.ndarray:
    """BGR uint8 vuông `KHO`. `INTER_AREA` — thu ảnh bằng lấy mẫu điểm là tự thêm răng cưa."""
    im = cv2.imread(str(p))
    h, w = im.shape[:2]
    sc = KHO / max(h, w)
    if sc < 1.0:
        im = cv2.resize(im, (int(round(w * sc)), int(round(h * sc))),
                        interpolation=cv2.INTER_AREA)
    return im


def _f32(u8: np.ndarray) -> np.ndarray:
    return u8.astype(np.float32) / 255.0


def _u8(f: np.ndarray) -> np.ndarray:
    return (np.clip(f, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8)


def _xam(u8: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(u8, cv2.COLOR_BGR2GRAY).astype(np.float32)


def _mat_na_chu_the(u8: np.ndarray):
    from retouch import subject
    tho = subject.detect(u8)
    if tho is None:
        return None
    return subject.at(tho, u8.shape[:2], guide=u8)


def _mat_na_da(u8: np.ndarray):
    from retouch import faceparse
    return faceparse.skin_alpha(u8)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BA BÀI KHÔNG CẦN MODEL — chúng canh đúng phần phải đúng cả trên máy sạch
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_khong_lam_gi() -> None:
    """
    Bài 1. Cường độ 0 ⇒ TRÙNG BIT, và trả về CHÍNH mảng vào.

    `is` chứ không chỉ `array_equal`: nhánh thoát-sớm phải đứng TRƯỚC cả lượt chạy model, không
    phải sau nó. Một bản «chạy hết rồi nhân với 0» cũng cho ảnh trùng bit — và trả 250 ms cho
    mỗi nấc kéo của một cái núm đang tắt.
    """
    print("\n[1] Cường độ 0 — không đụng một bit nào")
    src = _f32(_doc(ANH_DEU)) if ANH_DEU.is_file() else np.full((64, 64, 3), 0.5, np.float32)

    ra = relight.dung_lai_anh_sang(src, ngang_do=-70, cao_do=30, cuong_do=0.0, do_mem=0.3)
    ket("đèn ảo · cường độ 0 trả CHÍNH mảng vào", ra is src)
    ket("đèn ảo · cường độ 0 trùng bit", bool(np.array_equal(ra, src)))

    ra2 = relight.khu_bong_do(src, suc=0.0)
    ket("khử bóng · sức 0 trả CHÍNH mảng vào", ra2 is src)
    ket("khử bóng · sức 0 trùng bit", bool(np.array_equal(ra2, src)))


def bai_thieu_model() -> None:
    """
    Bài 6. Kho rỗng ⇒ `ThieuTrongSo` với một câu người đọc được, KHÔNG phải traceback ONNX.

    Câu phải nói ba thứ: thiếu CÁI GÌ, tải Ở ĐÂU, và kho đang tra là thư mục nào. Thiếu vế thứ
    ba thì người đã dời kho sang ổ ngoài không có cách nào biết app đang nhìn nhầm chỗ.
    """
    print("\n[6] Thiếu model — câu tiếng người, không traceback")
    import os
    import tempfile

    cu = os.environ.get(relight.ENV_KHO)
    # 04/09: model chiều sâu CÒN MỘT BẢN ĐI KÈM APP (`engine/models/…_small.onnx`, trùng byte với
    # file kho chung) — `duong_model()` rơi về nó, nên «kho rỗng» KHÔNG còn nghĩa là «không có
    # model». Muốn thử nhánh thiếu thật thì phải giấu cả hai; đó chính là hợp đồng mới.
    ban_di_kem_cu = relight._BAN_DI_KEM
    with tempfile.TemporaryDirectory() as rong:
        os.environ[relight.ENV_KHO] = rong
        relight._BAN_DI_KEM = Path(rong) / "khong-co-file-nay.onnx"
        relight.reset()
        src = np.full((64, 64, 3), 0.5, np.float32)
        try:
            relight.dung_lai_anh_sang(src, ngang_do=0, cao_do=0, cuong_do=0.5, do_mem=0.2)
            ket("kho rỗng ⇒ ném ThieuTrongSo", False, "không ném gì cả")
        except relight.ThieuTrongSo as e:
            cau = str(e)
            ket("kho rỗng ⇒ ném ThieuTrongSo", True)
            ket("câu nói rõ TÊN FILE còn thiếu", relight.TEN_FILE in cau)
            ket("câu chỉ đường về Trung tâm cấu hình", "Trung tâm cấu hình" in cau)
            ket("câu nói KHO đang tra", rong in cau, cau[:70] + "…")
            ket("câu không phải traceback", "Traceback" not in cau and len(cau) < 400)
        except Exception as e:  # noqa: BLE001
            ket("kho rỗng ⇒ ném ThieuTrongSo", False, f"ném {type(e).__name__}: {e}")
        finally:
            if cu is None:
                os.environ.pop(relight.ENV_KHO, None)
            else:
                os.environ[relight.ENV_KHO] = cu
            relight._BAN_DI_KEM = ban_di_kem_cu
            relight.reset()


def bai_tran_ram() -> None:
    """
    Bài 7. Vượt trần ⇒ `QuaTran` kèm BA con số, và trần phải đứng TRƯỚC lượt suy diễn.

    Không cấp phát ảnh thật để thử: bịa một mảng 0×0 rồi giả khổ là không đo gì cả. Thay vào đó
    hạ trần bằng cách hạ `RETOUCH_RAM_BYTES` — đúng cửa mà `ramtran` đã mở cho test.
    """
    print("\n[7] Trần RAM — từ chối có lời, không sập máy")
    import os

    cu = os.environ.get("RETOUCH_RAM_BYTES")
    os.environ["RETOUCH_RAM_BYTES"] = str(4 * 1024 * 1024)      # 4 MiB ⇒ trần ≈ 20 000 pixel
    try:
        tran = relight.tran_pixel()
        src = np.full((512, 512, 3), 0.5, np.float32)           # 262 144 pixel — vượt hẳn
        ket("trần hạ theo RAM khai ở env", tran < 512 * 512, f"trần {tran} pixel")
        try:
            relight.dung_lai_anh_sang(src, ngang_do=0, cao_do=0, cuong_do=0.5, do_mem=0.2)
            ket("vượt trần ⇒ ném QuaTran", False, "không ném gì cả")
        except relight.QuaTran as e:
            cau = str(e)
            ket("vượt trần ⇒ ném QuaTran", True)
            ket("câu có khổ ảnh · trần · chế độ GB",
                "512×512" in cau and "trần" in cau and "GB" in cau, cau[:80] + "…")
        except relight.ThieuTrongSo:
            # Trần phải được xét TRƯỚC khi đi hỏi model. Rơi vào đây nghĩa là thứ tự sai.
            ket("vượt trần ⇒ ném QuaTran", False, "xét model trước trần — sai thứ tự")
    finally:
        if cu is None:
            os.environ.pop("RETOUCH_RAM_BYTES", None)
        else:
            os.environ["RETOUCH_RAM_BYTES"] = cu


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BỐN BÀI CẦN MODEL
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_huong_den() -> None:
    """
    Bài 2 + 3 + 4. Đèn có HƯỚNG · không cháy thêm · không đổi sắc độ.

    ĐỐI CHỨNG là phần quan trọng nhất: chạy đúng một lần với đèn từ trái rồi so hai nửa là một
    phép đo có thể xanh nhờ hình dạng của riêng tấm ảnh ấy. Chạy thêm một lượt đèn từ PHẢI và
    đòi dấu ĐẢO lại thì cái duy nhất giải thích được cả hai kết quả là hướng của ngọn đèn.
    """
    print("\n[2-4] Đèn ảo — có hướng, không cháy, không đổi sắc độ")
    if not ANH_DEU.is_file():
        print(f"  BỎ QUA: không có {ANH_DEU}")
        return
    u8 = _doc(ANH_DEU)
    src = _f32(u8)
    sa = _mat_na_chu_the(u8)
    g0 = _xam(u8)

    # ── HAI NỬA CỦA CHỦ THỂ, KHÔNG PHẢI HAI NỬA CỦA KHUNG ────────────────────────────────
    # Chia đôi KHUNG là đo xem người mẫu đứng lệch về bên nào: trên `00293` chủ thể chiếm gần
    # trọn nửa trái, nên nửa trái sáng lên nhiều hơn với MỌI hướng đèn và phép đo mất khả năng
    # phân biệt. Đèn ở đây cố ý chỉ rọi lên chủ thể (`relight.dung_lai_anh_sang`), nên trục
    # chia phải là TRỌNG TÂM CHỦ THỂ và trọng số phải là chính mặt nạ ấy.
    if sa is None:
        ket("dò được chủ thể", False, "subject.detect trả None")
        return
    a = np.asarray(sa, dtype=np.float32)
    ys, xs = np.nonzero(a > 0.5)
    cx = float(xs.mean())
    X = np.arange(u8.shape[1], dtype=np.float32)[None, :]
    wl, wr = (X < cx) * a, (X >= cx) * a

    def delta(ngang: float) -> tuple[float, float, np.ndarray]:
        ra = relight.dung_lai_anh_sang(src, ngang_do=ngang, cao_do=20.0,
                                       cuong_do=0.6, do_mem=0.15, sub_alpha=sa)
        d = _xam(_u8(ra)) - g0
        return (float((d * wl).sum() / wl.sum()),
                float((d * wr).sum() / wr.sum()), ra)

    trai_l, trai_r, ra_trai = delta(-60.0)
    phai_l, phai_r, _ = delta(+60.0)
    ket("đèn từ TRÁI: nửa trái sáng lên nhiều hơn nửa phải",
        trai_l > trai_r, f"Δ trái {trai_l:+.2f} · Δ phải {trai_r:+.2f} (/255)")
    ket("đèn từ PHẢI: dấu ĐẢO lại (đối chứng)",
        phai_r > phai_l, f"Δ trái {phai_l:+.2f} · Δ phải {phai_r:+.2f} (/255)")
    ket("hai hướng cho hai ảnh KHÁC nhau rõ rệt",
        abs((trai_l - trai_r) - (phai_l - phai_r)) > 1.0,
        f"chênh lệch bất đối xứng {abs((trai_l - trai_r) - (phai_l - phai_r)):.2f}/255")

    # ── BÀI 3: pixel cháy MỚI ───────────────────────────────────────────────────────────
    # Ngưỡng theo DIỆN TÍCH KHUNG, không theo tỉ lệ so với số cháy sẵn có: một ảnh vốn chỉ có
    # 48 pixel cháy thì «tăng 40%» là 19 pixel, con số không ai nhìn thấy — còn một ảnh nền
    # trắng có sẵn 30 000 thì cùng tỉ lệ ấy là 12 000 pixel, tức một mảng cháy thật.
    g1 = _xam(_u8(ra_trai))
    chay0 = int((g0 >= 254).sum())
    chay1 = int((g1 >= 254).sum())
    tran = 0.001 * g0.size
    ket("không có mảng cháy MỚI",
        (chay1 - chay0) <= tran,
        f"{chay0} → {chay1} pixel ≥254 (thêm {chay1 - chay0}, trần {tran:.0f})")

    # ── BÀI 4: sắc độ ────────────────────────────────────────────────────────────────────
    # Nhân MỘT hệ số cho cả ba kênh ⇒ tỉ lệ R:G:B bất biến ⇒ hue bất biến. Đo trên chính pixel
    # ĐÃ ĐỔI (bỏ qua chỗ không đụng tới, vì ở đó hue giữ nguyên là chuyện hiển nhiên).
    hsv0 = cv2.cvtColor(u8, cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv1 = cv2.cvtColor(_u8(ra_trai), cv2.COLOR_BGR2HSV).astype(np.float32)
    # CHỈ pixel CÓ MÀU: hue của một pixel gần xám không có nghĩa (S nhỏ ⇒ H nhảy lung tung
    # chỉ vì một bậc làm tròn uint8), và đo trên đó là đo cái sai số lượng tử hoá.
    doi = ((g1 - g0) > 2.0) & (hsv0[:, :, 1] >= 40.0)
    if doi.sum() > 1000:
        # Hue OpenCV chạy 0..179 và VÒNG — chênh 179 với 0 là chênh 1 độ, không phải 179.
        dh = np.abs(hsv1[:, :, 0] - hsv0[:, :, 0])
        dh = np.minimum(dh, 180.0 - dh)[doi]
        ket("sắc độ giữ nguyên ở vùng đã sáng lên",
            float(np.percentile(dh, 99)) <= 2.0,
            f"lệch hue phân vị 99 = {float(np.percentile(dh, 99)):.2f}° (thang 180)")
    else:
        ket("sắc độ giữ nguyên ở vùng đã sáng lên", False, "đèn không đổi được pixel nào")


def bai_khu_bong() -> None:
    """
    Bài 5. Khử bóng làm GIẢM độ lệch sáng giữa hai bên MẶT, trên ảnh có bóng đổ THẬT.

    Trục chia hai bên là HOÀNH ĐỘ TRỌNG TÂM CỦA VÙNG DA, không phải giữa khung: mặt hiếm khi
    nằm chính giữa ảnh, và chia theo khung là đo xem khuôn mặt lệch sang bên nào.
    """
    print("\n[5] Khử bóng đổ — lệch sáng hai bên mặt phải giảm")
    if not ANH_BONG.is_file():
        print(f"  BỎ QUA: không có {ANH_BONG}")
        return
    u8 = _doc(ANH_BONG)
    src = _f32(u8)
    da = _mat_na_da(u8)
    if da is None:
        ket("dò được vùng da", False, "faceparse trả None")
        return
    sa = _mat_na_chu_the(u8)

    ra = relight.khu_bong_do(src, suc=1.0, skin_alpha=da, sub_alpha=sa)
    g0, g1 = _xam(u8), _xam(_u8(ra))

    ys, xs = np.nonzero(da > 0.5)
    cx = float(xs.mean())
    X = np.arange(u8.shape[1], dtype=np.float32)[None, :]
    wl, wr = (X < cx) * da, (X >= cx) * da

    def lech(g: np.ndarray) -> float:
        return abs(float((g * wl).sum() / wl.sum()) - float((g * wr).sum() / wr.sum()))

    l0, l1 = lech(g0), lech(g1)
    ket("lệch sáng hai bên mặt GIẢM",
        l1 < l0, f"{l0:.1f} → {l1:.1f} /255 (giảm {100 * (l0 - l1) / max(l0, 1e-6):.1f}%)")
    ket("mức giảm đủ để nhìn ra (≥ 3/255)", (l0 - l1) >= 3.0, f"giảm {l0 - l1:.1f}/255")

    # Nâng chỉ được đi LÊN. Một pixel tối đi là bằng chứng phép «nâng» đang trừ ở đâu đó.
    ket("không pixel nào bị làm TỐI đi",
        float((g1 - g0).min()) >= -1.0, f"nhỏ nhất Δ = {float((g1 - g0).min()):+.2f}/255")

    chay0, chay1 = int((g0 >= 254).sum()), int((g1 >= 254).sum())
    ket("không có mảng cháy MỚI", (chay1 - chay0) <= 0.001 * g0.size,
        f"{chay0} → {chay1} pixel ≥254")

    # Vùng NGOÀI da không được đụng tới — mặt nạ là da, và `registry` khai đúng câu ấy.
    # Đo ở XA biên chứ không sát biên: trường hệ số được dựng ở lưới 518 rồi phóng lên, nên
    # một vành vài pixel quanh mép mặt nạ tất yếu nhoè sang — đó là phép nội suy, không phải
    # phép nâng đi lạc. Nới ra 1,5% cạnh dài rồi mới đo là đo đúng thứ đang hỏi.
    r = max(3, int(0.015 * max(u8.shape[:2])))
    no = cv2.dilate((da > 0.02).astype(np.uint8), np.ones((r, r), np.uint8))
    ngoai = no == 0
    ket("ngoài vùng da (cách biên 1,5% cạnh): không đổi",
        float(np.abs(g1 - g0)[ngoai].max()) <= 1.0,
        f"lệch lớn nhất {float(np.abs(g1 - g0)[ngoai].max()):.2f}/255")


def bai_pipeline() -> None:
    """
    Cổng THOÁT SỚM của `pipeline._anh_sang_3d`: preset mặc định phải đi qua nó mà TRÙNG BIT.

    Đây là bài canh cái giá của tính năng này với 100% số lô KHÔNG dùng nó — nếu nhánh tắt lỡ
    chạm vào ảnh (hoặc chạm vào model), mọi lượt xuất từ nay đắt thêm 250 ms mà không ai đòi.
    """
    print("\n[+] Pipeline — preset không bật ánh sáng thì trùng bit")
    from retouch import pipeline
    from retouch.params import RetouchParams

    src = np.full((64, 64, 3), 0.5, np.float32)
    goi = []
    ra = pipeline._anh_sang_3d(src, RetouchParams(), subject_alpha=None, mc_day=None,
                               step=lambda ten: goi.append(ten))
    ket("preset mặc định ⇒ trả CHÍNH mảng vào", ra is src)
    ket("preset mặc định ⇒ không báo mốc «lighting»", goi == [], f"mốc đã báo: {goi}")
    ket("«lighting» có tên trong bảng mốc tiến độ", "lighting" in pipeline._BUOC_APPLY)


def bai_do_that() -> None:
    """Số đo để ghi vào báo cáo — không phải một phép xét, chỉ là con số của máy này."""
    print("\n[i] Số đo trên máy này")
    if not ANH_DEU.is_file():
        return
    import time
    u8 = _doc(ANH_DEU)
    src = _f32(u8)
    sa = _mat_na_chu_the(u8)
    t0 = time.perf_counter()
    relight.dung_lai_anh_sang(src, ngang_do=-60, cao_do=20, cuong_do=0.6, do_mem=0.15,
                              sub_alpha=sa)
    tong = (time.perf_counter() - t0) * 1000.0
    print(f"  EP {relight.ep_dang_dung()} · nạp {relight.LOAD_MS:.0f} ms · "
          f"suy diễn {relight.LAST_MS:.0f} ms · trọn một núm {tong:.0f} ms "
          f"({u8.shape[1]}×{u8.shape[0]})")


def bai_diu_den() -> None:
    """
    Bài 8 + 9 (05/09). «Làm dịu đèn có sẵn» — nửa còn lại của việc dời đèn.

      8 · Trên ảnh có đèn LỆCH THẬT (`02929`, nắng gắt một bên), san ở sức 1 phải làm GIẢM độ
          lệch sáng hai bên mặt, và «độ có hướng» đo lại bằng `uoc_luong_den` phải TỤT so với
          trước — con số ấy phân biệt «đã san hướng đèn» với «một nấc hạ phơi sáng».
      9 · DỜI ĐÈN THẬT SỰ: san hết đèn cũ rồi rọi đèn mới từ phía ĐỐI DIỆN — bên mặt từng tối
          phải sáng hơn bên từng sáng (dấu của độ lệch ĐẢO). Không có bước san, cùng ngọn đèn mới
          không đảo được dấu trên ảnh này — đó là đối chứng nói rằng bước san có việc thật.
      + · Sắc độ không đổi, ngoài chủ thể không đổi, sức 0 trả CHÍNH mảng vào (đã nằm ở bài 1).
    """
    print("\n[8-9] Làm dịu đèn có sẵn — san hướng đèn, rồi dời đèn sang phía đối diện")
    if not ANH_BONG.is_file():
        print(f"  BỎ QUA: không có {ANH_BONG}")
        return
    u8 = _doc(ANH_BONG)
    src = _f32(u8)
    da = _mat_na_da(u8)
    if da is None:
        ket("dò được vùng da", False, "faceparse trả None")
        return
    sa = _mat_na_chu_the(u8)

    ra0 = relight.lam_diu_den_co_san(src, suc=0.0, skin_alpha=da, sub_alpha=sa)
    ket("sức 0 trả CHÍNH mảng vào", ra0 is src)

    truoc = relight.uoc_luong_den(src, skin_alpha=da, sub_alpha=sa)
    ra = relight.lam_diu_den_co_san(src, suc=1.0, skin_alpha=da, sub_alpha=sa)
    sau = relight.uoc_luong_den(ra, skin_alpha=da, sub_alpha=sa)
    ket("ước lượng được đèn có sẵn", truoc is not None and sau is not None,
        "" if truoc is None else
        f"đèn cũ: ngang {truoc['ngang_do']:+.0f}° · cao {truoc['cao_do']:+.0f}° · "
        f"có hướng {truoc['co_huong']:.3f}")
    if truoc is None or sau is None:
        return
    ket("«độ có hướng» tụt sau khi san (≥ 30 %)",
        sau["co_huong"] <= 0.7 * truoc["co_huong"],
        f"{truoc['co_huong']:.3f} → {sau['co_huong']:.3f}")

    g0, g1 = _xam(u8), _xam(_u8(ra))
    ys, xs = np.nonzero(da > 0.5)
    cx = float(xs.mean())
    X = np.arange(u8.shape[1], dtype=np.float32)[None, :]
    wl, wr = (X < cx) * da, (X >= cx) * da

    def lech(g: np.ndarray) -> float:
        return float((g * wl).sum() / wl.sum()) - float((g * wr).sum() / wr.sum())

    l0, l1 = lech(g0), lech(g1)
    ket("lệch sáng hai bên mặt GIẢM", abs(l1) < abs(l0),
        f"{abs(l0):.1f} → {abs(l1):.1f} /255 (giảm {100 * (abs(l0) - abs(l1)) / max(abs(l0), 1e-6):.1f}%)")

    # Sắc độ: cùng phép đo với bài 4, trên pixel có màu VÀ đã đổi (cả hai chiều).
    hsv0 = cv2.cvtColor(u8, cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv1 = cv2.cvtColor(_u8(ra), cv2.COLOR_BGR2HSV).astype(np.float32)
    doi = (np.abs(g1 - g0) > 2.0) & (hsv0[:, :, 1] >= 40.0)
    if doi.sum() > 1000:
        dh = np.abs(hsv1[:, :, 0] - hsv0[:, :, 0])
        dh = np.minimum(dh, 180.0 - dh)[doi]
        ket("sắc độ giữ nguyên ở vùng đã san",
            float(np.percentile(dh, 99)) <= 2.0,
            f"lệch hue phân vị 99 = {float(np.percentile(dh, 99)):.2f}° (thang 180)")
    else:
        ket("sắc độ giữ nguyên ở vùng đã san", False, "phép san không đổi được pixel nào")

    # Ngoài CHỦ THỂ không đổi — hệ số áp trên mặt nạ chủ thể, nới 1,5% cạnh cùng lý do bài 5.
    if sa is not None:
        r = max(3, int(0.015 * max(u8.shape[:2])))
        no = cv2.dilate((np.asarray(sa) > 0.02).astype(np.uint8), np.ones((r, r), np.uint8))
        ngoai = no == 0
        if ngoai.any():
            ket("ngoài chủ thể (cách biên 1,5% cạnh): không đổi",
                float(np.abs(g1 - g0)[ngoai].max()) <= 1.0,
                f"lệch lớn nhất {float(np.abs(g1 - g0)[ngoai].max()):.2f}/255")

    # ── BÀI 9: dời đèn — san hết rồi rọi từ phía ĐỐI DIỆN ──────────────────────────────
    # Đèn cũ ở bên nào thì rọi đèn mới sang bên kia. `ngang_do` âm = đèn bên trái khung.
    phia_moi = 60.0 if truoc["ngang_do"] < 0 else -60.0
    doi_den = relight.dung_lai_anh_sang(ra, ngang_do=phia_moi, cao_do=15.0, cuong_do=0.9,
                                        do_mem=0.2, sub_alpha=sa)
    khong_san = relight.dung_lai_anh_sang(src, ngang_do=phia_moi, cao_do=15.0, cuong_do=0.9,
                                          do_mem=0.2, sub_alpha=sa)
    l_doi = lech(_xam(_u8(doi_den)))
    l_khong = lech(_xam(_u8(khong_san)))
    ket("san + đèn đối diện ⇒ dấu lệch sáng ĐẢO (đèn đã dời)",
        np.sign(l_doi) == -np.sign(l0) and abs(l_doi) > 1.0,
        f"lệch (trái − phải): gốc {l0:+.1f} → dời {l_doi:+.1f} /255")
    ket("đối chứng: cùng đèn mới mà KHÔNG san thì dời được ít hơn",
        abs(l_doi - l0) > abs(l_khong - l0),
        f"dịch có san {abs(l_doi - l0):.1f} · không san {abs(l_khong - l0):.1f} /255")


def bai_nut_tuning() -> None:
    """
    Bài 10 (05/09). Bốn núm `light_*` của Trung tâm cấu hình có THẬT sự vào tới `relight` không.

    Mặc định của núm trùng hằng ⇒ truyền `t` mặc định phải ra ảnh TRÙNG BIT với không truyền
    (bất biến «lên núm không đổi kết quả»); đổi một núm ⇒ ảnh phải KHÁC. Không cần model: chỉ
    canh đường đọc núm (`tran_cuong`) — phần có model đã đi qua bài 2–9 với `t=None`.
    """
    print("\n[10] Núm Trung tâm cấu hình `light_*` nối tới relight")
    from retouch.tuning import EngineTuning
    t = EngineTuning()
    ket("bốn núm có mặt trong EngineTuning",
        all(hasattr(t, k) for k in ("light_noi_khoi", "light_mem_toi_da",
                                    "light_cuong_toi_da", "light_nang_toi_da",
                                    "light_mem_truong")))
    ket("mặc định núm = hằng số của relight",
        (t.light_noi_khoi == relight.NOI_KHOI and t.light_mem_toi_da == relight.MEM_TOI_DA
         and t.light_cuong_toi_da == relight.CUONG_TOI_DA
         and t.light_nang_toi_da == relight.NANG_TOI_DA
         and t.light_mem_truong == relight.MEM_TRUONG))
    ket("`tran_cuong(t)` đọc núm", relight.tran_cuong(t) == relight.CUONG_TOI_DA
        and relight.tran_cuong(EngineTuning.from_dict({"light_cuong_toi_da": 2.0})) == 2.0)
    ket("nhóm «Ánh sáng 3D» có trong GROUP_META",
        "Ánh sáng 3D" in __import__("retouch.tuning", fromlist=["GROUP_META"]).GROUP_META)


def main() -> int:
    print(f"kho model: {relight.kho()}")

    bai_khong_lam_gi()
    bai_pipeline()
    bai_thieu_model()
    bai_tran_ram()
    bai_nut_tuning()

    if not relight.co_model():
        print(f"\nBỎ QUA phần cần model — chưa tải Depth Anything V2 Small "
              f"(chờ ở {relight.kho()}). Các bài không cần model ở trên vẫn đã chạy.")
    else:
        bai_huong_den()
        bai_khu_bong()
        bai_diu_den()
        bai_do_that()

    print(f"\n{OK} ✓ · {HONG} ✗ — {OK + HONG} phép")
    return 1 if HONG else 0


if __name__ == "__main__":
    sys.exit(main())
