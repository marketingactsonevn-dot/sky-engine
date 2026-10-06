#!/usr/bin/env python3
"""
Bộ kiểm KHỚP HẠT VÙNG VÁ — `core.add_grain(khop_hat=True)` (ĐỢT 6 · V3, Đại ca duyệt 24/08/2026).

=================================================================================================
BỆNH VÀ THUỐC — vì sao bộ kiểm này tồn tại
=================================================================================================
Vùng vừa vá (LaMa · blemish · wrinkle · healing) ra TRƠN hơn da xung quanh vì phép vá làm mất
hạt phim — đo thật trên demo: hạt tần cao trong chỗ vá chỉ còn **0,03–0,06 lần vành da**. Vùng
mịn tuyệt đối nằm cạnh vùng có hạt là dấu hiệu lộ liễu nhất của ảnh đã qua xử lý. Nhánh
`khop_hat=True` của `core.add_grain` tự đo phần hạt CÒN THIẾU của vùng vá so với vành lân cận
(`core._hat_thieu_vung_va` — hiệu theo căn bậc hai, không rắc chồng) rồi rắc đúng phần đó.

BA CÂU HỎI, theo lối `test_liquify_healing`:
1 · TẮT thì KHÔNG ĐỔI MỘT BIT (bất biến A1) — so với công thức `Generator.normal` nguyên bản,
    đủ tổ hợp memo bật/tắt. Cờ mặc định TẮT nên mọi call-site hôm nay đi nguyên đường cũ;
    phép sha256 8/8 ảnh demo render @1600 đã chạy ngoài bộ này.
2 · BẬT thì vùng vá HẾT TRƠ — hạt trong chỗ vá về ≥ 0,75 lần vành (cùng ngưỡng
    `test_healing_grain`) và không vượt 1,35 lần (rắc CHỒNG là đổi khuyết điểm này lấy
    khuyết điểm khác); ngoài mask không lệch một bit.
3 · PHÉP ĐO PHẢI BIẾT ĐỎ — đối chứng âm: ảnh CHƯA chữa phải trượt điều kiện nghiệm thu; vùng
    đã đủ/thừa hạt phải nhận đúng 0 (không rắc chồng); mask rỗng/None trả nguyên ảnh.

CHẠY:  engine/.venv/bin/python tests/test_grain_match.py
Không phụ thuộc pytest — venv của engine không cài (lệ nhà, xem `test_liquify_healing`).
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from retouch import core  # noqa: E402

#: SỬA ĐƯỜNG DẪN 18/09/2026 (QA-01). Bản cũ trỏ `parents[2]/"Ảnh Raw demo"` — vị trí ảnh demo
#: ở đời repo TRƯỚC khi chúng dời vào `Demo/`. Từ lần dời đó `p.exists()` luôn FALSE, nên
#: `anh_demo()` lặng lẽ rơi xuống nhánh nhiễu tổng hợp và phép kiểm khớp hạt CHƯA MỘT LẦN chạy
#: trên hạt phim thật — vẫn xanh, vì nhánh dự phòng cũng thoả mọi ngưỡng. Đúng kiểu «xanh mà
#: không đo gì» mà đợt này sinh ra để chặn; mục đối chứng ngay dưới `anh_demo()` nói rõ ảnh nào
#: đã thật sự được dùng.
DEMO = Path(__file__).resolve().parent.parent.parent / "Demo" / "Ảnh Raw demo"

# ── Ngưỡng CÓ TÊN — số đo gốc 25/08/2026 trên demo_train_36/19/1 @1600, 7 mảnh cắt ──────────
#: Tiền đề «vùng vá trơ»: hạt trong chỗ vá giả lập phải dưới 0,5 lần vành (đo thật 0,03–0,06).
#: Đây đồng thời là ĐỐI CHỨNG ÂM: ảnh chưa chữa phải TRƯỢT ngưỡng khớp bên dưới.
NGUONG_TRO = 0.5
#: Sau khớp hạt phải đạt ≥ 0,75 lần vành — cùng con số `test_healing_grain` đã dùng cho Telea.
NGUONG_KHOP_DUOI = 0.75
#: ... và ≤ 1,35 lần vành — rắc CHỒNG (vá thành sạn hơn da quanh) cũng là hỏng. Đo thật ra
#: 0,79–1,05; lề tới 1,35 là chỗ cho ảnh khác nhau, không phải chỗ cho bug chui.
NGUONG_KHOP_TREN = 1.35

FAILED: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  [{'xanh' if ok else 'ĐỎ '}] {name}{('  — ' + detail) if detail else ''}")
    if not ok:
        FAILED.append(name)


#: Ảnh THẬT hay nhiễu tổng hợp — người đọc báo cáo phải biết, không phải đoán.
NGUON_ANH = "chưa nạp"


def anh_demo() -> np.ndarray:
    """Ảnh demo thật @1600 (hạt phim thật); máy lạ không có ảnh thì tự dựng nền + nhiễu 0,012
    — cùng cơ chế đo, ngưỡng giữ nguyên."""
    global NGUON_ANH
    p = DEMO / "demo_train_36.JPG"
    NGUON_ANH = f"ẢNH THẬT {p.name}" if p.exists() else f"NHIỄU TỔNG HỢP (không thấy {p})"
    if p.exists():
        img = core.imread(p)
        h, w = img.shape[:2]
        s = 1600 / max(h, w)
        return core.to_float(cv2.resize(img, (round(w * s), round(h * s)),
                                        interpolation=cv2.INTER_AREA))
    rng = np.random.default_rng(7)
    yy, xx = np.mgrid[0:1600, 0:1066].astype(np.float32)
    nen = 0.35 + 0.25 * (xx / 1066) + 0.1 * (yy / 1600)
    return np.clip(nen[..., None] + rng.normal(0, 0.012, (1600, 1066, 3)), 0, 1).astype(np.float32)


def mask_tron(h: int, w: int, cy: float, cx: float, r: float) -> np.ndarray:
    """Mask tròn mềm mép — cùng dạng mask `blend` mà healing phát cho `add_grain`."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    return np.clip((r - np.hypot(yy - cy, xx - cx)) / (0.15 * r), 0.0, 1.0).astype(np.float32)


def gia_lap_va(sub: np.ndarray, soft: np.ndarray) -> np.ndarray:
    """Giả lập chỗ vá kiểu LaMa/Telea: nội dung trong mask thay bằng bản mờ mạnh (sigma 4 px
    giết sạch tần cao — đúng triệu chứng «trơn lì» của inpaint khuếch tán)."""
    blur = cv2.GaussianBlur(sub, (0, 0), 4.0)
    return sub * (1 - soft[..., None]) + blur * soft[..., None]


def cong_thuc_goc(img, sigma, mask, seed):
    """Công thức NGUYÊN BẢN trước đợt 19 (`Generator.normal(0, sigma)`) — đối chứng trùng bit,
    sinh tươi không memo. Tương đương từng bit đã chứng minh ở docstring `_truong_gauss`."""
    z = np.random.default_rng(seed).standard_normal(img.shape[:2])
    n = (z * float(sigma)).astype(np.float32)[..., None]
    if mask is not None:
        n = n * mask[..., None]
    return np.clip(img + n, 0, 1)


def test_tat_trung_bit() -> None:
    print("\nTẮT (mặc định) · trùng bit tuyệt đối với đường cũ — bất biến A1")
    rng = np.random.default_rng(42)
    dat = tong = 0
    for h, w in ((240, 320), (600, 900)):
        img = rng.random((h, w, 3), dtype=np.float32)
        m = mask_tron(h, w, h / 2, w / 2, 0.3 * min(h, w))
        for memo_off in (False, True):
            cu = core._GRAIN_MEMO_OFF
            core._GRAIN_MEMO_OFF = memo_off
            core._HAT_GAUSS_MEMO.clear()
            try:
                for sigma in (0.004, 0.02):
                    for mask in (None, m):
                        tong += 1
                        # gọi THEO VỊ TRÍ như healing._quick_patch đang gọi — chữ ký cũ phải sống
                        dat += np.array_equal(core.add_grain(img, sigma, mask),
                                              cong_thuc_goc(img, sigma, mask, 12345))
            finally:
                core._GRAIN_MEMO_OFF = cu
                core._HAT_GAUSS_MEMO.clear()
    check(f"trùng bit {dat}/{tong} ca (2 khổ × memo bật/tắt × 2 sigma × mask/không)",
          dat == tong)
    img = rng.random((240, 320, 3), dtype=np.float32)
    check("seed truyền tay vẫn trùng bit (đường LaMa tương lai có thể đổi seed)",
          np.array_equal(core.add_grain(img, 0.01, None, seed=777),
                         cong_thuc_goc(img, 0.01, None, 777)))


def _mot_ca_khop(img, y, x, cs=320, r=70.0):
    """Cắt mảnh, vá giả lập, khớp hạt. Trả (vành, trước, sau, lệch-ngoài-mask, ảnh vá, ảnh ra)."""
    sub = np.ascontiguousarray(img[y:y + cs, x:x + cs])
    soft = mask_tron(cs, cs, cs / 2, cs / 2, r)
    cung = soft > 0.5
    va = gia_lap_va(sub, soft)
    out = core.add_grain(va, 0.0, soft, khop_hat=True)
    n_vanh = core.measure_noise(va, ~cung)
    n_truoc = core.measure_noise(va, cung)
    n_sau = core.measure_noise(out, cung)
    d_ngoai = float(np.abs(out - va)[soft == 0].max()) * 255
    return n_vanh, n_truoc, n_sau, d_ngoai, va, out


def test_bat_khop_vung_va() -> None:
    print("\nBẬT · vùng vá hết trơ — phổ hạt trong chỗ vá về gần vành lân cận")
    img = anh_demo()
    # Hai mảnh đã soát tay 25/08 (da má + vai áo demo_train_36): trước 0,03×/0,06× vành,
    # sau 1,05×/1,03× — số in ra để so lại.
    for (y, x) in ((300, 500), (700, 400)):
        n_vanh, n_truoc, n_sau, d_ngoai, _, _ = _mot_ca_khop(img, y, x)
        chi_tiet = (f"vành {n_vanh:.5f} · trước {n_truoc / n_vanh:.2f}×vành · "
                    f"sau {n_sau / n_vanh:.2f}×vành")
        check(f"({y},{x}) tiền đề: chỗ vá giả lập TRƠ (<{NGUONG_TRO}×vành)",
              n_truoc < NGUONG_TRO * n_vanh, chi_tiet)
        check(f"({y},{x}) sau khớp đạt [{NGUONG_KHOP_DUOI}, {NGUONG_KHOP_TREN}]×vành",
              NGUONG_KHOP_DUOI * n_vanh <= n_sau <= NGUONG_KHOP_TREN * n_vanh, chi_tiet)
        check(f"({y},{x}) ngoài mask không lệch một bit", d_ngoai == 0.0,
              f"max|Δ| ngoài mask = {d_ngoai:.4f}/255")


def test_doi_chung_am() -> None:
    print("\nĐỐI CHỨNG ÂM · phép đo phải biết đỏ, và không được rắc chồng")
    img = anh_demo()
    n_vanh, n_truoc, _, _, va, _ = _mot_ca_khop(img, 300, 500)
    # 1 · Ảnh CHƯA chữa phải TRƯỢT điều kiện nghiệm thu — phép thử không thể trượt thì tệ hơn
    #     không có phép thử (lệ nhà, xem test_tuning_snapshot).
    check("ảnh chưa khớp hạt TRƯỢT ngưỡng đạt (phép so không mù)",
          n_truoc < NGUONG_KHOP_DUOI * n_vanh,
          f"trước = {n_truoc / n_vanh:.2f}×vành < {NGUONG_KHOP_DUOI}")
    # 2 · Vùng ĐÃ THỪA hạt: rắc trước 0,02 (> vành thật ~0,01) rồi xin khớp — phần thiếu phải
    #     là 0,0 và ảnh trả về NGUYÊN VẸN từng bit. Đây là chốt «không rắc chồng».
    soft = mask_tron(320, 320, 160, 160, 70.0)
    va_thua = core.add_grain(va, 0.02, soft)
    thieu = core._hat_thieu_vung_va(va_thua, soft)
    out = core.add_grain(va_thua, 0.0, soft, khop_hat=True)
    check("vùng thừa hạt: phần thiếu đo ra đúng 0.0", thieu == 0.0, f"thiếu = {thieu:.6f}")
    check("vùng thừa hạt: ảnh không đổi một bit", np.array_equal(out, va_thua))
    # 3 · Mask rỗng và mask=None: không có vùng vá thì không có gì để khớp.
    rong = np.zeros((320, 320), np.float32)
    check("mask toàn 0 trả nguyên ảnh", np.array_equal(
        core.add_grain(va, 0.0, rong, khop_hat=True), va))
    check("mask=None trả nguyên ảnh", np.array_equal(
        core.add_grain(va, 0.0, None, khop_hat=True), va))


def test_mask_cham_mep() -> None:
    print("\nMÉP KHUNG · vết vá sát góc — hộp vành bị kẹp vào trong khung, không ném, không tràn")
    img = anh_demo()
    sub = np.ascontiguousarray(img[300:620, 500:820])
    soft = mask_tron(320, 320, 12.0, 12.0, 60.0)     # tâm sát góc trên-trái, mask bị cắt cụt
    va = gia_lap_va(sub, soft)
    out = core.add_grain(va, 0.0, soft, khop_hat=True)
    cung = soft > 0.5
    n_truoc = core.measure_noise(va, cung)
    n_sau = core.measure_noise(out, cung)
    check("vết sát góc vẫn được rắc hạt", n_sau > n_truoc * 2,
          f"trước {n_truoc:.5f} → sau {n_sau:.5f}")
    check("ngoài mask sát góc không lệch một bit",
          float(np.abs(out - va)[soft == 0].max()) == 0.0)


def main() -> int:
    print("=" * 95)
    print("BỘ KIỂM KHỚP HẠT VÙNG VÁ — core.add_grain(khop_hat=True)")
    print("=" * 95)
    for fn in (test_tat_trung_bit, test_bat_khop_vung_va, test_doi_chung_am,
               test_mask_cham_mep):
        fn()
    print("\n" + "=" * 95)
    # NÓI RA nguồn ảnh: một lượt XANH trên nhiễu tổng hợp và một lượt XANH trên hạt phim thật
    # là hai kết luận rất khác nhau, và trước 18/09 báo cáo không phân biệt được.
    print(f"nguồn ảnh: {NGUON_ANH}")
    if FAILED:
        print(f"ĐỎ {len(FAILED)} mục: " + " · ".join(FAILED))
        return 1
    print("XANH toàn bộ")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
