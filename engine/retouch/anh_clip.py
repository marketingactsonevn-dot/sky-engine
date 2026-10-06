"""
CHUẨN HOÁ ẢNH CHO «CLIP ẢNH» CỦA FAST CUT (HM-AI-05).

Fast Cut biến một ảnh thành một MP4 ngắn đúng khung dự án (nền mờ hoặc viền đen) rồi nạp nó làm
nguồn như mọi video. ffmpeg dựng MP4 ấy; module này lo bước TRƯỚC ffmpeg — thứ ffmpeg làm sai:

  · HỒ SƠ MÀU. ffmpeg bỏ qua ICC: ảnh Display-P3 (iPhone) hay Adobe RGB vào thẳng ffmpeg là ra màu
    sai — đo 24/09 trên bộ `bench/icc/`: cùng nội dung, `goc_p3.png` và `goc_srgb.png` giải mã bằng
    ffmpeg lệch nhau rõ, qua `core.imread` thì gần trùng (gate `check:cut:anhclip` giữ số đo ấy).
  · HEIC/HEIF và RAW (`.cr2 .cr3 .nef .arw`): sidecar ffmpeg không đọc được.
  · KHỔ. Ảnh 45 MP vào ffmpeg là giải mã 45 MP cho MỖI lần dựng; hạ về cạnh dài của khung một lần
    ở đây, lưu lại, lần dựng sau (đổi khung, đổi giây) đọc bản nhỏ.

Xoay EXIF thì cả hai bên cùng làm (đo 24/09: sidecar ffmpeg 8.1.2 tự xoay `Test Image00008.jpg`
orientation 8 thành khung dọc; `cv2.imdecode` cũng vậy) — nêu ra để người sau khỏi tưởng đây là lý
do. Mọi thứ đọc ảnh đi qua MỘT cửa `core.imread` như cả engine.

KHOÁ NỘI DUNG: sha1(đường tuyệt đối + mtime_ns + cỡ byte + cạnh + phiên bản) — cùng ảnh, cùng cạnh
thì dùng lại file cũ (`reused`). Ảnh bị sửa (mtime đổi) ⇒ khoá mới, không bao giờ đọc nhầm bản cũ.
File ra PNG nén mức 1: ghi nhanh (≈ 0,15 s cho 1920 px) và không mất gì trước lượt nén H.264.
"""
from __future__ import annotations

import hashlib
import time
from pathlib import Path

import cv2

from . import core, exif

#: Đổi khi đổi CÁCH chuẩn hoá (thuật toán hạ khổ, định dạng ra) — mọi khoá cũ tự hết hiệu lực.
PHIEN_BAN = 1

#: Cạnh dài chấp nhận được. Dưới 256 là khung vô nghĩa; trên 4096 là đòi 8K từ một clip ảnh.
CANH_MIN, CANH_MAX = 256, 4096

#: Bản chuẩn hoá cũ hơn chừng này (giây) bị dọn ở lượt gọi kế — chúng chỉ là vật tư của MỘT lần
#: dựng MP4; MP4 mới là thứ dự án trỏ tới. Một tuần: đủ để đổi khung/giây vài lần mà không giải mã lại.
TUOI_DON = 7 * 24 * 3600


def khoa(path: Path, canh: int) -> str:
    st = path.stat()
    tho = f"{path.resolve()}|{st.st_mtime_ns}|{st.st_size}|{canh}|v{PHIEN_BAN}"
    return hashlib.sha1(tho.encode("utf-8")).hexdigest()[:20]


def _don_cu(thu_muc: Path) -> None:
    han = time.time() - TUOI_DON
    for f in thu_muc.glob("anh-*.png"):
        try:
            if f.stat().st_mtime < han:
                f.unlink()
        except OSError:
            pass


def chuan_hoa(path: str | Path, canh: int, thu_muc: Path) -> dict:
    """
    Đọc `path` qua `core.imread` (xoay EXIF · ICC → sRGB · HEIC · RAW), hạ cạnh dài về ≤ `canh`
    (INTER_AREA, không bao giờ phóng to), ghi PNG vào `thu_muc`. Trả `{path, width, height, reused, chup}`.

    `chup` (HM-AI-06): EXIF `DateTimeOriginal` NGUYÊN VĂN của ảnh GỐC (`'YYYY:MM:DD HH:MM:SS'`) hay `None`
    — recap xếp ảnh theo giờ chụp. Đọc từ ảnh gốc ở CẢ nhánh dùng lại (bản PNG không mang EXIF); chỉ
    đọc phần đầu file qua Pillow (`exif.read`, không ném), không giải mã điểm ảnh.

    Ném `ValueError` với câu tiếng Việt khi đầu vào sai; `FileNotFoundError` khi không có file;
    `RuntimeError` khi giải mã/ghi hỏng — tầng HTTP đổi ba loại ấy thành 400/404/500.
    """
    p = Path(str(path))
    if not p.is_file():
        raise FileNotFoundError(f"Không tìm thấy ảnh: {p}")
    canh = int(canh)
    if not (CANH_MIN <= canh <= CANH_MAX):
        raise ValueError(f"'canh' phải trong {CANH_MIN}..{CANH_MAX} (nhận {canh})")

    thu_muc.mkdir(parents=True, exist_ok=True)
    ra = thu_muc / f"anh-{khoa(p, canh)}.png"
    if ra.is_file():
        anh = core.imread(str(ra), cv2.IMREAD_UNCHANGED)
        if anh is not None:
            ra.touch()                       # còn dùng ⇒ lượt dọn không xoá
            h, w = anh.shape[:2]
            return {"path": str(ra), "width": int(w), "height": int(h), "reused": True,
                    "chup": exif.read(p).get("shot_at")}

    # Giải mã ĐỦ khổ rồi mới hạ — đo 24/09: giải mã thu nhỏ của libjpeg (`IMREAD_REDUCED_COLOR_4`)
    # lệch bản giải-đủ-rồi-INTER_AREA chỉ 38,5–43,8 dB mà không nhanh hơn ở lượt đầu, nên không dùng.
    img = core.imread(p)
    if img is None:
        raise RuntimeError(f"Không đọc được ảnh: {p.name}")
    h, w = img.shape[:2]
    k = canh / max(h, w)
    if k < 1:
        img = cv2.resize(img, (max(1, round(w * k)), max(1, round(h * k))), interpolation=cv2.INTER_AREA)
        h, w = img.shape[:2]
    if not core.imwrite(ra, img, [cv2.IMWRITE_PNG_COMPRESSION, 1]):
        raise RuntimeError(f"Không ghi được bản chuẩn hoá của {p.name}")
    _don_cu(thu_muc)
    return {"path": str(ra), "width": int(w), "height": int(h), "reused": False,
            "chup": exif.read(p).get("shot_at")}
