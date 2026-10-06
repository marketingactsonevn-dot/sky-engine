# -*- coding: utf-8 -*-
"""
GATE KHỬ BÓNG TRÊN PHÔNG (04/09) — `retouch/backdrop_shadow.py` + thanh
`background.shadow_backdrop`.

Bảy điều được canh. Mỗi điều là một LỜI HỨA cụ thể của cái núm, và một lời hứa không đo được thì
không phải lời hứa:

  1 · CƯỜNG ĐỘ 0 ⇒ ảnh ra TRÙNG BIT ảnh vào — cả cửa module lẫn đường `background.apply`. Không
      «gần bằng», không «sai số float»: hàm còn trả về CHÍNH mảng vào.
  2 · CÓ BÓNG ⇒ độ lệch sáng giữa vùng bóng và vùng phông sạch GIẢM, và sai lệch so ảnh SẠCH
      trong mặt nạ giảm ít nhất `NGUONG_GIAM`%.
  3 · NGƯỜI KHÔNG BỊ ĐỤNG: chênh lệch bên trong mặt nạ chủ thể dưới `NGUONG_NGUOI`/255 — ngưỡng
      chặt, vì cả vành cấm sinh ra để giữ đúng con số này.
  4 · ĐỐI CHỨNG ÂM · ẢNH SẠCH: phông không có bóng ⇒ TRÙNG BIT, kéo hết cỡ cũng không đụng.
  5 · ĐỐI CHỨNG ÂM · VẬT TRÊN PHÔNG: một mảng sẫm BIÊN CỨNG (trung tính) và một hoa văn CÓ MÀU,
      cả hai dính người, cả hai đều KHÔNG được xoá. Đây là bài phân biệt «bóng» với «đồ đạc».
  6 · VƯỢT TRẦN RAM ⇒ một câu tiếng người kèm ba con số, không phải traceback.
  7 · HUỶ ⇒ `Huy`, và mảng vào không bị sửa một bit nào.

=================================================================================================
VÌ SAO ẢNH THỬ LÀ ẢNH TỔNG HỢP — VÀ TỔNG HỢP TỪ ẢNH THẬT
=================================================================================================
Đã quét CẢ 51 ảnh studio thật trong `bench/corpus/images/real` (04/09) đi tìm một tấm có bóng
người hắt lên phông: tấm «tối» nhất cho phần dư p99 = 0,236 ngay sát biên chủ thể — tức là rò
mặt nạ, không phải bóng — và trên toàn vùng nền thì p99 chỉ 0,028–0,095. Bộ ảnh này là ảnh
studio đèn kép, và đèn kép thì không đổ bóng lên phông; đó chính là lý do nó được chọn làm bộ
mẫu. **Không tấm nào có bóng trên phông để mà thử.**

Nên bài 2 và bài 3 dựng bóng LÊN CHÍNH những tấm ấy: lấy mặt nạ chủ thể của ảnh, thu nhỏ, nghiêng
và dời sang phải — đúng hình chiếu mà một đèn chính cao bên trái tạo ra — làm mềm để có nửa tối,
cắt bằng mặt nạ nền, rồi NHÂN vào ảnh. Nhân chứ không trừ: đó là vật lý của bóng đổ trên mặt
khuếch tán, và cũng là mô hình mà engine đảo ngược. Ảnh SẠCH ban đầu vì thế là chân lý tuyệt đối
để đo sai lệch — thứ một tấm ảnh chụp thật không bao giờ cho được.

Không tải một ảnh mới nào. Không dùng model nào (LaMa chỉ vào cuộc ở nấc hai, và bài 2 không đủ
sâu để mở nấc ấy — có in ra để biết).

Chạy:  engine/.venv/bin/python engine/tests/test_shadow_backdrop.py     (~25 s)
"""
from __future__ import annotations

import sys
import time
import warnings
from pathlib import Path

import cv2
import numpy as np

warnings.filterwarnings("ignore", category=RuntimeWarning)

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import backdrop_shadow as bs, background, params, ramtran  # noqa: E402

CORPUS = Path(__file__).resolve().parents[1] / "bench" / "corpus" / "images" / "real"

#: Bốn ảnh studio phông trơn, mặt nạ nền 19–36% khung. Đều đã có trong repo.
ANH = ("demo_train_7.JPG", "demo_train_44.JPG", "demo_train_20.JPG", "demo_train_30.JPG")

#: Khổ làm việc của gate. Đủ lớn để mọi lưới cố định chạy đúng chế độ thật, đủ nhỏ để cả bộ
#: dưới nửa phút.
KHO = 1024

#: Bóng tổng hợp: nhân xuống còn 62% mức phông ở tâm (≈ 0,7 khẩu) — đúng hạng bóng người dưới
#: một softbox mà `NGUONG_VAO` được đặt để bắt.
SAU_BONG = 0.38

#: Ngưỡng ĐẠT của bài 2, tính bằng % sai lệch tuyệt đối trung bình so ảnh sạch, TRONG mặt nạ.
#: 50 chứ không 90: engine cố ý chỉ chữa phần dò được chắc chắn, và nửa tối rất nhạt nằm ngoài
#: `NGUONG_VAO` thì không được chạm. Đo thực tế 04/09: 61–75% trên bốn ảnh.
NGUONG_GIAM = 50.0

#: Ngưỡng ĐẠT của bài 3, thang 0..255. 0,5 = nửa bậc lượng tử 8-bit, tức KHÔNG nhìn thấy được
#: và không sống sót qua phép ghi file. Đo thực tế: 0,02–0,16.
NGUONG_NGUOI = 0.5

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


# ═════════════════════════════════════════════════════════════════════════════════════════════
# DỰNG KHUNG THỬ
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _doc(p: Path) -> np.ndarray:
    """BGR float32 0..1, cạnh dài `KHO`. `INTER_AREA` — thu bằng lấy mẫu điểm là thêm răng cưa."""
    im = cv2.imread(str(p))
    h, w = im.shape[:2]
    sc = KHO / max(h, w)
    if sc < 1.0:
        im = cv2.resize(im, (int(round(w * sc)), int(round(h * sc))),
                        interpolation=cv2.INTER_AREA)
    return im.astype(np.float32) / 255.0


def _alpha_nen(bgr: np.ndarray) -> np.ndarray | None:
    bd = background.measure(bgr)
    if bd is None:
        return None
    return np.clip(bd.alpha(bgr.shape[:2], guide=bgr), 0.0, 1.0)


def _bong_gia(bgr: np.ndarray, a: np.ndarray, *, sau: float = SAU_BONG,
              mem: float = 0.018) -> tuple[np.ndarray, np.ndarray]:
    """
    Bóng người tổng hợp. Trả `(ảnh có bóng, trường bóng 0..1)`.

    Hình chiếu của một đèn chính CAO BÊN TRÁI: bóng thu nhỏ 0,80, nghiêng 0,10, dời phải 13% và
    xuống 10%. Làm mềm HAI LẦN (trước và sau khi cắt theo mặt nạ nền) để nửa tối có thật ở cả
    biên ngoài lẫn biên giáp người — một cái bóng biên cứng là một cái bóng của đèn điểm, và
    engine cố ý từ chối nó ở cổng «biên mềm».
    """
    h, w = bgr.shape[:2]
    sub = (a < 0.5).astype(np.float32)
    M = np.float32([[0.80, 0.10, 0.13 * w], [0.0, 0.80, 0.10 * h]])
    sh = cv2.warpAffine(sub, M, (w, h), flags=cv2.INTER_LINEAR, borderValue=0.0)
    sig = mem * max(h, w)
    sh = cv2.GaussianBlur(sh, (0, 0), sig, borderType=cv2.BORDER_REPLICATE)
    sh = np.clip(sh, 0.0, 1.0) * (a > 0.9)
    sh = cv2.GaussianBlur(sh, (0, 0), sig * 0.5, borderType=cv2.BORDER_REPLICATE)
    sh = np.clip(sh, 0.0, 1.0).astype(np.float32)
    return (bgr * (1.0 - sau * sh)[..., None]).astype(np.float32), sh


def _dat_vat(bgr: np.ndarray, a: np.ndarray, sh: np.ndarray,
             mau: tuple) -> tuple[np.ndarray, np.ndarray]:
    """
    Một mảng chữ nhật BIÊN CỨNG trên phông, ĐẶT ĐÚNG CHỖ cái bóng tổng hợp vừa nằm.

    Đặt theo trọng tâm của `sh` chứ không theo toạ độ cố định, vì hai lý do đều là phép thử
    thật: chỗ ấy chắc chắn là NỀN (bóng đã bị cắt theo mặt nạ nền), và chắc chắn DÍNH NGƯỜI —
    tức vật giả này qua sẵn cổng «dính người», và bài 5 vì thế hỏi đúng câu cần hỏi: hai cổng
    còn lại (cùng sắc · biên mềm) có tự mình chặn được không.
    """
    h, w = bgr.shape[:2]
    ys, xs = np.where(sh > 0.5)
    if ys.size < 64:
        return bgr, np.zeros((h, w), np.float32)
    cy, cx = int(ys.mean()), int(xs.mean())
    ry, rx = int(0.07 * h), int(0.05 * w)
    reg = np.zeros((h, w), np.float32)
    reg[max(0, cy - ry):cy + ry, max(0, cx - rx):cx + rx] = 1.0
    reg = reg * (a > 0.9)
    out = bgr.copy()
    out[reg > 0.5] = np.array(mau, np.float32)
    return out, reg


def _khung() -> list[tuple[str, np.ndarray, np.ndarray]]:
    """`(tên, ảnh sạch, alpha nền)` cho những ảnh có thật trên đĩa."""
    ra = []
    for n in ANH:
        p = CORPUS / n
        if not p.is_file():
            continue
        sach = _doc(p)
        a = _alpha_nen(sach)
        if a is not None:
            ra.append((n, sach, a))
    return ra


def _lech_sang(img: np.ndarray, sh: np.ndarray, a: np.ndarray) -> float:
    """|độ sáng vùng phông SẠCH − độ sáng vùng BÓNG|, thang 0..255."""
    g = background._luma(img)
    bong = (sh > 0.5) & (a > 0.9)
    sach = (sh < 0.05) & (a > 0.9)
    if bong.sum() < 100 or sach.sum() < 100:
        return 0.0
    return float(abs(g[sach].mean() - g[bong].mean()) * 255.0)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BÀI 1 · CƯỜNG ĐỘ 0 ⇒ TRÙNG BIT
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_khong_lam_gi(khung) -> None:
    print("\n[1] Cường độ 0 ⇒ trùng bit")
    ten, sach, a = khung[0]
    ban, _ = _bong_gia(sach, a)

    ra = bs.khu(ban, suc=0.0, a_nen=a)
    ket("module: suc=0 trả về CHÍNH mảng vào", ra is ban, f"{ten}")

    ra = bs.khu(ban, suc=1.0, a_nen=None)
    ket("module: không có mặt nạ nền ⇒ không đụng", ra is ban,
        "đoán bừa «cả khung là nền» là nâng sáng chính khuôn mặt")

    p0 = params.BackgroundParams()
    ket("pipeline: mặc định của BackgroundParams là 0", float(p0.shadow_backdrop) == 0.0)
    ket("pipeline: touched() = False khi mọi thanh 0", background.touched(p0) is False)

    out = background.apply(ban, params.BackgroundParams(shadow_backdrop=0.0))
    ket("pipeline: thanh = 0 ⇒ background.apply trả CHÍNH mảng vào", out is ban)

    out = background.apply(ban, params.BackgroundParams(shadow_backdrop=60.0))
    ket("pipeline: thanh > 0 ⇒ có đổi ảnh (đối chứng dương)",
        out is not ban and float(np.abs(out - ban).max()) > 1e-4,
        f"max Δ {float(np.abs(out - ban).max()) * 255:.2f}/255")


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BÀI 2 · CÓ BÓNG ⇒ BÓNG NHẠT ĐI
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_khu_bong(khung) -> None:
    print(f"\n[2] Có bóng ⇒ sai lệch trong mặt nạ giảm ≥ {NGUONG_GIAM:.0f}%")
    for ten, sach, a in khung:
        ban, sh = _bong_gia(sach, a)
        do = bs.mat_na(ban, a)
        if do is None:
            ket(f"{ten}: dò ra bóng", False, "mat_na() trả None trên ảnh CÓ bóng")
            continue
        m, he_so, so = do
        mf = background._grow(m, sach.shape[:2]) > 0.5
        ra = bs.khu(ban, suc=1.0, a_nen=a)

        truoc = float(np.abs(ban - sach)[mf].mean() * 255.0)
        sau = float(np.abs(ra - sach)[mf].mean() * 255.0)
        giam = 100.0 * (truoc - sau) / max(truoc, 1e-6)
        l0, l1 = _lech_sang(ban, sh, a), _lech_sang(ra, sh, a)
        ket(f"{ten}: sai lệch so ảnh sạch", giam >= NGUONG_GIAM,
            f"{truoc:.2f} → {sau:.2f} / 255 (giảm {giam:.1f}%) · "
            f"lệch sáng bóng↔phông {l0:.1f} → {l1:.1f} · "
            f"mặt nạ phủ {so['phu'] * 100:.2f}% khung · hệ số p90 ×{so['heso_p90']:.2f}")
        ket(f"{ten}: lệch sáng bóng↔phông sạch có GIẢM", l1 < l0,
            f"{100.0 * (l0 - l1) / max(l0, 1e-6):.1f}%")


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BÀI 3 · NGƯỜI KHÔNG BỊ ĐỤNG
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_chua_nguoi(khung) -> None:
    print(f"\n[3] Người không bị đụng (< {NGUONG_NGUOI}/255 trong mặt nạ chủ thể)")
    for ten, sach, a in khung:
        ban, _ = _bong_gia(sach, a)
        ra = bs.khu(ban, suc=1.0, a_nen=a)
        nguoi = a < 0.5
        if not nguoi.any():
            continue
        mx = float(np.abs(ra - ban)[nguoi].max() * 255.0)
        ket(f"{ten}: chủ thể nguyên vẹn", mx < NGUONG_NGUOI,
            f"max Δ {mx:.3f}/255 trên {float(nguoi.mean()) * 100:.1f}% khung")


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BÀI 4 · ĐỐI CHỨNG ÂM · PHÔNG SẠCH
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_phong_sach(khung) -> None:
    print("\n[4] Đối chứng âm · phông SẠCH ⇒ trùng bit")
    for ten, sach, a in khung:
        ra = bs.khu(sach, suc=1.0, a_nen=a)
        ket(f"{ten}: không có bóng ⇒ không đụng", ra is sach,
            "dò ra 0 lõi" if ra is sach else
            f"ĐÃ SỬA max {float(np.abs(ra - sach).max() * 255):.3f}/255")


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BÀI 5 · ĐỐI CHỨNG ÂM · VẬT / HOA VĂN TRÊN PHÔNG
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_vat_tren_phong(khung) -> None:
    print("\n[5] Đối chứng âm · vật sẫm và hoa văn có màu trên phông ⇒ không bị xoá")
    for ten, sach, a in khung:
        _, sh = _bong_gia(sach, a)
        for nhan, mau in (("vật TRUNG TÍNH biên cứng", (0.28, 0.28, 0.28)),
                          ("hoa văn CÓ MÀU biên cứng", (0.55, 0.22, 0.18))):
            im, reg = _dat_vat(sach, a, sh, mau)
            if float(reg.mean()) < 0.002:
                ket(f"{ten} · {nhan}", False, "không đặt được vật thử lên nền")
                continue
            ra = bs.khu(im, suc=1.0, a_nen=a)
            mx = float(np.abs(ra - im)[reg > 0.5].max() * 255.0)
            ket(f"{ten} · {nhan}", mx < NGUONG_NGUOI,
                "không sinh lõi nào" if ra is im else f"max Δ trên vật {mx:.3f}/255")


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BÀI 6 · TRẦN RAM
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_tran_ram() -> None:
    print("\n[6] Vượt trần RAM ⇒ câu tiếng người, không traceback")
    tran = bs.tran_pixel()
    if tran <= 0:
        ket("trần RAM đọc được", False, "ramtran trả 0 — không đọc được RAM máy")
        return
    ket("trần RAM đọc được", tran > 0,
        f"{tran:,} điểm ảnh · máy {ramtran.che_do_gb(ramtran.ram_bytes_hieu_luc())} GB"
        .replace(",", " "))
    # Mảng GIẢ: chỉ `shape` được đọc trước khi ném, nên không cấp phát 100 M pixel thật.
    canh = int(np.sqrt(tran)) + 64
    gia = np.lib.stride_tricks.as_strided(np.zeros((3,), np.float32),
                                          shape=(canh, canh, 3), strides=(0, 0, 4))
    try:
        bs.khu(gia, suc=1.0, a_nen=np.ones((canh, canh), np.float32))
        ket("ném QuaTran", False, "chạy tuốt, không ném")
    except bs.QuaTran as e:
        loi = str(e)
        du = ("vượt trần" in loi and "điểm ảnh" in loi
              and "GB" in loi and "Khổ ảnh" in loi)
        ket("ném QuaTran kèm ba con số + đường ra", du, loi[:110] + "…")
    except Exception as e:  # noqa: BLE001
        ket("ném QuaTran", False, f"ném {type(e).__name__} thay vì QuaTran")


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BÀI 7 · HUỶ
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_huy(khung) -> None:
    print("\n[7] Huỷ giữa chừng")
    ten, sach, a = khung[0]
    ban, _ = _bong_gia(sach, a)
    goc = ban.copy()
    dem = {"n": 0}

    def moc(i: int, n: int) -> bool:
        dem["n"] += 1
        return dem["n"] < 2                      # cho qua mốc đầu, chặn mốc thứ hai

    try:
        bs.khu(ban, suc=1.0, a_nen=a, moc=moc)
        ket("ném Huy", False, "chạy tuốt")
    except bs.Huy:
        ket("ném Huy ở mốc thứ hai", True, f"{dem['n']} mốc đã gọi")
    ket("mảng vào không bị sửa khi huỷ", bool(np.array_equal(ban, goc)))


# ═════════════════════════════════════════════════════════════════════════════════════════════
# SỐ ĐO — không phải phép xét
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_do_that(khung) -> None:
    print("\n[i] Số đo trên máy này")
    ten, sach, a = khung[0]
    ban, _ = _bong_gia(sach, a)
    t0 = time.perf_counter()
    bs.khu(ban, suc=1.0, a_nen=a)
    ms = (time.perf_counter() - t0) * 1000.0
    print(f"  một lượt trọn vẹn {ms:.0f} ms ở {ban.shape[1]}×{ban.shape[0]} "
          f"({ban.shape[0] * ban.shape[1] / 1e6:.2f} MP) · lưới dò {bs.LUOI_BONG}")
    do = bs.mat_na(ban, a)
    if do is not None:
        m, he_so, so = do
        sau = (m > 0.5) & (he_so >= bs.SAU_DI_VA)
        print(f"  nấc LaMa: phần cần vá {float(sau.mean()) * 100:.3f}% khung "
              f"(sàn {bs.DIEN_TOI_THIEU * 100:.2f}%) ⇒ "
              f"{'MỞ' if float(sau.mean()) >= bs.DIEN_TOI_THIEU else 'không mở'}")


def main() -> int:
    khung = _khung()
    if not khung:
        print(f"BỎ QUA — không thấy ảnh mẫu nào trong {CORPUS}")
        return 0
    print(f"khung thử: {len(khung)} ảnh studio thật ở {CORPUS.name}/, "
          f"bóng tổng hợp −{SAU_BONG * 100:.0f}% (xem docstring đầu file)")

    bai_khong_lam_gi(khung)
    bai_khu_bong(khung)
    bai_chua_nguoi(khung)
    bai_phong_sach(khung)
    bai_vat_tren_phong(khung)
    bai_tran_ram()
    bai_huy(khung)
    bai_do_that(khung)

    print(f"\n{OK} ✓ · {HONG} ✗ — {OK + HONG} phép")
    print("ĐẠT" if HONG == 0 else "HỎNG")
    return 1 if HONG else 0


if __name__ == "__main__":
    sys.exit(main())
