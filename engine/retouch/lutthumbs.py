"""
ẢNH MẪU LUT DỰNG TRÊN CHÍNH MẶT KHÁCH (RT-10, 22/08).

Trước đợt này bảng chọn LUT mang 311 ảnh mẫu NUNG SẴN từ một khuôn mặt demo
(`app/scripts/gen_lut_thumbs.py` → `app/public/lut-thumbs/*.webp`). Chúng vẫn còn và vẫn là
đường dự phòng — nhưng chúng trả lời sai câu hỏi người dựng thật sự hỏi. Câu hỏi là «look này
ăn thế nào lên DA CỦA CÔ DÂU ĐANG MỞ», chứ không phải «lên da của người mẫu demo». Da ngăm ăn
LUT melanin khác hẳn da sáng; váy trắng cháy ở look này mà không cháy ở look kia. Một ô 96px
dựng từ đúng tấm ảnh đang mở trả lời được; một ô nung sẵn thì không.

=================================================================================================
VÌ SAO CẮT QUANH MẶT, KHÔNG THU CẢ TẤM
=================================================================================================
Cùng lý do đã ghi trong `gen_lut_thumbs.py`: ảnh cưới phần lớn là phông + váy, thu nguyên tấm về
96px thì hơn nửa ô là những vùng mà mọi LUT nhuộm gần giống nhau. Cắt vuông quanh mặt để phần
lớn ô là DA — đó là chỗ người thợ nhìn khi chọn look.

Khung mặt lấy từ `pipeline.faces_if_cached()`, tức CHỈ đọc ô đệm dò mặt đã có sẵn. KHÔNG bao giờ
tự chạy mediapipe ở đây: đường này là một cái bảng chọn, và một bảng chọn không được phép trả
tiền cho một lượt dò mặt 300–1000 ms rồi giành CPU với chính khung `/preview` mà người dùng đang
chờ. Chưa có mặt trong sổ (ảnh vừa mở, preview chưa xong) thì rơi về CẮT GIỮA — vẫn đúng hơn cả
tấm, và lượt gọi sau (khi preview đã chạy) sẽ tự lấy được khung mặt thật.

=================================================================================================
BA CHỖ CỐ Ý KHÔNG DÙNG LẠI ĐƯỜNG CHÍNH — MỖI CHỖ TRÁNH MỘT CÁI BẪY ĐÃ CÓ TIỀN LỆ
=================================================================================================
1. `grading.apply_cube_patch` chứ KHÔNG `apply_cube`.
   `apply_cube` đi qua `_CUBE_MEMO` — một ô memo K=1 SỐNG TOÀN TIẾN TRÌNH, và nó đang phục vụ
   chuỗi kéo thanh cường độ LUT ở khổ 1600 (đo 09/08: trúng memo = 271 ms/khung được cứu).
   Cho 24 mảnh 192px lần lượt đi qua đó là ĐẨY ô memo của khung nét ra ngoài 24 lần liên tiếp;
   người dùng rê chuột xong bảng chọn rồi kéo lại thanh cường độ sẽ trả đủ 271 ms cho khung đầu.
   This is the trap class of §K2 of `docs/BAY-RETOUCH.md` (a process-wide K=1 memo).

2. `grading.load_cube` chứ KHÔNG `cube_for`.
   `_CUBE_CACHE` của `cube_for` tự xoá sạch khi quá 8 mục (`if len > 8: clear()`), nên một lô 24
   cube sẽ quét sạch nó 3 lần — kể cả LUT người dùng ĐANG CHỌN, thứ mà khung `/preview` kế tiếp
   cần. Ở đây parse thẳng rồi vứt: đo được 3,6 ms/file, rẻ hơn hẳn cái giá làm hỏng đệm của
   đường chính. Thứ đáng nhớ là KẾT QUẢ (vài KB WebP), không phải bảng 3D 431 KB.

3. `cv2.IMREAD_REDUCED_COLOR_4` chứ KHÔNG `pipeline._load`.
   Ô 96px không cần 44,8 MP. libjpeg giải nén thẳng ở 1/4 (đo trên `demo_train_35.JPG`: 111 ms
   so với 345 ms đủ khổ) và khung mặt ở khổ đó vẫn rộng ~300–600px — dày hơn cả `WORK_PX`.
   Cùng lập luận với `/thumb` của dải phim, chỉ khác hệ số. Cờ REDUCED vẫn ĐƯỢC OpenCV áp
   EXIF orientation (đã đo: 5464×8192 dọc ra 1366×2048 dọc), nên toạ độ mặt trong sổ — vốn đo
   trên ảnh ĐÃ xoay — vẫn ánh xạ đúng bằng một hệ số tỉ lệ.

=================================================================================================
HAI Ô ĐỆM, HAI TRẦN, KHOÁ CÓ MTIME
=================================================================================================
`_PATCH` (mảnh mặt đã cắt, float32) và `_WEBP` (bytes ảnh đã mã hoá). Cả hai khoá theo
`(đường dẫn, mtime, …)`: người dùng ghi đè file ảnh rồi mở lại phải thấy ảnh mới, chứ không phải
một ô 96px của tấm cũ — cùng lý do `_CUBE_CACHE` có `mtime` trong khoá.

Trần đặt bằng BYTE, không bằng SỐ Ô (§K6 «đếm được thì mới nói được»): một mảnh 192² float32 là
442 KB, một ô WebP là ~1,3 KB, hai thứ chênh 340 lần nên đếm ô là đếm nhầm. `_WEBP` trần 8 MB
chứa được ~19 tấm ảnh × 311 look (đo: cả 311 ô của một ảnh = 419 KB); `_PATCH` trần 4 mảnh =
1,7 MB — vừa đủ cho lối làm việc «so ảnh A với ảnh B» mà không giữ RAM cho cả một buổi chụp.
"""
from __future__ import annotations

import threading
from collections import OrderedDict
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from . import core, grading

#: Cạnh mảnh mặt TRUNG GIAN — LUT áp ở đây, rồi mới thu về cạnh ô hiển thị.
#:
#: Thứ tự này quan trọng và đã ghi trong `gen_lut_thumbs.py`: tra LUT là phép PHI TUYẾN nên «thu
#: nhỏ rồi áp» khác «áp rồi thu nhỏ». Script sinh sẵn dùng 384 vì nó chạy một lần trên máy dev;
#: ở đây phép tra chạy SỐNG trong lúc người dùng cuộn, và 384 tốn 319 ms cho một lô 24 so với
#: 94 ms ở 192 (đo cùng máy, cùng 24 cube). 192 = 2× cạnh ô 96, tức phép thu về 96 vẫn là trung
#: bình của 4 pixel ĐÃ qua LUT — đủ để giữ nghĩa «áp rồi mới thu», mà rẻ hơn 3,4 lần.
WORK_PX = 192

#: Cạnh ô hiển thị mặc định, và TRẦN. Người gọi xin lớn hơn bị kẹp: đây là bảng chọn, không phải
#: đường xem trước — muốn nhìn to thì đã có cả khung ảnh ở giữa màn hình.
SIZE_DEFAULT = 96
SIZE_MAX = 192

#: Số cube tối đa MỖI LƯỢT. Lô lớn hơn không nhanh hơn (chi phí là tuyến tính theo cube) nhưng
#: giữ luồng HTTP lâu hơn, mà `ThreadingHTTPServer` này còn phải trả lời `/preview` của chính
#: người đang chờ. 24 ≈ 3 màn hình cuộn của bảng chọn.
BATCH_MAX = 24

#: Chất lượng WebP — CÙNG con số với `gen_lut_thumbs.py` (72). Hai đường sinh ảnh mẫu phải cho
#: ra ô trông cùng một chất, nếu không thì lúc rơi về ảnh demo người dùng thấy bảng đổi «độ nét».
WEBP_QUALITY = 72

#: Nới quanh hộp bao mặt, theo BỘI SỐ cạnh hộp. 1.45 lấy trọn từ trán tới cằm cộng một vành tóc
#: và một chút cổ/vai — đủ để ô không phải là một cái mặt bị cắt sát, mà vẫn còn ≥60% diện tích
#: là da. Nhỏ hơn thì cắt vào trán ở ảnh cúi mặt; lớn hơn thì phông chiếm chỗ của da.
FACE_ZOOM = 1.45

#: Cạnh ô cắt GIỮA khi chưa có mặt trong sổ, theo tỉ lệ cạnh NGẮN. 0.62 cho một ô vuông nằm
#: giữa khung — ảnh cưới dọc thì đó là vùng thân trên, ảnh ngang thì là vùng trung tâm; cả hai
#: đều đọc được hơn nguyên khung thu nhỏ.
CENTER_SIDE = 0.62

_LOCK = threading.Lock()

#: (path, mtime, work_px) → mảnh mặt float32 BGR 0..1, CHỈ ĐỌC (§K1: ô đệm cấp mảng read-only).
_PATCH: "OrderedDict[tuple, np.ndarray]" = OrderedDict()
#: 4 mảnh, KHÔNG 2. Một ảnh chiếm tới HAI ô (bản cắt-giữa lúc sổ mặt còn rỗng, rồi bản cắt-mặt
#: sau khi `/preview` dò xong — xem `_patch_for`), nên trần 2 làm lối làm việc «so ảnh A với ảnh
#: B» trượt 100%. Một mảnh 192² float32 = 442 KB, nên 4 ô là 1,7 MB: rẻ hơn nhiều so với việc
#: giải nén lại một tấm 45 MP mỗi lần liếc qua liếc lại.
_PATCH_MAX = 4

#: (path, mtime, cube_id, size, amount, có_mặt) → bytes WebP. `có_mặt` phải nằm trong khoá vì
#: nó quyết định KHUNG CẮT của mảnh nguồn — xem `_patch_for`.
_WEBP: "OrderedDict[tuple, bytes]" = OrderedDict()
_WEBP_CAP_BYTES = 8 * 1024 * 1024
_webp_bytes = 0


def _stamp(path: Path) -> float:
    """Mốc sửa file — thành phần khoá đệm. File biến mất thì trả -1 (khoá riêng, không trùng ô cũ)."""
    try:
        return path.stat().st_mtime
    except OSError:
        return -1.0


def _crop_box(shape: tuple[int, int], faces: "list | None") -> tuple[int, int, int, int]:
    """
    Ô vuông sẽ cắt, ở toạ độ của ảnh ĐÃ thu nhỏ. Trả `(x0, y0, side, side)`.

    `faces=None` (chưa dò) và `faces=[]` (dò rồi, không có mặt) rơi vào CÙNG một nhánh cắt giữa —
    hai nghĩa khác nhau nhưng cùng một việc phải làm, và người gọi đã phân biệt chúng để quyết
    định có hỏi lại lượt sau hay không.
    """
    h, w = shape
    if faces:
        # Mặt LỚN NHẤT, không phải mặt đầu tiên: ảnh cưới hay có phù dâu đứng sau, và một ô 96px
        # cắt quanh cái mặt xa nhất là một ô không ai nhận ra.
        f = max(faces, key=lambda x: (lambda b: (b[2] - b[0]) * (b[3] - b[1]))(x.bbox(0.0)))
        x0, y0, x1, y1 = f.bbox(0.0)
        side = int(round(max(x1 - x0, y1 - y0) * FACE_ZOOM))
        cx, cy = (x0 + x1) * 0.5, (y0 + y1) * 0.5
    else:
        side = int(round(min(h, w) * CENTER_SIDE))
        cx, cy = w * 0.5, h * 0.5

    side = max(16, min(side, h, w))
    # Kẹp vào khung SAU khi đã chốt cạnh: dịch ô vào trong thay vì cắt nó nhỏ lại, để mọi ô của
    # cùng một ảnh có cùng kích thước nguồn và cùng độ nét sau khi thu về 96.
    x = int(round(cx - side / 2))
    y = int(round(cy - side / 2))
    x = max(0, min(x, w - side))
    y = max(0, min(y, h - side))
    return x, y, side, side


def _patch_for(path: Path, work_px: int) -> tuple[np.ndarray, bool, bool]:
    """
    Mảnh mặt của ảnh này ở khổ `work_px`, float32 BGR 0..1. Trả `(mảnh, có_mặt, đã_dò)`.

    HAI CỜ CHỨ KHÔNG MỘT, và cái thứ hai là thứ giao diện thật sự cần. `có_mặt=False` xảy ra ở
    HAI tình huống hoàn toàn khác nhau: sổ dò mặt còn rỗng (ảnh vừa mở — hỏi lại lát nữa là có),
    và ảnh này KHÔNG CÓ MẶT NÀO (ảnh sản phẩm, ảnh phông — hỏi lại bao nhiêu lần cũng thế).
    Gộp hai thứ vào một cờ thì phía app chỉ còn hai đường đều sai: hoặc hỏi lại vô hạn cho một
    tấm ảnh không có mặt, hoặc không hỏi lại lần nào và đóng đinh bảng ô cắt-giữa cho cả phiên.

    «CÓ MẶT HAY KHÔNG» LÀ MỘT PHẦN CỦA KHOÁ, và đó là chỗ bản đầu sai — đã đo sống:
    lô đầu tiên bay đi trước khi `/preview` kịp dò mặt, nên nó cắt giữa; rồi `/preview` chạy
    xong và sổ mặt đầy; nhưng lô thứ hai TRÚNG đúng cái mảnh cắt-giữa ấy (7 ms, `face=false`)
    và đóng đinh một bảng chọn 311 ô cắt giữa cho cả phiên. Đây là bẫy §K1 nguyên bản: khoá
    thiếu một đầu vào ⇒ HIT giả ⇒ hỏng im lặng. Có cờ trong khoá thì lô sau tự dựng lại mảnh
    đúng, và những ô WebP cắt-giữa cũ trở thành không-với-tới-được rồi tự già đi theo trần
    byte — không cần một đường vô hiệu hoá riêng để mà quên gọi.
    """
    # CHỈ ĐỌC SỔ, không dò — xem khối đầu file. Import trong hàm vì `pipeline` kéo theo cả
    # mediapipe/onnxruntime, và module này phải nạp được ở mọi nơi (kể cả script đo).
    from .pipeline import faces_if_cached

    stamp = _stamp(path)
    # Câu hỏi ở đây là NHỊ PHÂN («sổ có mặt chưa»), nên xin ở khổ 1: toạ độ chưa cần, và một
    # phép nhân tỉ lệ trên hai mảng landmark là thứ không đáng trả trước khi biết có trúng đệm.
    known = faces_if_cached(path, 1)
    has_face = bool(known)
    key = (str(path), stamp, work_px, has_face)
    with _LOCK:
        hit = _PATCH.get(key)
        if hit is not None:
            _PATCH.move_to_end(key)
            return hit, has_face, known is not None

    img = core.imread(path, cv2.IMREAD_REDUCED_COLOR_4)
    if img is None:
        raise FileNotFoundError(f"Không đọc được ảnh: {path}")

    faces = faces_if_cached(path, max(img.shape[:2])) if has_face else None
    x, y, sw, sh = _crop_box(img.shape[:2], faces)
    crop = img[y:y + sh, x:x + sw]
    inter = cv2.INTER_AREA if sw >= work_px else cv2.INTER_LINEAR
    work = cv2.resize(crop, (work_px, work_px), interpolation=inter)
    patch = (work.astype(np.float32) / 255.0)
    patch.setflags(write=False)          # §K1: ô đệm cấp mảng CHỈ ĐỌC

    with _LOCK:
        _PATCH[key] = patch
        while len(_PATCH) > _PATCH_MAX:
            _PATCH.popitem(last=False)
    return patch, has_face, known is not None


def _webp(patch: np.ndarray, cube: "grading.Cube | None", amount: float, size: int) -> bytes:
    """Một ô: áp LUT lên mảnh → thu về `size` → WebP. `cube=None` = ô «màu gốc»."""
    out = patch if cube is None else np.clip(
        grading.apply_cube_patch(patch, cube, amount), 0.0, 1.0)
    small = cv2.resize(np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8),
                       (size, size), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".webp", small, [int(cv2.IMWRITE_WEBP_QUALITY), WEBP_QUALITY])
    if not ok:                                                    # pragma: no cover
        raise RuntimeError("cv2.imencode('.webp') thất bại")
    return bytes(buf.tobytes())


def _remember(key: tuple, blob: bytes) -> None:
    """Ghi ô WebP vào đệm và giữ TRẦN THEO BYTE — xem khối đầu file."""
    global _webp_bytes
    with _LOCK:
        old = _WEBP.pop(key, None)
        if old is not None:
            _webp_bytes -= len(old)
        _WEBP[key] = blob
        _webp_bytes += len(blob)
        while _webp_bytes > _WEBP_CAP_BYTES and _WEBP:
            _, gone = _WEBP.popitem(last=False)
            _webp_bytes -= len(gone)


def thumbs(path: str | Path, cubes: "list[str]", *,
           size: int = SIZE_DEFAULT, amount: float = 50.0,
           lut_root: str | Path | None = None) -> dict[str, Any]:
    """
    Ảnh mẫu của một LÔ look, dựng trên mặt của `path`.

        thumbs("/…/co-dau.JPG", ["melanin/Tawny", "seoul/Peach 01"], size=96, amount=50)
        → {"thumbs": {"melanin/Tawny": b"…webp…", …}, "missing": [...],
           "face": True, "faceKnown": True, "size": 96, "amount": 70.0,
           "cached": 2, "ms": 41.2}

    `cubes` là id kho (đường dẫn tương đối KHÔNG có đuôi `.cube`, đúng thứ `lutLibrary.ts` gọi
    là id) — chuỗi rỗng `""` nghĩa là ô «màu gốc», mốc so sánh của cả bảng.

    LỖI MỘT LOOK KHÔNG ĐƯỢC GIẾT CẢ LÔ. File `.cube` thiếu hoặc hỏng đi vào `missing` và lô vẫn
    trả về đủ những ô dựng được — cùng nết với `load_cube` (trả `None`, không ném): một look hỏng
    phải thành một ô rơi về ảnh demo, không phải một bảng chọn trống.
    """
    import time
    t0 = time.perf_counter()

    p = Path(str(path))
    size = max(16, min(int(size), SIZE_MAX))
    amount = float(max(0.0, min(float(amount), 100.0)))
    root = Path(str(lut_root)) if lut_root else None

    patch, has_face, face_known = _patch_for(p, WORK_PX)
    stamp = _stamp(p)

    out: dict[str, bytes] = {}
    missing: list[str] = []
    hits = 0
    for cube_id in cubes[:BATCH_MAX]:
        key = (str(p), stamp, cube_id, size, amount, has_face)
        with _LOCK:
            blob = _WEBP.get(key)
            if blob is not None:
                _WEBP.move_to_end(key)
        if blob is not None:
            out[cube_id] = blob
            hits += 1
            continue

        cube = None
        if cube_id:
            if root is None:
                missing.append(cube_id)
                continue
            cube = grading.load_cube(root / f"{cube_id}.cube")
            if cube is None:
                missing.append(cube_id)
                continue
        blob = _webp(patch, cube, amount, size)
        _remember(key, blob)
        out[cube_id] = blob

    return {
        "thumbs": out,
        "missing": missing,
        "face": has_face,
        "faceKnown": face_known,
        "size": size,
        "amount": amount,
        "cached": hits,
        "ms": round((time.perf_counter() - t0) * 1000, 1),
    }


def ram() -> dict[str, int]:
    """Sổ RAM của hai ô đệm — §K6: đếm được thì mới nói được. `/cache` đọc hàm này."""
    with _LOCK:
        return {
            "lutThumbPatches": len(_PATCH),
            "lutThumbPatchBytes": sum(int(a.nbytes) for a in _PATCH.values()),
            "lutThumbCount": len(_WEBP),
            "lutThumbBytes": _webp_bytes,
        }


def drop(path: str | Path | None = None) -> None:
    """Nhả đệm — cả kho, hoặc chỉ của một ảnh. Gọi từ đường dọn cache chung."""
    global _webp_bytes
    with _LOCK:
        if path is None:
            _PATCH.clear()
            _WEBP.clear()
            _webp_bytes = 0
            return
        key0 = str(path)
        for k in [k for k in _PATCH if k[0] == key0]:
            _PATCH.pop(k, None)
        for k in [k for k in _WEBP if k[0] == key0]:
            _webp_bytes -= len(_WEBP.pop(k))
