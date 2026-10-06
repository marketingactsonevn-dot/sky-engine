#!/usr/bin/env python3
"""
CỔNG «RAW MỞ ĐƯỢC THẬT» — `check:raw:giaima` (mũi R3a, 12/09).

    ../engine/.venv/bin/python scripts/retouch/check-raw-giai-ma.py

═══════════════════════════════════════════════════════════════════════════════════════════════
VÌ SAO CÓ CỔNG NÀY — VÀ VÌ SAO NÓ PHẢI GIẢI MÃ FILE THẬT
═══════════════════════════════════════════════════════════════════════════════════════════════
Ngày 30/08 mũi F0 phải GỠ bảy đuôi RAW khỏi `Handler.IMAGE_EXT` vì chúng là một LỜI HỨA: danh
sách khai «mở được» còn `core.imread` trả `None`. Triệu chứng người dùng thấy là một thư mục
studio `.CR3` nạp đầy dải phim những ô hỏng; mã thì xanh từ đầu đến cuối, vì không có cái gì so
lời khai với hành vi.

12/09 RAW quay lại — lần này có `rawpy`/LibRaw thật. Nếu cổng này chỉ đọc danh sách và gật thì ta
vừa dựng lại đúng cái bẫy cũ, chỉ khác chỗ ngồi. Nên nó GIẢI MÃ THẬT bốn file máy ảnh thật, mỗi
đuôi một file, mỗi lượt chạy. Đó là ĐỐI CHỨNG DƯƠNG: bàn đo nào không mù thì phải nhìn thấy pixel.

═══════════════════════════════════════════════════════════════════════════════════════════════
BA VẬT CÙNG MANG MỘT SỰ THẬT — và cổng canh cả ba
═══════════════════════════════════════════════════════════════════════════════════════════════
    core._RAW_ONLY            đuôi nào ĐƯỢC GIẢI MÃ            (engine/retouch/core.py)
    Handler.IMAGE_EXT         đuôi nào lọt vào `/browse`        (engine/server/service.py)
    EXTENSIONS                đuôi nào hộp thoại cho chọn       (app/src/lib/pick.ts)
Lệch một đuôi ở bất kỳ cặp nào là một ca hỏng có thật: thừa ở IMAGE_EXT ⇒ ô hỏng trong dải phim;
thiếu ở `_RAW_ONLY` ⇒ `cv2.imdecode` một file RAW trả None; thiếu ở `EXTENSIONS` ⇒ chọn thư mục
thì thấy, chọn file thì không. `check:raw:doikhop` đã canh cặp app↔engine; cổng này thêm vật thứ
BA và thêm phần hành vi.

═══════════════════════════════════════════════════════════════════════════════════════════════
ĐỐI CHỨNG ĐỎ — CHẠY MỖI LƯỢT, KHÔNG PHẢI MỘT LẦN RỒI GHI VÀO CHÚ THÍCH
═══════════════════════════════════════════════════════════════════════════════════════════════
Bốn phép âm nằm ngay trong bộ này và chạy cùng lượt với bốn phép dương:
  · RG-N1 một file JPEG đổi tên thành `.CR3` ⇒ `imread` phải trả None (không ném, không đoán bừa)
  · RG-N2 một file `.CR3` bị cắt cụt 5 000 byte đầu ⇒ None
  · RG-N3 một đuôi CHƯA khai (`.raf`) ⇒ không đi vào đường RAW (hôm nay: `imread` trả None)
  · RG-N4 cờ thu nhỏ phải THẬT SỰ thu nhỏ — `IMREAD_REDUCED_COLOR_8` trả ≈1/8 khổ chứ không
          phải khổ đầy. Đây là phép bắt đúng lỗi «nhánh RAW nuốt mất `flags`», thứ mà một cổng
          chỉ kiểm «mở được không» sẽ xanh y nguyên trong khi `/thumb` trả giá một lượt demosaic
          đủ cho mỗi ô 56 px của dải phim.
Và một khoá PHÁ CHƠI riêng (`raw:giaima:phachoi`, KHÔNG mang tiền tố `check:` để cổng cha không
tự nhặt) lật `_RAW_ONLY` về rỗng ⇒ bộ này phải ĐỎ. Đã chạy thật 12/09: 4 đỏ / phần còn lại xanh.

═══════════════════════════════════════════════════════════════════════════════════════════════
TRẦN THỜI GIAN — CHỈ ĐƯỢC HẠ
═══════════════════════════════════════════════════════════════════════════════════════════════
`TRAN_MS_MOI_MP` là TRẦN, đo thật trên máy này 12/09 (M5 Max, lần nhanh nhất trong 3):
    .cr3 24,2 MP 610 ms = 25,2 ms/MP · .arw 24,2 MP 513 ms = 21,1 · .nef 12,2 MP 350 ms = 28,7
    .cr2  2,5 MP  81 ms = 32,1 ms/MP  (sRAW: LibRaw đã nội suy sẵn, chi phí gần như cố định)
Trần đặt 45 ms/MP cho ảnh ≥ 10 MP — trên số đo tệ nhất của nhóm ấy (28,7) một khoảng đủ để không
đỏ vì máy đang bận, nhưng vẫn bắt được một lượt hồi quy gấp đôi. Ảnh nhỏ không tính theo MP vì
phần cố định lấn hết; chúng chỉ chịu trần tuyệt đối `TRAN_MS_NHO`.
"""
from __future__ import annotations

import os
import re
import shutil
import sys
import tempfile
import time
from pathlib import Path

APP = Path(__file__).resolve().parent.parent.parent           # …/app
GOC = APP.parent                                              # …/App SKY Engine
sys.path.insert(0, str(GOC / "engine"))

MAU_DIR = GOC / "engine" / "bench" / "raw"
LENH_LAY = "engine/.venv/bin/python engine/bench/lay_raw_mau.py"

#: Trần thời gian giải mã đủ khổ. CHỈ ĐƯỢC HẠ (luật kho). Xem khối chú thích đầu file.
TRAN_MS_MOI_MP = 45.0
TRAN_MS_NHO = 400.0          # ảnh < 10 MP: phần cố định lấn hết, tính theo MP là vô nghĩa
MP_NHO = 10.0

#: Đuôi → file mẫu. Mỗi đuôi khai trong `_RAW_ONLY` PHẢI có mặt ở đây, nếu không cổng đỏ:
#: khai một đuôi mà không có file thật để thử chính là lời hứa mà mũi F0 đã phải gỡ.
MAU = {
    ".cr3": "canon_m50.CR3",
    ".arw": "sony_a7m3.ARW",
    ".nef": "nikon.NEF",
    ".cr2": "canon40d.CR2",
}

xanh = 0
do = 0


def ok(ten: str, dieu: bool, chi_tiet: str = "") -> bool:
    global xanh, do
    if dieu:
        xanh += 1
        print(f"  ✓ {ten}" + (f" — {chi_tiet}" if chi_tiet else ""))
    else:
        do += 1
        print(f"  ✗ {ten}" + (f" — {chi_tiet}" if chi_tiet else ""))
    return dieu


def doc_image_ext() -> set[str]:
    """`IMAGE_EXT = {".jpg", …}` của `service.py` → tập đuôi CÓ chấm, đọc từ mã nguồn."""
    txt = (GOC / "engine/server/service.py").read_text(encoding="utf-8")
    m = re.search(r"^\s*IMAGE_EXT\s*=\s*\{([^}]*)\}", txt, re.M)
    return set(re.findall(r'["\']([^"\']+)["\']', m.group(1))) if m else set()


def doc_extensions() -> set[str]:
    """`const EXTENSIONS = [...]` của `pick.ts` → tập đuôi CÓ chấm (thêm vào cho so được)."""
    txt = (GOC / "app/src/lib/pick.ts").read_text(encoding="utf-8")
    m = re.search(r"const\s+EXTENSIONS\s*(?::[^=]*)?=\s*\[([^\]]*)\]", txt)
    if not m:
        return set()
    return {"." + e.lstrip(".").lower() for e in re.findall(r"['\"`]([^'\"`]+)['\"`]", m.group(1))}


def main() -> int:
    print("\n═══ RAW MỞ ĐƯỢC THẬT — ba danh sách + giải mã file máy ảnh thật (C08)\n")

    # ── 1. THƯ VIỆN ─────────────────────────────────────────────────────────────────────────
    try:
        import rawpy
        lib = rawpy.libraw_version
    except Exception as e:                                     # noqa: BLE001
        ok("RG-1 `import rawpy` trong venv engine", False, f"{type(e).__name__}: {e}"
           " — cài bằng `engine/.venv/bin/python -m pip install rawpy`")
        print(f"\n❌ {xanh} xanh · {do} đỏ\n")
        return 1
    ok("RG-1 `import rawpy` trong venv engine", True, f"rawpy {rawpy.__version__}")
    # CR3 là khuôn ISO-BMFF, LibRaw chỉ đọc được từ 0.21. Engine khai `.cr3` mà libraw cũ hơn
    # là một lời hứa sai kiểu y hệt bản 30/08 — chỉ khác chỗ nó nằm trong bánh xe pip.
    ok("RG-2 LibRaw ≥ 0.21 (mốc có CR3)", lib >= (0, 21), f"{'.'.join(map(str, lib))}")

    # ── 2. BẢN CÀI MỚI CŨNG PHẢI CÓ ─────────────────────────────────────────────────────────
    # Máy dev có rawpy vì ai đó gõ `pip install`. Một máy dựng lại venv bằng `bootstrap.py` thì
    # KHÔNG — và triệu chứng là RAW lặng lẽ trả None y như trước 12/09. Ghim phải nằm trong mã.
    bs = (GOC / "engine/bootstrap.py").read_text(encoding="utf-8")
    ok("RG-3 `bootstrap.REQUIREMENTS` ghim rawpy (venv dựng lại vẫn có)",
       re.search(r'^\s*"rawpy==', bs, re.M) is not None,
       "thiếu ⇒ thêm dòng `\"rawpy==0.27.1\",` vào REQUIREMENTS")

    # ── 3. BA DANH SÁCH KHỚP NHAU ───────────────────────────────────────────────────────────
    from retouch import core                                    # noqa: E402
    raw_only = {e.lower() for e in core._RAW_ONLY}
    image_ext = doc_image_ext()
    extensions = doc_extensions()
    if not ok("RG-4a đọc được cả ba danh sách từ mã nguồn (đối chứng âm: tập rỗng là ĐỎ)",
              bool(raw_only) and bool(image_ext) and bool(extensions),
              f"_RAW_ONLY {len(raw_only)} · IMAGE_EXT {len(image_ext)} · EXTENSIONS {len(extensions)}"):
        # DỪNG NGAY, không chạy tiếp: mọi phép dưới đều lấy một đuôi ra khỏi `_RAW_ONLY` để
        # chọn file mẫu. Một danh sách rỗng phải ra một dòng ✗ đọc được, không phải IndexError
        # — đúng lỗi mà lượt chạy `raw:giaima:phachoi` đầu tiên (12/09) đã bắt được.
        print(f"\n❌ {xanh} xanh · {do} đỏ — danh sách rỗng thì không phép nào dưới đây có nghĩa\n")
        return 1
    thieu_engine = sorted(raw_only - image_ext)
    thieu_app = sorted(raw_only - extensions)
    ok("RG-4b mọi đuôi giải mã được đều có trong `IMAGE_EXT` (nếu không: chọn thư mục thì không thấy)",
       not thieu_engine, f"thiếu: {thieu_engine}" if thieu_engine else "khớp")
    ok("RG-4c mọi đuôi giải mã được đều có trong `EXTENSIONS` (nếu không: hộp chọn file từ chối)",
       not thieu_app, f"thiếu: {thieu_app}" if thieu_app else "khớp")
    # Chiều ngược lại là chiều NGUY HIỂM: một đuôi RAW trong IMAGE_EXT mà `_RAW_ONLY` không có
    # sẽ rơi xuống `cv2.imdecode` — đúng lỗ của bản trước 30/08.
    ho_raw = {".cr2", ".cr3", ".nef", ".arw", ".raf", ".dng", ".orf", ".rw2", ".srw", ".pef"}
    lot = sorted((image_ext | extensions) & ho_raw - raw_only)
    ok("RG-4d KHÔNG đuôi RAW nào lọt vào hai danh sách kia mà thiếu ở `_RAW_ONLY`",
       not lot, f"lọt: {lot} — chúng sẽ rơi xuống `cv2.imdecode` và trả None" if lot else "không có")

    # ── 4. MỖI ĐUÔI KHAI PHẢI CÓ FILE THẬT ──────────────────────────────────────────────────
    thieu_mau = sorted(e for e in raw_only if e not in MAU or not (MAU_DIR / MAU[e]).is_file())
    if not ok("RG-5 mỗi đuôi khai có một file máy ảnh THẬT để thử",
              not thieu_mau,
              f"thiếu file mẫu cho {thieu_mau} — lấy về bằng `{LENH_LAY}`" if thieu_mau
              else f"{len(raw_only)} đuôi, {len(raw_only)} file"):
        print(f"\n❌ {xanh} xanh · {do} đỏ — không có file thật thì mọi phép dưới là lời hứa, không phải phép thử\n")
        return 1

    # ── 5. ĐỐI CHỨNG DƯƠNG: GIẢI MÃ THẬT ────────────────────────────────────────────────────
    import cv2                                                  # noqa: E402
    import numpy as np                                          # noqa: E402
    for duoi in sorted(raw_only):
        p = MAU_DIR / MAU[duoi]
        t0 = time.perf_counter()
        img = core.imread(str(p))
        ms = (time.perf_counter() - t0) * 1000
        tot = img is not None and img.dtype == np.uint8 and img.ndim == 3 and img.shape[2] == 3
        mp = (img.shape[0] * img.shape[1] / 1e6) if tot else 0.0
        ok(f"RG-6{duoi} `imread` ra ảnh uint8 BGR 3 kênh",
           tot, f"{img.shape[1]}×{img.shape[0]} = {mp:.1f} MP · {ms:.0f} ms" if tot else "None")
        if not tot:
            continue
        tran = TRAN_MS_NHO if mp < MP_NHO else TRAN_MS_MOI_MP * mp
        ok(f"RG-7{duoi} dưới TRẦN thời gian giải mã", ms <= tran,
           f"{ms:.0f} ms ≤ {tran:.0f} ms ({ms / mp:.1f} ms/MP)")
        # RG-N4 — cờ thu nhỏ phải thật sự thu nhỏ (xem khối «ĐỐI CHỨNG ĐỎ» đầu file).
        nho = core.imread(str(p), cv2.IMREAD_REDUCED_COLOR_8)
        ti = (nho.shape[1] / img.shape[1]) if nho is not None else 0.0
        ok(f"RG-N4{duoi} `IMREAD_REDUCED_COLOR_8` trả ≈1/8 khổ, không phải khổ đầy",
           nho is not None and 0.10 <= ti <= 0.16,
           f"{nho.shape[1]}×{nho.shape[0]} = {ti:.3f}× khổ đầy" if nho is not None else "None")

    # ── 6. MÀU: CÂN BẰNG TRẮNG MÁY ẢNH THẬT SỰ ĐƯỢC ÁP ──────────────────────────────────────
    # Bỏ `use_camera_wb` thì LibRaw nhân 1:1:1 và ảnh ngả LỤC rất rõ. Phép này so ảnh của
    # `core.imread` với một lượt postprocess CỐ Ý bỏ cờ ấy: hai ảnh phải KHÁC nhau đáng kể.
    # Không có nó thì một cú sửa làm rơi mất cờ sẽ đi qua mọi phép trên mà không ai thấy.
    p = MAU_DIR / MAU[".cr3" if ".cr3" in raw_only else sorted(raw_only)[0]]
    img = core.imread(str(p))
    with rawpy.imread(str(p)) as r:
        khong_wb = r.postprocess(use_camera_wb=False, output_bps=8)
    mb = float(img[:, :, 0].mean()); mg = float(img[:, :, 1].mean()); mr = float(img[:, :, 2].mean())
    kg = float(khong_wb[:, :, 1].mean()); kr = float(khong_wb[:, :, 0].mean())
    ok("RG-8 ảnh ra ĐÃ áp cân bằng trắng máy ảnh (khác hẳn nhánh bỏ cờ)",
       abs((mg / max(mr, 1e-6)) - (kg / max(kr, 1e-6))) > 0.10,
       f"G/R có cờ {mg / max(mr, 1e-6):.3f} vs bỏ cờ {kg / max(kr, 1e-6):.3f}"
       f" · trung bình B{mb:.0f} G{mg:.0f} R{mr:.0f}")

    # ── 7. ĐỐI CHỨNG ÂM ─────────────────────────────────────────────────────────────────────
    tam = Path(tempfile.mkdtemp(prefix="raw_gate_"))
    try:
        nguon_jpg = GOC / "Demo" / "Ảnh Raw demo" / "BCPP_09072026_L1_12.JPG"
        if nguon_jpg.is_file():
            gia = tam / "gia.CR3"
            shutil.copy(nguon_jpg, gia)
            ok("RG-N1 file JPEG đổi tên `.CR3` ⇒ None (không ném, không đoán bừa)",
               core.imread(str(gia)) is None)
        else:
            ok("RG-N1 file JPEG đổi tên `.CR3` ⇒ None", False,
               f"thiếu ảnh nguồn {nguon_jpg} — không dựng được đối chứng âm")
        cut = tam / "cut.CR3"
        cut.write_bytes((MAU_DIR / MAU[".cr3"]).read_bytes()[:5000] if ".cr3" in MAU
                        else (MAU_DIR / sorted(MAU.values())[0]).read_bytes()[:5000])
        ok("RG-N2 file `.CR3` cắt cụt 5 000 byte ⇒ None", core.imread(str(cut)) is None)
        chua_khai = tam / "chua_khai.raf"
        shutil.copy(MAU_DIR / MAU[".cr3"], chua_khai)
        ok("RG-N3 đuôi CHƯA khai (`.raf`) không đi vào đường RAW ⇒ None",
           ".raf" not in raw_only and core.imread(str(chua_khai)) is None,
           "đúng luật «chỉ liệt kê thứ engine THẬT SỰ mở được»")
    finally:
        shutil.rmtree(tam, ignore_errors=True)

    print(f"\n{'✅' if do == 0 else '❌'} {xanh} xanh · {do} đỏ\n")
    return 1 if do else 0


if __name__ == "__main__":
    # PHÁ CHƠI: lật `_RAW_ONLY` về rỗng để chứng minh bộ phép trên thật sự nhìn vào mã, không
    # gật bừa. Chạy bằng khoá `raw:giaima:phachoi` (KHÔNG có tiền tố `check:` — cổng cha nhặt
    # mọi khoá `check:*` và một đối chứng đỏ cố ý thất bại sẽ làm cổng cha đỏ oan).
    if os.environ.get("RAW_PHA_CHOI") == "1":
        from retouch import core as _c
        _c._RAW_ONLY = set()
        print("⚠ PHÁ CHƠI: `core._RAW_ONLY` bị lật về rỗng — bộ phép PHẢI đỏ\n")
        ma = main()
        print("✅ đối chứng đỏ ĐẠT: cổng đã đỏ đúng như phải thế\n" if ma != 0
              else "❌ đối chứng đỏ TRƯỢT: cổng vẫn xanh với `_RAW_ONLY` rỗng — bàn đo đang mù\n")
        sys.exit(0 if ma != 0 else 1)
    sys.exit(main())
