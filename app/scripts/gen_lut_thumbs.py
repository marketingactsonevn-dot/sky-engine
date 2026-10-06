#!/usr/bin/env python3
"""
Sinh ẢNH MẪU (thumbnail) cho bảng chọn LUT của tab LUT.

    python3 app/scripts/gen_lut_thumbs.py

Ra hai thứ, chạy lại là ghi đè cả hai:
    app/public/lut-thumbs/*.webp     — 1 ảnh cho mỗi LUT trong bản tuyển + 1 ảnh «không LUT»
    app/src/lib/lutThumbs.ts         — bảng tra id → đường dẫn ảnh (sinh tự động, đừng sửa tay)

=================================================================================================
VÌ SAO SINH SẴN RA FILE CHỨ KHÔNG ÁP LUT LÚC CHẠY
=================================================================================================
Bảng tuyển có 42 look. Áp LUT trong trình duyệt mỗi lần mở tab là 42 lượt tra bảng 3D trên
canvas — công việc lặp lại y hệt nhau ở mọi lần mở, mọi ảnh, mọi máy. Kết quả KHÔNG phụ thuộc
ảnh người dùng đang mở (ảnh mẫu là cố định), nên nó là hằng số: thứ đúng chỗ trong `app/public`,
không phải trong vòng đời của một component React.

=================================================================================================
70 CHỨ KHÔNG PHẢI 50 — HAI CON SỐ KHÁC NHAU, CỐ Ý
=================================================================================================
Ảnh mẫu áp ở `THUMB_AMOUNT = 70`: nó phải NÓI ĐƯỢC look này khác look kia ở chỗ nào trong một ô
40px, nên cần đậm hơn điểm xuất phát. Còn khi người dùng BẤM một look, cường độ mặc định vẫn là
`LUT_AMOUNT_DEFAULT = 50` bên `LutPanel.tsx` (lệnh B.6, 31/07) — ảnh mẫu là bảng hiệu, không phải
lời hứa về giá trị thanh trượt.

=================================================================================================
DÙNG LẠI ENGINE, KHÔNG VIẾT LẠI PHÉP TRA LUT
=================================================================================================
Script import thẳng `retouch.grading.load_cube` / `apply_cube` — cùng đúng hai hàm mà `/preview`
và `/export` gọi. Tự viết một bộ nạp `.cube` thứ hai ở đây là mở đường cho ảnh mẫu lệch màu so
với ảnh thật, mà lệch kiểu đó thì không ai phát hiện được: hai đường render khác nhau, không có
chỗ nào để so. (Bẫy kinh điển của `.cube`: ĐỎ chạy nhanh nhất trong file — đảo nhầm trục là ảnh
đổi hẳn màu. `load_cube` đã trả giá cho chuyện đó rồi, xem chú thích của nó.)

=================================================================================================
KHUNG CẮT: MẶT, KHÔNG PHẢI CẢ TẤM
=================================================================================================
Ảnh nguồn là chân dung dọc 5464×8192 trên phông trơn. Thu nguyên tấm về 96px thì hơn nửa số
pixel là phông — mà phông trơn thì mọi LUT đều nhuộm gần giống nhau. Cắt vuông quanh mặt để
phần lớn ô ảnh là DA: đó mới là chỗ người thợ nhìn khi chọn look.

⚠ KHUNG CẮT ĐI THEO ẢNH NGUỒN. Ba hằng số `CROP_*` dưới đây được ngắm bằng mắt cho ĐÚNG tấm
`SRC_IMAGE` hiện tại (mặt không nằm giữa khung, và mỗi tấm lệch một kiểu). Đổi `SRC_IMAGE` thì
PHẢI ngắm lại — nếu không thì thứ rơi ra là 43 ô cắt ngang miệng, và không có lỗi nào báo.
"""
from __future__ import annotations

import re
import sys
import time
from pathlib import Path

import cv2
import numpy as np

#: Gốc repo, suy từ vị trí của chính script (app/scripts/x.py → lên hai bậc).
ROOT = Path(__file__).resolve().parents[2]

# `retouch` là package trong `engine/`, và `grading` import tương đối (`from . import core`),
# nên phải nạp nó NHƯ MỘT PACKAGE — thêm `engine/` vào sys.path chứ không import theo đường dẫn file.
sys.path.insert(0, str(ROOT / "engine"))
from retouch import grading  # noqa: E402

SRC_IMAGE = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_35.JPG"
VENDOR = ROOT / "vendor" / "luts"
LIB_TS = ROOT / "app" / "src" / "lib" / "lutLibrary.ts"
OUT_DIR = ROOT / "app" / "public" / "lut-thumbs"
OUT_TS = ROOT / "app" / "src" / "lib" / "lutThumbs.ts"

#: Cường độ áp cho ẢNH MẪU. Xem khối đầu file — KHÁC `LUT_AMOUNT_DEFAULT` (50) một cách cố ý.
THUMB_AMOUNT = 70.0

#: Cạnh ảnh mẫu, pixel. Ô hiển thị 40px trên màn hình → 96px là ~2,4× (dư cho màn Retina 2×)
#: mà vẫn dưới 2 KB một ảnh. Lên 128 thì file to gấp rưỡi để đổi lấy phần nét mắt thường
#: không thấy trong một ô 40px.
THUMB_PX = 96

#: Cạnh ảnh TRUNG GIAN — LUT được áp ở đây, rồi mới thu tiếp về `THUMB_PX`.
#:
#: Thứ tự này quan trọng: tra LUT là phép PHI TUYẾN, nên "thu nhỏ rồi áp" và "áp rồi thu nhỏ"
#: cho ra hai kết quả khác nhau. Đúng nhất là áp ở độ phân giải gốc (44,7 Mpx) rồi thu — nhưng
#: đó là ~1,7 s và ~500 MB bộ nhớ cho MỖI trong 42 LUT. 384px là chỗ đứng giữa: đủ dày để phép
#: lấy trung bình xuống 96px vẫn là trung bình của các pixel ĐÃ qua LUT, mà mỗi lượt chỉ 147k
#: pixel.
WORK_PX = 384

#: Khung cắt vuông, theo TỈ LỆ của ảnh nguồn (không phải pixel — để đổi cỡ ảnh vẫn còn nghĩa).
#:
#: Ngắm cho `demo_train_35.JPG`: mẫu chống cằm, mặt lệch sang phải và nằm thấp hơn giữa khung,
#: nên tâm KHÔNG phải (0,5 · 0,5). Cạnh 0,70 chiều ngang lấy trọn từ búi tóc xuống bàn tay —
#: cắt hẹp hơn là mất cằm, rộng hơn là phông hồng chiếm hơn nửa ô. XEM CẢNH BÁO ĐẦU FILE trước
#: khi đổi `SRC_IMAGE`.
CROP_SIDE_W = 0.70
CROP_CX_W = 0.53
CROP_CY_H = 0.44

#: Chất lượng WebP. Đây là ảnh 96px xem ở 40px — 72 là chỗ mà mắt hết phân biệt được với 95
#: (đo: 72 → ~1,4 KB/ảnh; 95 → ~3,6 KB/ảnh, tức gấp 2,5 lần dung lượng cho cùng một ô 40px).
WEBP_QUALITY = 72


def read_curated(path: Path) -> list[str]:
    """
    Đọc `CURATED_LUTS` từ `lutLibrary.ts` — KHÔNG chép lại danh sách vào đây.

    `lutLibrary.ts` do `gen_lut_library.py` sinh ra và là nguồn chuẩn duy nhất của bản tuyển.
    Giữ một bản sao thứ hai ở script này thì đến lần đổi bản tuyển tiếp theo sẽ có LUT hiện
    trong bảng mà không có ảnh mẫu (hoặc ngược lại) — im lặng, không ai báo.
    """
    text = path.read_text(encoding="utf-8")
    m = re.search(r"export const CURATED_LUTS[^=]*=\s*\[(.*?)\];", text, re.S)
    if not m:
        raise SystemExit(f"không tìm thấy CURATED_LUTS trong {path}")
    ids = re.findall(r"'([^']+)'", m.group(1))
    if not ids:
        raise SystemExit("CURATED_LUTS rỗng — kiểm tra lại lutLibrary.ts")
    return ids


def read_all(path: Path) -> list[str]:
    """
    Đọc TOÀN BỘ 311 LUT từ `LUT_GROUPS` trong `lutLibrary.ts`, theo đúng thứ tự hiện trên màn.

    VÌ SAO CÓ HÀM NÀY. Bản tuyển 42 look là những gì hiện ra khi mở tab; bấm «Show all» thì cả
    311 look đổ xuống, và 269 ô trong đó KHÔNG có ảnh mẫu — người thợ phải bấm từng cái mới biết
    nó ra màu gì. Chính docstring của `lutThumb()` đã ghi con số 269 ấy từ lâu.

    Giá phải trả cho việc sinh hết: ảnh mẫu nặng 1,4 KB, nên 311 ảnh là ~430 KB — nhỏ hơn một
    tấm JPEG của máy ảnh. Không có lý do kỹ thuật nào để 269 ô kia phải trống.

    ĐỌC TỪ `LUT_GROUPS` chứ không quét thư mục `vendor/luts`: thư mục có thể chứa file rác hoặc
    file chưa khai, còn `LUT_GROUPS` LÀ thứ bảng chọn render ra. Sinh ảnh cho một file mà bảng
    chọn không biết tới là làm nặng thư mục mà không ai thấy.
    """
    text = path.read_text(encoding="utf-8")
    m = re.search(r"export const LUT_GROUPS[^=]*=\s*\[(.*?)\n\];", text, re.S)
    if not m:
        raise SystemExit(f"không tìm thấy LUT_GROUPS trong {path}")
    ids: list[str] = []
    for gdir, body in re.findall(r"dir:\s*'([^']+)'.*?files:\s*\[(.*?)\]", m.group(1), re.S):
        for name in re.findall(r"'([^']+)'", body):
            ids.append(f"{gdir}/{name}")
    if not ids:
        raise SystemExit("LUT_GROUPS không cho ra id nào — kiểm tra lại lutLibrary.ts")
    return ids


def slug(lut_id: str) -> str:
    """
    id (`melanin/GB LUT_Caramel`) → tên file (`melanin-gb-lut-caramel`).

    Id có dấu `/` và dấu cách nên không dùng thẳng làm tên file được. Hạ chữ thường + gom mọi
    ký tự không phải chữ-số thành một dấu `-`: ổn định trên mọi hệ tệp, và `main()` tự kiểm
    trùng nên không thể có hai LUT ghi đè lên nhau trong im lặng.

    NẤC ĐẬM/NHẠT PHẢI ĐỌC THÀNH CHỮ, KHÔNG ĐƯỢC ĐỂ BỊ NUỐT.
    83 file trong kho có đuôi `_+` · `_++` · `_-` — đó là các nấc của cùng một look
    (`fuji_160c`, `fuji_160c_+`, `fuji_160c_++`, `fuji_160c_-`). Phép gom "mọi ký tự lạ thành
    `-`" rồi cắt `-` ở hai đầu làm cả bốn ra CÙNG một tên, và ba trong bốn ảnh mẫu sẽ ghi đè
    lên nhau. Người thợ bấm bốn ô khác nhau mà thấy đúng một màu.

    Bản đầu của đợt 02/08 sinh cả kho đã dừng ngay ở đây với đúng lỗi đó — `main()` bắt được vì
    nó có sẵn phép kiểm trùng. Nếu phép kiểm ấy không có thì hỏng này đi thẳng vào giao diện mà
    không một dòng lỗi nào.
    """
    s = lut_id.lower()

    def _nac(m: re.Match) -> str:
        """`_++` → `-plus2`, `_-` → `-minus1`. Đếm dấu chứ không liệt kê từng ca: kho có nấc
        `+`, `++`, `+++` và không có gì hứa hẹn rằng ngày mai không có `++++`."""
        dau = m.group(1)
        return f"-{'plus' if dau[0] == '+' else 'minus'}{len(dau)}"

    # Nấc đứng ở CUỐI tên (`fuji_160c_++`) hoặc GIỮA tên (`fuji_fp-100c_++_alt`) — bắt cả hai.
    # Điều kiện nhận dạng là dấu `_` đứng trước và `_`-hoặc-hết-chuỗi đứng sau: nhờ vậy dấu `-`
    # trong một cái tên bình thường như `fp-100c` không bị hiểu nhầm thành nấc nhạt.
    s = re.sub(r"_([+-]+)(?=_|$)", _nac, s)
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def base_patch() -> np.ndarray:
    """Ảnh nguồn → khung mặt vuông `WORK_PX`, BGR float32 gamma 0..1 (đúng dạng `apply_cube` ăn)."""
    bgr = cv2.imread(str(SRC_IMAGE), cv2.IMREAD_COLOR)
    if bgr is None:
        raise SystemExit(f"không đọc được ảnh nguồn: {SRC_IMAGE}")
    h, w = bgr.shape[:2]
    side = int(round(CROP_SIDE_W * w))
    x0 = max(0, min(w - side, int(round(CROP_CX_W * w)) - side // 2))
    y0 = max(0, min(h - side, int(round(CROP_CY_H * h)) - side // 2))
    crop = bgr[y0:y0 + side, x0:x0 + side]
    work = cv2.resize(crop, (WORK_PX, WORK_PX), interpolation=cv2.INTER_AREA)
    return work.astype(np.float32) / 255.0


def write_webp(path: Path, work: np.ndarray) -> int:
    """`work` (float 0..1, WORK_PX) → file WebP `THUMB_PX`. Trả về số byte đã ghi."""
    small = cv2.resize(
        np.clip(work * 255.0 + 0.5, 0, 255).astype(np.uint8),
        (THUMB_PX, THUMB_PX),
        interpolation=cv2.INTER_AREA,
    )
    ok = cv2.imwrite(str(path), small, [int(cv2.IMWRITE_WEBP_QUALITY), WEBP_QUALITY])
    if not ok:
        raise SystemExit(f"cv2.imwrite thất bại: {path}")
    return path.stat().st_size


TS_HEAD = """/**
 * BẢNG TRA ẢNH MẪU LUT — SINH TỰ ĐỘNG. ĐỪNG SỬA TAY.
 *
 *     python3 app/scripts/gen_lut_thumbs.py
 *
 * Mỗi ảnh là khung mặt của `Ảnh Raw demo/demo_train_35.JPG` đã áp đúng LUT đó ở cường độ
 * {amount}, xuất WebP {px}×{px}. Xem đầu file script để biết vì sao sinh sẵn ra file và vì sao
 * cường độ ảnh mẫu KHÁC cường độ mặc định khi bấm chọn ({default_amount}).
 *
 * {count} ảnh cho {total} LUT của `LUT_GROUPS` ({pham_vi}). LUT nào không có ảnh thì `lutThumb()` trả
 * `null`, và `LutPanel` vẽ ô giữ chỗ thay vì một ảnh vỡ.
 */
"""


def main() -> int:
    t0 = time.time()
    # MẶC ĐỊNH SINH CẢ 311 LUT. Trước đây chỉ sinh cho bản tuyển 42 look, nên bấm «Show all» ra
    # 269 ô trống — người thợ phải bấm từng cái mới biết nó ra màu gì. Ảnh mẫu nặng 1,4 KB nên
    # cả kho chỉ ~430 KB; không có lý do kỹ thuật nào để 269 ô kia phải trống.
    # `--curated` giữ lại đường cũ, phòng khi cần dựng nhanh chỉ bản tuyển.
    only_curated = "--curated" in sys.argv
    ids = read_curated(LIB_TS) if only_curated else read_all(LIB_TS)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    work = base_patch()
    t_read = time.time() - t0

    # Ảnh «không LUT»: cùng khung, cùng cỡ, không qua `apply_cube`. Có nó thì hàng «Màu gốc»
    # trong panel mới so được với 42 ô kia — một cái mốc, không phải một icon.
    total_bytes = write_webp(OUT_DIR / "original.webp", work)
    rows: list[tuple[str, str]] = []
    seen: dict[str, str] = {}
    missing: list[str] = []

    for lut_id in ids:
        cube_path = VENDOR / f"{lut_id}.cube"
        cube = grading.load_cube(cube_path)
        if cube is None:
            # KHÔNG bỏ qua im lặng: `load_cube` trả `None` cho cả file thiếu lẫn file hỏng, và
            # cả hai đều có nghĩa là bảng chọn sẽ thiếu một ô. Gom lại rồi báo ở cuối.
            missing.append(lut_id)
            continue
        name = slug(lut_id)
        if name in seen:
            raise SystemExit(f"trùng tên file: {lut_id} và {seen[name]} cùng ra '{name}'")
        seen[name] = lut_id
        out = np.clip(grading.apply_cube(work, cube, THUMB_AMOUNT), 0.0, 1.0)
        total_bytes += write_webp(OUT_DIR / f"{name}.webp", out)
        rows.append((lut_id, name))

    elapsed = time.time() - t0

    body = TS_HEAD.format(
        amount=int(THUMB_AMOUNT), px=THUMB_PX, default_amount=50, count=len(rows),
        # 24/09 (HM-FC-03): từng là `total=311` gõ tay — kho lên 319 là câu đầu file nói sai. Đếm từ
        # chính `LUT_GROUPS`, và nói rõ lượt này sinh cả kho hay chỉ bản tuyển.
        total=len(read_all(LIB_TS)),
        pham_vi="chỉ bản tuyển — `--curated`" if only_curated else "cả kho",
    )
    body += "\n/** Cường độ đã nung vào ảnh mẫu. KHÔNG phải giá trị thanh trượt lúc bấm chọn. */\n"
    body += f"export const LUT_THUMB_AMOUNT = {int(THUMB_AMOUNT)};\n\n"
    body += "/** Cạnh ảnh, pixel — để `LutPanel` khai `width`/`height` và trình duyệt không phải xô bố cục. */\n"
    body += f"export const LUT_THUMB_PX = {THUMB_PX};\n\n"
    body += "/** Ảnh mẫu KHÔNG LUT — mốc so sánh cho hàng «Màu gốc». */\n"
    body += "export const LUT_THUMB_ORIGINAL = '/lut-thumbs/original.webp';\n\n"
    body += "const THUMBS: Readonly<Record<string, string>> = {\n"
    for lut_id, name in rows:
        body += f"  '{lut_id}': '{name}',\n"
    body += "};\n\n"
    body += (
        "/**\n"
        " * id LUT → đường dẫn ảnh mẫu, hoặc `null` nếu LUT đó chưa có ảnh.\n"
        " *\n"
        " * Từ 02/08 cả 311 look đều có ảnh, nên `null` gần như không còn xảy ra — NHƯNG người\n"
        " * gọi vẫn PHẢI xử lý nó. Bảng này sinh ra từ những file `.cube` ĐỌC ĐƯỢC lúc chạy\n"
        " * script; một file hỏng hay một look thêm sau mà chưa chạy lại script đều cho `null`.\n"
        " * Trả về một đường dẫn đoán mò là đổi một ô trống lấy một ô ảnh vỡ.\n"
        " */\n"
        "export function lutThumb(id: string): string | null {\n"
        "  const name = THUMBS[id];\n"
        "  return name ? `/lut-thumbs/${name}.webp` : null;\n"
        "}\n"
    )
    OUT_TS.write_text(body, encoding="utf-8")

    print(f"ảnh mẫu: {len(rows)} LUT + 1 «không LUT» → {OUT_DIR}")
    print(f"dung lượng: {total_bytes / 1024:.1f} KB tổng, {total_bytes / (len(rows) + 1):.0f} B/ảnh")
    print(f"thời gian: {elapsed:.2f} s (đọc + cắt ảnh nguồn {t_read:.2f} s)")
    print(f"bảng tra: {OUT_TS}")
    if missing:
        print(f"THIẾU {len(missing)} file .cube (bảng chọn sẽ hụt ô): {', '.join(missing)}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
