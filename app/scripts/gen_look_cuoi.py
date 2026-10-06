#!/usr/bin/env python3
"""
NƯỚNG 8 LOOK «CƯỚI & CHÂN DUNG» THÀNH `.cube` — BẰNG CHÍNH CHUỖI MÀU CỦA ENGINE RETOUCH.

    engine/.venv/bin/python -u app/scripts/gen_look_cuoi.py          # ghi vendor/luts/sky-cuoi/*.cube
    engine/.venv/bin/python -u app/scripts/gen_look_cuoi.py --sha    # chỉ in sha256, không ghi gì

Gate canh file này: `npm run check:lut:cuoi` (`app/scripts/check-look-cuoi.py`).

=================================================================================================
MỘT LOOK = MỘT CÔNG THỨC RETOUCH, KHÔNG PHẢI MỘT BỘ TOÁN THỨ HAI (HM-FC-03 + HM-RT-27)
=================================================================================================
Mỗi look dưới đây là một mảnh JSON ĐÚNG DẠNG preset Retouch (`RetouchParams.from_dict`): nhóm
`color` · `curve` · `levels` · `hsl` · `selective` · `grading` · `calibration`. Script dựng lưới
đồng nhất N³ (đỏ chạy nhanh nhất, như file `.cube` đòi), cho nó đi qua `color.apply` — ĐÚNG hàm mà
`/preview` và `/export` của Retouch gọi (`pipeline._portrait`) — rồi ghi kết quả ra `.cube`. Nên:

  · Tab LUT của Retouch và bảng màu clip của Fast Cut dùng CÙNG một file, qua hai đường tra đã đo
    (`grading.apply_cube` ba tuyến tính · `lut3d` tứ diện của ffmpeg);
  · ai muốn «mở» một look ra chỉnh tiếp thì chép mảnh công thức vào các thanh Color/Curves/HSL/
    Grading của Retouch là ra cùng một ảnh (sai khác chỉ là nội suy lưới, đo ở gate).

Không có một dòng toán màu nào trong file này — chỉ có tham số. Thiếu phép gì thì phải thêm vào
ENGINE (nơi preset Retouch cũng dùng được), không thêm vào đây.

=================================================================================================
CHỈ PHÉP «THEO TỪNG ĐIỂM ẢNH» MỚI NƯỚNG ĐƯỢC — VÀ MÁY CHẶN, KHÔNG PHẢI LỜI HỨA
=================================================================================================
Một `.cube` chỉ biết «màu vào → màu ra». Phép nào đọc HÀNG XÓM (Brilliance: guided filter bán kính
20% cạnh; Texture/Clarity: unsharp; Dehaze: kênh tối cục bộ) mà đem nướng lên lưới thì nó đọc các
điểm lưới bên cạnh như thể chúng là ảnh — ra một bảng sai mà không ai báo. Bốn trường ấy nằm trong
`TRUONG_KHONG_GIAN` và `dung_params()` từ chối công thức nào chạm chúng. Nhóm ngoài danh sách
`NHOM_DUOC_PHEP` (mịn da, makeup, vignette, grain…) cũng bị từ chối: chúng cần mặt, cần toạ độ.
Gate còn thử thêm một lớp: xáo trộn thứ tự điểm lưới rồi nướng lại — phép theo-điểm-ảnh cho CÙNG
kết quả, phép không gian thì lệch (đối chứng dương: một công thức Clarity cố ý phải bị bắt).

THANH «LUMINANCE» CỦA HSL CŨNG BỊ CHẶN — ĐO RA, KHÔNG SUY RA (24/09). Nó nhân kênh V theo trọng số
dải sắc, mà sát trục xám thì sắc KHÔNG xác định: trong một ô lưới 33³ (8 mức mỗi trục) quanh trục xám,
sắc độ quay trọn 360°, nên hệ số sáng nhảy giữa «dải cam» và «không dải nào» trong cùng một ô. Nướng
`orange.luminance = +14` rồi tra lại trên phông xám/be của ảnh chân dung thật: 40,0–44,1 dB, lệch tới
10 mức u8 trên 10–24% điểm ảnh — và lên 65³ vẫn chỉ 48,2 dB. Hue/Saturation của HSL thì không sao
(54,7–61,6 dB ở 33³: chúng nhân theo độ rực, ô sát trục xám có độ rực ≈ 0). Muốn làm sáng da thì dùng
thanh mượt theo ĐỘ SÁNG (`curve.para_lights`, bánh xe Grading `lum`) — tám look dưới đây làm vậy.

`from_dict` BỎ IM LẶNG khoá lạ (luật mở preset cũ). Ở đây đó là bẫy: gõ nhầm `temprature` là look
lặng lẽ mất một thanh. Nên `dung_params()` đi lại từng khoá của công thức và đòi nó CÓ THẬT trong
cây dataclass — sai một chữ là script dừng.

=================================================================================================
GU THAM KHẢO CONCAT (AGPL-3.0) — CHỈ GU, KHÔNG MÃ
=================================================================================================
Tám look lấy HƯỚNG từ các gói look của Concat (`Concat/src/crates/concat-effects/packages/concat.*`
— fair · clean · peach · ivory · milk · golden-hour · vintage · film · fresh · silver). Không chép
dòng mã nào, không port công thức WGSL: mỗi look được dựng lại bằng thanh trượt CỦA SKY (đơn vị,
đường phản hồi, mặt nạ vùng tông của SKY), rồi chỉnh theo số đo sắc da ở `check-look-cuoi.py`. Phần
KHÔNG GIAN của các gói ấy (làm mềm da của peach, halation của film/soft-light, hạt, vignette) bỏ hẳn —
nó không sống được trong một `.cube`. Ghi nguồn: `vendor/luts/sky-cuoi/GHI-NGUON.md`.

=================================================================================================
33³, CÓ SỐ ĐO
=================================================================================================
`CO_LUOI = 33` — cỡ chuẩn nghề (Resolve/Premiere). Gate đo đường tra `.cube` so với gọi thẳng
`color.apply` trên ảnh thật, cả hai đường của app; ngưỡng ≥ 50 dB (đặc tả C9: «< 50 dB thì nâng 65³»).
Số đo nằm trong `vendor/luts/sky-cuoi/GHI-NGUON.md`.

`.cube` nằm ngoài git (`.gitignore` §vendor) — y như 311 file kia. Nguồn sự thật là BẢNG `LOOKS`
dưới đây; file trên đĩa là sản phẩm, dựng lại được từng byte (gate so sha256 với một lượt nướng mới).
"""
from __future__ import annotations

import dataclasses
import hashlib
import json
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

#: Gốc repo, suy từ vị trí của chính script (app/scripts/x.py → lên hai bậc).
ROOT = Path(__file__).resolve().parents[2]
VENDOR = ROOT / "vendor" / "luts"
#: Thư mục pack — cũng là `dir` của nhóm trong `gen_lut_library.py` và tiền tố id LUT (`sky-cuoi/…`).
PACK_DIR = "sky-cuoi"
PACK = VENDOR / PACK_DIR

# `retouch` import tương đối bên trong (`from . import core`) ⇒ nạp NHƯ MỘT PACKAGE từ `engine/`.
sys.path.insert(0, str(ROOT / "engine"))
from retouch import color  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402
from retouch.tuning import DEFAULT  # noqa: E402

#: Cạnh lưới. Xem khối «33³, CÓ SỐ ĐO» đầu file.
CO_LUOI = 33

#: Nhóm công thức được phép — đúng sáu nhóm `pipeline._portrait` truyền cho `color.apply`, cộng `color`.
NHOM_DUOC_PHEP = ("color", "levels", "curve", "hsl", "selective", "grading", "calibration")

#: Bốn thanh của nhóm `color` ĐỌC HÀNG XÓM — nướng lên lưới là ra bảng sai (xem đầu file).
TRUONG_KHONG_GIAN = ("brilliance", "texture", "clarity", "dehaze")


@dataclass(frozen=True)
class Look:
    #: Tên file (không đuôi) — cũng là nhãn hiện trên màn qua `lutLabel()` (tên riêng, không dịch).
    ten: str
    #: Tên Việt Boss đặt (lệnh 24/09) — chỉ để ghi nguồn/đọc bảng, không hiện trên màn.
    vi: str
    #: Gói Concat đã tham khảo GU — ghi vào `GHI-NGUON.md`, không phải nguồn mã.
    gu: str
    #: Mảnh preset Retouch. Chỉ các nhóm trong `NHOM_DUOC_PHEP`.
    cong_thuc: dict


def _banh(hue: float, sat: float, lum: float = 0.0) -> dict:
    """Một bánh xe Color Grading — viết gọn cho bảng dưới."""
    return {"hue": hue, "sat": sat, "lum": lum}


# ── TÁM LOOK ─────────────────────────────────────────────────────────────────────────────────────
# Đơn vị là đơn vị THANH TRƯỢT của Retouch (±100, trừ `exposure` tính bằng EV; điểm Curves 0..1;
# bánh xe Grading: hue 0..360 · sat 0..100). HSL ±100 = ±30° sắc (`tonecurve._HUE_MAX_DEG`).
# `highlights` DƯƠNG = KÉO vùng sáng XUỐNG — đo trên chính engine 24/09 (+40: 239,7 → 227,1), dù
# docstring `color.highlights_shadows` viết ngược; bảng dưới theo SỐ ĐO, và thanh Highlights của tab
# Color gửi thẳng số này nên chép công thức sang thanh trượt vẫn ra cùng ảnh.
# Mỗi look nhắm để 100% (mặc định của Fast Cut) còn trang nhã, 50% (mặc định tab LUT Retouch) vẫn
# thấy được: thanh cường độ của cả hai workspace lo phần «mạnh/nhẹ».
LOOKS: tuple[Look, ...] = (
    Look(
        ten="Clean Korean", vi="Trong trẻo Hàn", gu="concat.clean · concat.fair",
        cong_thuc={
            # Sáng thoáng, tương phản mềm, trắng sạch hơi lạnh; da sáng lên, đỏ trên da dịu đi.
            # Không kéo `whites`: váy cưới trắng là chỗ mất chi tiết đầu tiên (trục xám đo ở gate C).
            "color": {"exposure": 0.12, "contrast": -12, "highlights": 12, "shadows": 22,
                      "temperature": -4, "vibrance": 10, "saturation": -6},
            "curve": {"para_lights": 10},
            "hsl": {"red": {"saturation": -10}, "orange": {"saturation": -10}},
            "grading": {"highlights": _banh(205, 5), "midtones": _banh(350, 3)},
        },
    ),
    Look(
        ten="Warm Vintage", vi="Ấm vintage", gu="concat.vintage",
        cong_thuc={
            # Đen nâng + trắng hạ (matte hai đầu), màu phai, lục ngả vàng, trung gian ấm hổ phách.
            "color": {"contrast": -10, "saturation": -18, "temperature": 10},
            "curve": {"rgb": [0.0, 0.06, 0.25, 0.265, 0.75, 0.74, 1.0, 0.94]},
            "hsl": {"green": {"hue": -45, "saturation": -20},
                    "yellow": {"saturation": -10}},
            "grading": {"midtones": _banh(35, 16), "shadows": _banh(28, 8)},
        },
    ),
    Look(
        ten="Portrait Film", vi="Phim", gu="concat.film",
        cong_thuc={
            # Chân và vai phim (nén hai đầu, không cắt), chút matte, trung gian ấm, vùng tối hơi lạnh.
            "color": {"saturation": -8, "vibrance": 8},
            "curve": {"rgb": [0.0, 0.03, 0.15, 0.125, 0.5, 0.5, 0.85, 0.875, 1.0, 0.97]},
            "hsl": {"orange": {"saturation": -6}},
            "grading": {"midtones": _banh(38, 11), "shadows": _banh(200, 8)},
        },
    ),
    Look(
        ten="Ivory Milk", vi="Ngà sữa", gu="concat.ivory · concat.milk",
        cong_thuc={
            # Trung gian nâng, matte cao, màu rút bớt; vùng sáng kem, trung gian ánh vàng nhẹ.
            "color": {"saturation": -18, "temperature": 4},
            "curve": {"rgb": [0.0, 0.08, 0.5, 0.56, 1.0, 0.97]},
            "grading": {"highlights": _banh(45, 14), "midtones": _banh(40, 7)},
        },
    ),
    Look(
        ten="Peach Blush", vi="Hồng đào", gu="concat.peach · concat.rosy",
        cong_thuc={
            # Da xoay vài độ về phía đào và sáng lên, matte nhẹ, tương phản dịu, vùng sáng ấm hồng.
            "color": {"contrast": -10, "tint": 6},
            "curve": {"rgb": [0.0, 0.04, 1.0, 1.0], "para_lights": 8},
            "hsl": {"orange": {"hue": -10, "saturation": 6}},
            "grading": {"highlights": _banh(22, 12), "midtones": _banh(8, 5)},
        },
    ),
    Look(
        ten="Golden Hour", vi="Nắng vàng", gu="concat.golden-hour",
        cong_thuc={
            # Cân về ánh nắng chiều mà không tối đi, vùng sáng vàng hổ phách, vùng tối hồng nhẹ.
            "color": {"temperature": 22, "tint": 4, "vibrance": 8},
            "curve": {"rgb": [0.0, 0.03, 1.0, 1.0]},
            "grading": {"highlights": _banh(40, 20), "shadows": _banh(330, 6)},
        },
    ),
    Look(
        ten="Cool Mint", vi="Xanh mát", gu="concat.fresh · concat.cool",
        cong_thuc={
            # Mát và tươi: trắng ánh bạc hà, vibrance thay vì saturation để da không ngả cam.
            "color": {"temperature": -14, "tint": -3, "exposure": 0.05, "highlights": 12,
                      "shadows": 10, "vibrance": 16},
            "curve": {"para_lights": 6},
            "hsl": {"orange": {"saturation": -6}, "aqua": {"saturation": 10}, "blue": {"saturation": 8}},
            "grading": {"highlights": _banh(165, 9)},
        },
    ),
    Look(
        ten="Soft Mono", vi="Đen trắng mềm", gu="concat.silver · concat.black-white",
        cong_thuc={
            # Độ sáng Rec.709 tuyến tính (saturation −100 của Retouch), đen nâng, trắng hạ, chút ấm bạc.
            "color": {"saturation": -100, "contrast": -8},
            "curve": {"rgb": [0.0, 0.05, 0.5, 0.52, 1.0, 0.96]},
            "grading": {"master": _banh(35, 2)},
        },
    ),
)


def _di_khoa(data: Any, lop: Any, duong: str, loi: list[str]) -> None:
    """Đòi mọi khoá của `data` có thật trong dataclass `lop` — `from_dict` thì bỏ im lặng."""
    if not isinstance(data, dict):
        return
    ten_truong = {f.name: f for f in dataclasses.fields(lop)}
    for k, v in data.items():
        if k not in ten_truong:
            loi.append(f"{duong}.{k}: không có trường này trong {type(lop).__name__}")
            continue
        con = getattr(lop, k)
        if dataclasses.is_dataclass(con):
            _di_khoa(v, con, f"{duong}.{k}", loi)


def dung_params(cong_thuc: dict) -> RetouchParams:
    """
    Công thức → `RetouchParams`, sau ba cửa chặn (xem khối «CHỈ PHÉP THEO TỪNG ĐIỂM ẢNH»):
    nhóm lạ · khoá gõ nhầm · thanh đọc hàng xóm. Ném `ValueError` kèm đủ lý do — không nướng dở.
    """
    loi: list[str] = []
    for nhom in cong_thuc:
        if nhom not in NHOM_DUOC_PHEP:
            loi.append(f"nhóm «{nhom}» không nướng được thành .cube (chỉ: {', '.join(NHOM_DUOC_PHEP)})")
    p = RetouchParams.from_dict(cong_thuc)
    _di_khoa(cong_thuc, p, "cong_thuc", loi)
    for ten in TRUONG_KHONG_GIAN:
        if getattr(p.color, ten) != 0:
            loi.append(f"color.{ten} = {getattr(p.color, ten)} — thanh này đọc hàng xóm, không sống trong .cube")
    for dai in ("red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta"):
        if getattr(p.hsl, dai).luminance != 0:
            loi.append(f"hsl.{dai}.luminance — không nướng trung thực được quanh trục xám (xem đầu file)")
    if p.color.lut_path:
        loi.append("color.lut_path — look không được xếp chồng một LUT khác")
    if loi:
        raise ValueError("công thức hỏng:\n  " + "\n  ".join(loi))
    return p


def ap_mau(bgr: np.ndarray, p: RetouchParams) -> np.ndarray:
    """
    ĐÚNG lời gọi `color.apply` của `pipeline._portrait` (sáu nhóm, tuning mặc định, CPU).
    Ảnh BGR float32 gamma 0..1 → cùng dạng, đã kẹp.
    """
    out = color.apply(bgr, p.color, DEFAULT, levels=p.levels, curve=p.curve, hsl=p.hsl,
                      selective=p.selective, grade=p.grading, calibration=p.calibration)
    return np.clip(out, 0.0, 1.0).astype(np.float32)


def luoi_dong_nhat(n: int) -> np.ndarray:
    """
    Lưới đồng nhất n³ dạng ẢNH BGR (n·n hàng × n cột), theo thứ tự dòng của `.cube`: ĐỎ chạy nhanh
    nhất, rồi lục, rồi lam. Trải ra `reshape(-1, 3)` là đúng thứ tự ghi file.
    """
    v = np.linspace(0.0, 1.0, n, dtype=np.float32)
    b, g, r = np.meshgrid(v, v, v, indexing="ij")          # trục 0 = lam (chậm nhất), trục 2 = đỏ
    return np.stack([b, g, r], axis=-1).reshape(n * n, n, 3)


def nuong(p: RetouchParams, n: int = CO_LUOI) -> np.ndarray:
    """Công thức → mảng (n³, 3) RGB theo thứ tự dòng `.cube`."""
    out = ap_mau(luoi_dong_nhat(n), p)
    return out.reshape(-1, 3)[:, ::-1]                      # BGR → RGB cho file


def van_ban_cube(look: Look, rgb: np.ndarray, n: int = CO_LUOI) -> str:
    """Văn bản `.cube`. Sáu chữ số thập phân: sai số 5e-7, dưới 1/255 bốn nghìn lần."""
    cong_thuc = json.dumps(look.cong_thuc, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    dau = [
        f'TITLE "SKY {look.ten}"',
        f"# SKY Engine — look «{look.vi}», nhóm Cưới & Chân dung (vendor/luts/{PACK_DIR}).",
        "# Nướng bằng chuỗi màu engine Retouch (color.apply) — app/scripts/gen_look_cuoi.py.",
        f"# Gu tham khảo: Concat (AGPL-3.0) {look.gu} — chỉ gu, không chép mã.",
        f"# Công thức: {cong_thuc}",
        f"LUT_3D_SIZE {n}",
        "DOMAIN_MIN 0.0 0.0 0.0",
        "DOMAIN_MAX 1.0 1.0 1.0",
    ]
    than = "\n".join(f"{r:.6f} {g:.6f} {b:.6f}" for r, g, b in rgb.astype(np.float64))
    return "\n".join(dau) + "\n" + than + "\n"


def cube_cua(look: Look, n: int = CO_LUOI) -> str:
    return van_ban_cube(look, nuong(dung_params(look.cong_thuc), n), n)


def main() -> int:
    chi_sha = "--sha" in sys.argv
    ten_da_co: set[str] = set()
    for look in LOOKS:
        if look.ten in ten_da_co:
            raise SystemExit(f"hai look trùng tên file: {look.ten}")
        ten_da_co.add(look.ten)

    if not chi_sha:
        PACK.mkdir(parents=True, exist_ok=True)
    for look in LOOKS:
        van = cube_cua(look)
        sha = hashlib.sha256(van.encode("utf-8")).hexdigest()
        if not chi_sha:
            (PACK / f"{look.ten}.cube").write_text(van, encoding="utf-8")
        print(f"{sha[:16]}  {len(van.encode('utf-8')) / 1024:7.1f} KB  {PACK_DIR}/{look.ten}.cube  ({look.vi})")
    if not chi_sha:
        # File .cube lạ trong pack (look đã đổi tên/gỡ) — báo chứ không tự xoá: xoá là việc của người.
        la = sorted(p.name for p in PACK.glob("*.cube") if p.stem not in ten_da_co)
        if la:
            print(f"CẢNH BÁO — {len(la)} file .cube trong {PACK_DIR}/ không còn trong LOOKS: {', '.join(la)}")
            return 1
    print(f"{len(LOOKS)} look · lưới {CO_LUOI}³" + ("" if chi_sha else f" → {PACK}"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
