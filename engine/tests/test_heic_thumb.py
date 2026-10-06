# -*- coding: utf-8 -*-
"""
GATE EN-05 (22/08/2026) — đường HEIC của `core.imread` phải TÔN TRỌNG cờ `IMREAD_REDUCED_*`.

VÌ SAO: `/thumb` gọi `core.imread(path, IMREAD_REDUCED_COLOR_8)`; nhánh cv2 giải mã thẳng 1/8,
nhánh Pillow (HEIC/HEIF) trước đây bỏ qua cờ → giải mã đủ 45 MP, xoay EXIF đủ khổ, chuyển ICC
Display-P3 đủ khổ, rồi `_thumb` mới thu về 160 px. Đo 22/08 (M5 Max, HEIC 45 MP tạo bằng sips
từ demo_train_13): 322 ms (không ICC) / 507 ms (Display-P3) → sau sửa 315 / 311 ms; phần còn
lại là libde265 giải mã HEVC — không có API giải mã một phần.

Ba điều được canh:
  1. Cờ REDUCED_n trả đúng khổ ~W/n×H/n (±1) và nội dung ≈ bản đọc đủ thu INTER_AREA (mean < 0,5/255)
     — cả file có ICC Display-P3 (ICC phải vẫn được áp trên bản nhỏ).
  2. XOAY EXIF vẫn áp trên đường giảm khổ (bẫy số 1 trong docstring `_imread_pillow`).
  3. Đường đọc ĐỦ (IMREAD_COLOR) không đổi: so sha256 mảng với bản ghi `git show HEAD` là
     việc của người sửa; ở đây canh bằng `reduce` KHÔNG chạy khi cờ là IMREAD_COLOR (khổ đủ).

Cần pillow_heif có encoder (x265) để tự dựng file thử trong thư mục tạm — thiếu thì BỎ QUA
có nói rõ, không giả vờ đạt. File thử được ENCODE TRONG TIẾN TRÌNH CON: đo 22/08, encode
HEIC bằng x265 kèm EXIF trong tiến trình đã `import cv2` là segfault 139 (cả khi cv2 nạp
trước pillow_heif, không có `retouch.*`) — xung đột thư viện của ENCODER, không phải của
engine (engine không bao giờ encode HEIC); tiến trình chỉ có Pillow + pillow_heif thì encode
bình thường, nên script con KHÔNG import cv2.

Chạy:  engine/.venv/bin/python tests/test_heic_thumb.py   (~5 s)
"""
from __future__ import annotations

import subprocess
import sys
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import core  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_13.JPG"
P3 = Path("/System/Library/ColorSync/Profiles/Display P3.icc")


def main() -> int:
    try:
        import pillow_heif
        from PIL import Image
    except Exception as exc:  # noqa: BLE001
        print(f"BỎ QUA: thiếu pillow_heif ({exc})")
        return 0
    pillow_heif.register_heif_opener()
    if not DEMO.is_file():
        print(f"BỎ QUA: không có {DEMO}")
        return 0

    tmp = Path(tempfile.mkdtemp(prefix="heic_thumb_"))
    f = tmp / "thu.heic"
    # Ảnh thử: demo thu về 2048 cạnh dài (encode x265 45 MP mất hàng chục giây — không đáng
    # cho một gate chạy mỗi lần), gắn Display-P3 + EXIF orientation 6 (xoay 90°). Encode ở
    # tiến trình con — xem docstring.
    ma = f"""
import pillow_heif
from PIL import Image
pillow_heif.register_heif_opener()
im = Image.open({str(DEMO)!r})
im.draft("RGB", (im.size[0] // 4, im.size[1] // 4))
pim = im.convert("RGB")
ex = Image.Exif(); ex[0x0112] = 6
icc = open({str(P3)!r}, "rb").read() if {P3.is_file()!r} else None
pim.save({str(f)!r}, exif=ex.tobytes(), icc_profile=icc, quality=85)
print(pim.size[0], pim.size[1])
"""
    r = subprocess.run([sys.executable, "-c", ma], capture_output=True, text=True)
    if r.returncode != 0 or not f.is_file():
        print(f"BỎ QUA: pillow_heif không encode được (exit {r.returncode}): {r.stderr.strip()[-300:]}")
        return 0
    w0, h0 = (int(x) for x in r.stdout.split())

    class _Sz:                      # đủ để các dòng dưới đọc `pim.size`
        size = (w0, h0)
    pim = _Sz()
    icc = P3.is_file()
    print(f"file thử {f.name}: {w0}×{h0}, ICC {'Display-P3' if icc else 'không'}, EXIF xoay 6")

    t0 = time.perf_counter()
    full = core.imread(f)
    t_full = (time.perf_counter() - t0) * 1000
    assert full is not None
    # EXIF 6 = xoay 90°: khổ đọc đủ phải là (W, H) đảo so với ảnh gốc.
    assert full.shape[:2] == (pim.size[0], pim.size[1]), f"xoay EXIF sai ở đường đủ: {full.shape}"
    print(f"1 · đọc đủ {full.shape[1]}×{full.shape[0]} ({t_full:.0f} ms) — khổ đã xoay đúng")

    for n in (2, 4, 8):
        t0 = time.perf_counter()
        red = core.imread(f, getattr(cv2, f"IMREAD_REDUCED_COLOR_{n}"))
        t_red = (time.perf_counter() - t0) * 1000
        assert red is not None
        # `Image.reduce` làm tròn LÊN ô lẻ (1366/4 → 342), libjpeg thì tuỳ — chấp nhận ±1.
        want = (pim.size[0] / n, pim.size[1] / n)
        assert all(abs(a - b) <= 1 for a, b in zip(red.shape[:2], want)), \
            f"n={n}: khổ {red.shape[:2]} ≠ ~{want}"
        want = red.shape[:2]
        # So trên phần chia hết cho n (ô lẻ ở mép là trung bình của ít pixel hơn — không bàn).
        hh, ww = full.shape[0] // n, full.shape[1] // n
        ref = cv2.resize(full[:hh * n, :ww * n], (ww, hh), interpolation=cv2.INTER_AREA)
        d = np.abs(ref.astype(np.int16) - red[:hh, :ww].astype(np.int16))
        print(f"2 · REDUCED_{n}: {red.shape[1]}×{red.shape[0]} ({t_red:.0f} ms) — "
              f"lệch so đọc-đủ-thu: max {d.max()}/255, mean {d.mean():.3f}")
        # ICC là phép PHI TUYẾN nên «thu rồi chuyển» ≠ «chuyển rồi thu» ở mép tương phản mạnh
        # (đo: max 8/255 tại vài px, mean 0,03). Thiếu hẳn ICC (Display-P3 đọc như sRGB) thì
        # mean ≥ 2/255 và max hàng chục — ngưỡng mean < 0,5 tách rõ hai ca, không phải dò tay.
        assert d.mean() < 0.5 and d.max() < 24, \
            f"n={n}: lệch mean {d.mean():.3f}/max {d.max()} — ICC không áp trên bản nhỏ?"
        g = core.imread(f, getattr(cv2, f"IMREAD_REDUCED_GRAYSCALE_{n}"))
        assert g is not None and g.ndim == 2 and g.shape == want, f"xám giảm {n}: {getattr(g, 'shape', None)}"

    gray = core.imread(f, cv2.IMREAD_GRAYSCALE)
    assert gray is not None and gray.ndim == 2 and gray.shape == full.shape[:2], "đường xám đủ đổi khổ"
    print("3 · xám (đủ + giảm) đúng khổ, 2 chiều")
    print("ĐẠT — HEIC tôn trọng cờ giảm khổ, ICC + EXIF vẫn áp")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
