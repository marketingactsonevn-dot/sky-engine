"""
BẢN KHAI «LOẠI PHÉP / QUY TẮC TỈ LỆ» CỦA TỪNG TRƯỜNG THAM SỐ — MỘT NGUỒN SỰ THẬT (HM-RT-25).

=================================================================================================
VÌ SAO CÓ FILE NÀY
=================================================================================================
Trước HM-RT-25 câu «trường nào là phép KHÔNG GIAN, nhóm nào là màu ĐIỂM-TỚI-ĐIỂM» nằm ở ba chỗ gõ tay:
    · `lut_keo._ap`          `dataclasses.replace(p.color, brilliance=0, texture=0, clarity=0, dehaze=0)`
    · `app/src/lib/lutKeo.ts` `NHOM_MAU` (bảy nhóm) và `KHONG_GIAN` (bốn thanh)
Thêm một thanh màu KHÔNG GIAN (tông cục bộ HM-RT-07, lớp chỉnh cục bộ HM-RT-08…) mà quên một chỗ là lỗi
IM LẶNG loại «nhanh-mà-sai»: app cho cú kéo đi đường khối LUT, engine áp phép không gian lên LƯỚI 33³ (vô
nghĩa), khung kéo sai màu cho tới lúc buông. RawTherapee sống với đúng bệnh này ở quy mô lớn — bảng sự kiện
→ bitmask viết tay ~1 200 dòng (`rtengine/refreshmap.cc`, GPL-3; chỉ học mặt TRÁI, không chép gì). Luật ở
đây: KHÔNG thêm bảng tay nào nữa — khai MỘT lần trên trường, mọi thứ khác sinh ra.

=================================================================================================
KHAI Ở ĐÂU — ngay trên trường, trong `params.py`, theo lệ `tuning.K(...)`
=================================================================================================
    exposure:   float = field(default=0.0, metadata=khai(DIEM))
    brilliance: float = field(default=0.0, metadata=khai(KHONG_GIAN, TI_LE_ANH,
                                                          ban_kinh="color_brilliance_radius"))

Sinh từ đó (không ai gõ lại danh sách nào):
    · `nhom_chuoi_mau()` — nhóm của `RetouchParams` mà `color.apply` ĐỌC, suy từ CHỮ KÝ của `color.apply`
      (kiểu tham số ↔ kiểu trường). Thêm một nhóm vào chuỗi màu là nó tự vào — cả khối LUT lẫn app.
    · `chuoi_diem(p)`    — đối số cho `color.apply` với mọi trường KHÔNG-ĐIỂM đưa về MẶC ĐỊNH (`lut_keo._ap`).
    · `bang_khai()`      — bảng cho app: `app/scripts/retouch/gen-khai-loai.py` sinh `app/src/lib/khaiLoaiPhep.ts`.

=================================================================================================
HAI TỪ VỰNG
=================================================================================================
    loai    `diem`        màu ra của một pixel CHỈ phụ thuộc màu vào của CHÍNH pixel đó (và tham số) — gói
                          được vào khối LUT 3D. Phép thử: hoán vị pixel trước hay sau phép cho cùng ảnh.
            `khong_gian`  đọc láng giềng hoặc vị trí (bán kính, mặt nạ, toạ độ) — KHÔNG gói vào LUT được.
    scale   quy tắc tỉ lệ khi chạy ở khổ KHÁC khổ gốc — nền cho «xuất nhanh ở khổ đích» (RawTherapee
            `simpleprocess.cc` nhân tay từng bán kính; ở SKY thuật toán tự đo theo tỉ lệ, bản khai NÓI RA điều đó):
            `none`        không phụ thuộc cỡ ảnh — mọi phép điểm;
            `ti_le_anh`   kích thước đo theo TỈ LỆ ẢNH (bán kính = phần cạnh dài qua `color._radius`, hoặc toạ
                          độ chuẩn hoá) — tự theo cỡ; lệch duy nhất là kẹp nhân tối thiểu của thuật toán ở khổ bé;
            `ipd`         đo theo khoảng cách hai đồng tử — tự theo cỡ MẶT;
            `px`          số điểm ảnh TUYỆT ĐỐI — chạy ở khổ khác PHẢI quy đổi (chưa trường nào dùng; từ vựng
                          có sẵn để trường như thế buộc phải tự thú).
    `ban_kinh` (chỉ đi với `ti_le_anh`, tuỳ chọn): tên núm `EngineTuning` mang bán kính — gate kiểm núm có
    thật và đơn vị `×cạnh dài`.

Lời khai sai từ vựng NÉM ngay lúc import `params.py` (lỗi của người sửa bản khai phải nổ trên máy người đó,
cùng lẽ với `pipeline._duyet_khai`). Lời khai sai SỰ THẬT (khai `diem` cho phép đọc láng giềng) thì
`engine/tests/test_khai_loai.py` bắt bằng phép hoán vị pixel.

=================================================================================================
QUÊN KHAI = CHẬM, KHÔNG BAO GIỜ SAI (§K1 of `docs/BAY-RETOUCH.md`)
=================================================================================================
Trường của nhóm chuỗi màu mà KHÔNG có lời khai bị coi là `khong_gian`: `chuoi_diem` đưa nó về mặc định khi
dựng khối, app (chỉ cho qua trường khai `diem`) cho cú kéo nó đi khung nét — kèm MỘT dòng `_LOG.error` mỗi
trường. `npm run check:retouch:khai-loai` đỏ đúng tên trường.

NGOÀI PHẠM VI: `app/src/lib/draftTier.ts` phân loại NHÓM THEO TAB (kéo-sống / chờ-buông) — một sự thật
KHÁC, đừng «thống nhất» (`docs/BAY-RETOUCH.md` §I mục 11). `color_gpu.du_dieu_kien` cũng là sự thật
khác («đường GPU đã port phép này chưa» — texture/clarity là không gian mà GPU vẫn làm) và đã có máy canh
riêng (`tests/test_gpu_khai.py`, HM-RT-32).

File này KHÔNG import `params`/`color` ở mức module: `params.py` nhập `khai` từ đây nên nhập ngược là vòng.
"""
from __future__ import annotations

import dataclasses
import logging
from dataclasses import dataclass, fields, is_dataclass
from functools import lru_cache
from types import UnionType
from typing import Any, Callable, Union, get_args, get_origin, get_type_hints

_LOG = logging.getLogger(__name__)

DIEM = "diem"
KHONG_GIAN = "khong_gian"
LOAI = (DIEM, KHONG_GIAN)

KHONG_TI_LE = "none"
TI_LE_ANH = "ti_le_anh"
IPD = "ipd"
PX = "px"
SCALE = (KHONG_TI_LE, TI_LE_ANH, IPD, PX)

#: Khoá trong `field(metadata=…)` — cùng khuôn với khoá `"knob"` của `tuning.K`.
KHOA = "khai"


@dataclass(frozen=True)
class Khai:
    """Lời khai của MỘT trường. Xem hai từ vựng ở đầu file."""

    loai: str
    scale: str = KHONG_TI_LE
    ban_kinh: str = ""


def khai(loai: str, scale: str = KHONG_TI_LE, *, ban_kinh: str = "") -> dict[str, Any]:
    """`metadata=` cho `dataclasses.field`. Ném ngay nếu lời khai tự mâu thuẫn."""
    if loai not in LOAI:
        raise ValueError(f"loai {loai!r} không thuộc {LOAI}")
    if scale not in SCALE:
        raise ValueError(f"scale {scale!r} không thuộc {SCALE}")
    if loai == DIEM and scale != KHONG_TI_LE:
        raise ValueError("phép ĐIỂM không phụ thuộc cỡ ảnh — scale phải là 'none'")
    if loai == KHONG_GIAN and scale == KHONG_TI_LE:
        raise ValueError("phép KHÔNG GIAN phải khai quy tắc tỉ lệ (ti_le_anh / ipd / px)")
    if ban_kinh and scale != TI_LE_ANH:
        raise ValueError("ban_kinh chỉ đi với scale 'ti_le_anh' (núm đơn vị ×cạnh dài)")
    return {KHOA: Khai(loai, scale, ban_kinh)}


# =================================================================================================
# Đọc bản khai của một lớp
# =================================================================================================


def _lop_con(kieu: Any) -> type | None:
    """Lớp dataclass nếu `kieu` là `X`, `X | None` hoặc `list[X]` với X là dataclass; ngược lại None."""
    if isinstance(kieu, type) and is_dataclass(kieu):
        return kieu
    goc = get_origin(kieu)
    if goc in (Union, UnionType, list):
        con = [a for a in get_args(kieu) if a is not type(None)]
        if len(con) == 1:
            return _lop_con(con[0])
    return None


def _mac_dinh(f: dataclasses.Field) -> Callable[[], Any]:
    """Hàm trả GIÁ TRỊ MẶC ĐỊNH MỚI của trường (default_factory gọi lại mỗi lần — không chia sẻ list)."""
    if f.default is not dataclasses.MISSING:
        v = f.default
        return lambda: v
    if f.default_factory is not dataclasses.MISSING:
        return f.default_factory
    raise TypeError(f"trường {f.name} không có mặc định — không đưa về «tắt» được")


@lru_cache(maxsize=None)
def _truong(lop: type) -> tuple[tuple[str, Khai | None, type | None, Callable[[], Any]], ...]:
    """(tên, lời khai, lớp con nếu là nhóm lồng, hàm mặc định) — theo thứ tự `fields()`."""
    goi_y = get_type_hints(lop)
    return tuple((f.name, f.metadata.get(KHOA), _lop_con(goi_y.get(f.name)), _mac_dinh(f))
                 for f in fields(lop))


def chua_khai(lop: type, tien_to: str = "") -> list[str]:
    """Đường dẫn chấm của mọi trường LÁ chưa có lời khai (nhóm lồng đi đệ quy vào lớp con)."""
    ra: list[str] = []
    for ten, kh, con, _ in _truong(lop):
        if con is not None:
            ra += chua_khai(con, f"{tien_to}{ten}.")
        elif kh is None:
            ra.append(f"{tien_to}{ten}")
    return ra


def la_khai(lop: type, tien_to: str = "") -> dict[str, Khai]:
    """Mọi lời khai LÁ của `lop`, khoá là đường dẫn chấm (`red.hue`)."""
    ra: dict[str, Khai] = {}
    for ten, kh, con, _ in _truong(lop):
        if con is not None:
            ra.update(la_khai(con, f"{tien_to}{ten}."))
        elif kh is not None:
            ra[f"{tien_to}{ten}"] = kh
    return ra


@lru_cache(maxsize=None)
def loai_cap_1(lop: type) -> tuple[tuple[str, str], ...]:
    """(tên trường cấp 1, loai) — nhóm lồng là `diem` khi MỌI lá của nó `diem`; chưa khai ⇒ `khong_gian`."""
    ra = []
    for ten, kh, con, _ in _truong(lop):
        if con is not None:
            la = la_khai(con)
            diem = not chua_khai(con) and all(k.loai == DIEM for k in la.values())
        else:
            diem = kh is not None and kh.loai == DIEM
        ra.append((ten, DIEM if diem else KHONG_GIAN))
    return tuple(ra)


# =================================================================================================
# Chuỗi màu — suy từ CHỮ KÝ `color.apply`
# =================================================================================================


@lru_cache(maxsize=1)
def nhom_chuoi_mau() -> tuple[tuple[str, str], ...]:
    """
    ((tên tham số của `color.apply`, tên nhóm `RetouchParams`), …) theo thứ tự chữ ký.

    Tham số nào của `color.apply` mang kiểu là kiểu của một nhóm `RetouchParams` thì nhóm ấy thuộc chuỗi màu
    — đó CHÍNH là định nghĩa của «chuỗi màu mà khối LUT dựng lại được». Tham số kiểu khác (tuning, memo…)
    không khớp nhóm nào nên tự rơi ra. Hai nhóm cùng một kiểu ⇒ NÉM (không đoán được nhóm nào).
    """
    from . import color
    from .params import RetouchParams

    theo_kieu: dict[type, list[str]] = {}
    for ten, kieu in get_type_hints(RetouchParams).items():
        if isinstance(kieu, type) and is_dataclass(kieu):
            theo_kieu.setdefault(kieu, []).append(ten)
    ra: list[tuple[str, str]] = []
    for tham_so, kieu in get_type_hints(color.apply).items():
        lop = _lop_con(kieu)
        if lop is None or lop not in theo_kieu:
            continue
        if len(theo_kieu[lop]) != 1:
            raise TypeError(f"{lop.__name__} là kiểu của {theo_kieu[lop]} — không suy được nhóm của `{tham_so}`")
        ra.append((tham_so, theo_kieu[lop][0]))
    return tuple(ra)


@lru_cache(maxsize=None)
def _ke_hoach_tat(lop: type) -> tuple[tuple[tuple[str, Callable[[], Any]], ...], tuple[str, ...]]:
    """(trường lá phải về mặc định, trường lồng phải đi đệ quy) — tính một lần cho mỗi lớp."""
    ve, long = [], []
    for ten, kh, con, md in _truong(lop):
        if con is not None:
            if any(k.loai != DIEM for k in la_khai(con).values()) or chua_khai(con):
                long.append(ten)
        elif kh is None or kh.loai != DIEM:
            if kh is None:
                _bao_chua_khai(lop, ten)
            ve.append((ten, md))
    return tuple(ve), tuple(long)


def _bao_chua_khai(lop: type, ten: str) -> None:
    """Một dòng lỗi mỗi trường (gọi trong `_ke_hoach_tat` — đã lru_cache nên không lặp)."""
    _LOG.error("khai_loai: %s.%s CHƯA KHAI loại phép — coi là không gian (chậm, không sai). "
               "Khai `metadata=khai(...)` trong params.py; gate check:retouch:khai-loai.", lop.__name__, ten)


def _tat(obj: Any) -> Any:
    """Bản sao `obj` với mọi trường KHÔNG-ĐIỂM về mặc định. Không có gì phải tắt ⇒ trả CHÍNH `obj`."""
    if obj is None or not is_dataclass(obj):
        return obj
    ve, long = _ke_hoach_tat(type(obj))
    if not ve and not long:
        return obj
    doi: dict[str, Any] = {ten: md() for ten, md in ve}
    for ten in long:
        v = getattr(obj, ten)
        doi[ten] = [_tat(x) for x in v] if isinstance(v, list) else _tat(v)
    return dataclasses.replace(obj, **doi)


def chuoi_diem(p: Any) -> dict[str, Any]:
    """
    Đối số TỪ KHOÁ cho `color.apply` (kể cả `p`) dựng từ công thức `p: RetouchParams`, với mọi trường
    không-điểm về mặc định: `color.apply(anh, t=t, **chuoi_diem(p))`.

    Trùng bit với `lut_keo._ap` cũ (tắt tay bốn thanh về 0,0): cả bốn đều khai `khong_gian`, mặc định 0,0 —
    đo trên 50 công thức ở `tests/test_khai_loai.py`.
    """
    return {tham_so: _tat(getattr(p, nhom)) for tham_so, nhom in nhom_chuoi_mau()}


def bang_khai() -> dict[str, dict[str, str]]:
    """{nhóm chuỗi màu: {trường cấp 1: loai}} — đúng thứ app cần, theo thứ tự chữ ký / thứ tự trường."""
    from .params import RetouchParams

    hints = get_type_hints(RetouchParams)
    return {nhom: dict(loai_cap_1(hints[nhom])) for _, nhom in nhom_chuoi_mau()}
