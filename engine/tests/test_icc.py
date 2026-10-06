#!/usr/bin/env python3
"""
Bộ kiểm QUẢN LÝ MÀU ICC — cửa chuyển về sRGB trong `core.imread`.

=================================================================================================
THỨ ĐANG ĐƯỢC CANH GIỮ: ẢNH ADOBE RGB / DISPLAY-P3 KHÔNG CÒN XUẤT SAI MÀU
=================================================================================================
Trước bản vá, `cv2.imdecode` vứt hồ sơ ICC: ảnh Adobe RGB xuất ra nhạt màu bão hoà (đo trên bộ
`bench/icc/`: kênh R lệch tới 144/255, ΔE76 trung bình ~10 — ΔE 2 là mắt thường đã thấy). Bản
vá chuẩn hoá về sRGB ngay tại `core.imread` — MỘT cửa cho preview, export, /thumb, /analyze,
ảnh nền thay phông và lớp design.

Hai lời hứa, kéo về hai phía, phải giữ CÙNG LÚC:

    ĐÚNG MÀU      ảnh cùng nội dung, khác hồ sơ, nạp vào phải gần trùng nhau (chỉ còn
                  làm tròn 8-bit);
    TRÙNG BIT     ảnh KHÔNG có ICC hoặc ICC chính là sRGB phải đi qua NGUYÊN VẸN — không
                  một pixel nào được đổi so với đường decode cũ.

Kèm phép thử trùng-bit cho chỗ dùng `pmap` mới (`core._ap_icc_rgb`) — lệ của repo: mỗi chỗ
chia dải phải tự chứng minh nó không đổi một bit nào so với bản một luồng.

Chạy:  engine/.venv/bin/python tests/test_icc.py
"""
from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from retouch import core  # noqa: E402

ICC_DIR = ROOT / "bench" / "icc"
BO_ANH = ("goc_khong_icc.png", "goc_srgb.png", "goc_adobergb.png", "goc_p3.png")

KQ: list[tuple[str, bool, str]] = []


def case(ten: str, ok: bool, chi_tiet: str = "") -> None:
    KQ.append((ten, ok, chi_tiet))
    print(f"  [{'ĐẠT ' if ok else 'HỎNG'}] {ten:58s} {chi_tiet}")


def _bao_dam_bo_anh() -> bool:
    """Bộ ảnh thử sinh bằng `bench/icc/tao_bo_anh.py`; thiếu thì sinh lại tại chỗ."""
    if all((ICC_DIR / n).is_file() for n in BO_ANH):
        return True
    r = subprocess.run([sys.executable, str(ICC_DIR / "tao_bo_anh.py")],
                       capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stdout + r.stderr)
    return all((ICC_DIR / n).is_file() for n in BO_ANH)


def _decode_tho(p: Path, flags: int = cv2.IMREAD_COLOR) -> np.ndarray:
    """Đường decode CŨ, trước khi có cửa ICC — mốc cho phép thử trùng bit."""
    return cv2.imdecode(np.fromfile(str(p), dtype=np.uint8), flags)


def kiem_trung_bit() -> None:
    """Ảnh không ICC / ICC sRGB: cửa mới không được đụng một pixel nào."""
    for ten in ("goc_khong_icc.png", "goc_srgb.png"):
        p = ICC_DIR / ten
        giong = np.array_equal(core.imread(p), _decode_tho(p))
        case(f"trùng bit đường cũ: {ten}", giong,
             "" if giong else "cửa ICC đã đổi pixel của ảnh sRGB/không-ICC")
    # Ảnh xám: hồ sơ màu không áp lên ảnh một kênh — phải đi qua nguyên vẹn, không ném lỗi.
    p = ICC_DIR / "goc_adobergb.png"
    giong = np.array_equal(core.imread(p, cv2.IMREAD_GRAYSCALE),
                           _decode_tho(p, cv2.IMREAD_GRAYSCALE))
    case("ảnh xám đi qua nguyên vẹn (kể cả file có ICC)", giong)


def kiem_dung_mau() -> None:
    """Cùng nội dung, khác hồ sơ → nạp vào phải gần trùng (chỉ còn làm tròn 8-bit)."""
    chuan = core.imread(ICC_DIR / "goc_srgb.png").astype(np.int16)
    for ten in ("goc_adobergb.png", "goc_p3.png"):
        d = np.abs(core.imread(ICC_DIR / ten).astype(np.int16) - chuan)
        ok = d.max() <= 4 and d.mean() <= 0.5
        case(f"nạp {ten} ≈ nạp goc_srgb.png", ok,
             f"max|Δ|={d.max()} mean={d.mean():.3f} (ngưỡng: max ≤ 4, mean ≤ 0.5)")


def kiem_thumb() -> None:
    """Đường /thumb decode ở 1/8 (IMREAD_REDUCED_COLOR_8) cũng phải qua cùng cửa màu."""
    chuan = core.imread(ICC_DIR / "goc_srgb.png", cv2.IMREAD_REDUCED_COLOR_8).astype(np.int16)
    d = np.abs(core.imread(ICC_DIR / "goc_adobergb.png",
                           cv2.IMREAD_REDUCED_COLOR_8).astype(np.int16) - chuan)
    # Ngưỡng lỏng hơn bản khổ đầy: decode 1/8 của libjpeg/libpng lấy mẫu trước khi chuyển màu,
    # viền giữa các ô màu bị trộn khác nhau đôi chút giữa hai file.
    ok = d.mean() <= 1.0
    case("ảnh thumbnail Adobe RGB không còn nhạt màu (/thumb)", ok,
         f"mean|Δ|={d.mean():.3f} (ngưỡng ≤ 1.0)")


def kiem_rgba() -> None:
    """PNG RGBA có ICC: ba kênh màu được chuyển, kênh alpha giữ NGUYÊN TỪNG BIT."""
    from PIL import Image

    adobe = Path("/System/Library/ColorSync/Profiles/AdobeRGB1998.icc")
    if not adobe.is_file():
        case("PNG RGBA: alpha nguyên vẹn, màu được chuyển", True,
             "BỎ QUA — máy không có hồ sơ AdobeRGB1998.icc")
        return
    rng = np.random.default_rng(11)
    rgba = rng.integers(0, 255, (48, 64, 4), dtype=np.uint8)
    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / "rgba_adobe.png"
        Image.fromarray(rgba).save(p, icc_profile=adobe.read_bytes())
        ra = core.imread(p, cv2.IMREAD_UNCHANGED)
        tho = _decode_tho(p, cv2.IMREAD_UNCHANGED)
    alpha_ok = np.array_equal(ra[..., 3], rgba[..., 3])
    mau_doi = not np.array_equal(ra[..., :3], tho[..., :3])
    case("PNG RGBA: alpha nguyên vẹn, màu được chuyển", alpha_ok and mau_doi,
         f"alpha nguyên vẹn={alpha_ok}, màu có chuyển={mau_doi}")


def kiem_pmap_trung_bit() -> None:
    """Lệ `pmap`: bản chia dải của `_ap_icc_rgb` phải TRÙNG BIT bản một luồng."""
    from PIL import Image, ImageCms

    icc = core._icc_bytes(ICC_DIR / "goc_adobergb.png")
    tf = core._icc_transform(icc)
    if tf is None:
        case("pmap trùng bit bản một luồng (_ap_icc_rgb)", False, "không dựng được transform")
        return
    rng = np.random.default_rng(23)
    # Cao hơn `_MIN_ROWS` nhiều lần để `pmap` chia dải THẬT chứ không rơi về nhánh một luồng.
    rgb = rng.integers(0, 255, (1600, 320, 3), dtype=np.uint8)
    mot_luong = np.asarray(ImageCms.applyTransform(Image.fromarray(rgb), tf))
    chia_dai = core._ap_icc_rgb(rgb, tf)
    giong = np.array_equal(mot_luong, chia_dai)
    case("pmap trùng bit bản một luồng (_ap_icc_rgb)", giong,
         "" if giong else f"max|Δ|={np.abs(mot_luong.astype(int) - chia_dai.astype(int)).max()}")


def kiem_xuat() -> None:
    """Đầu-cuối: file XUẤT từ bản Adobe RGB / P3 phải gần trùng file xuất từ bản sRGB."""
    if not (ROOT / "models" / "face_landmarker.task").exists():
        case("xuất render_file: Adobe RGB/P3 ≈ sRGB", True,
             "BỎ QUA — thiếu models/ (chạy engine/bootstrap.py --model-only)")
        return
    from retouch import pipeline

    with tempfile.TemporaryDirectory() as td:
        def xuat(ten: str) -> np.ndarray:
            r = pipeline.render_file({"path": str(ICC_DIR / ten), "params": {}},
                                     {"outputDir": td, "format": "png", "suffix": "_icc"})
            return cv2.imread(r["output"], cv2.IMREAD_COLOR).astype(np.int16)

        chuan = xuat("goc_srgb.png")
        for ten in ("goc_adobergb.png", "goc_p3.png"):
            d = np.abs(xuat(ten) - chuan)
            ok = d.max() <= 4 and d.mean() <= 0.5
            case(f"xuất render_file từ {ten} ≈ từ goc_srgb.png", ok,
                 f"max|Δ|={d.max()} mean={d.mean():.3f}")


def main() -> int:
    if not _bao_dam_bo_anh():
        print("HỎNG — không sinh được bộ ảnh thử bench/icc/ "
              "(cần hồ sơ ColorSync của macOS, xem bench/icc/tao_bo_anh.py)")
        return 1
    kiem_trung_bit()
    kiem_dung_mau()
    kiem_thumb()
    kiem_rgba()
    kiem_pmap_trung_bit()
    kiem_xuat()
    hong = [t for t, ok, _ in KQ if not ok]
    print("=" * 92)
    print(f"{'ĐẠT' if not hong else 'HỎNG'} — {len(KQ) - len(hong)}/{len(KQ)} mục"
          + ("" if not hong else " · đỏ: " + ", ".join(hong)))
    return 1 if hong else 0


if __name__ == "__main__":
    raise SystemExit(main())
