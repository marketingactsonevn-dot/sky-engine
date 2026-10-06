"""
NGÂN SÁCH HIỆU NĂNG TRONG MÃ — ENGINE (HM-KT-11, 24/09/2026). Chạy qua `profile_drag.py --check`.

    engine/.venv/bin/python -u bench/profile_drag.py --ngansach        # in bảng, luôn thoát 0
    engine/.venv/bin/python -u bench/profile_drag.py --check           # vượt ngân sách ⇒ thoát 1
    npm run do:ngansach                                                  # (từ app/) = dòng trên
    … --check --chi preview.da,dem.da20   · --khong-xuat   · --bo-kiem-tai   · --de-xuat

=================================================================================================
VÌ SAO CÓ FILE NÀY — SỐ NẰM TRONG CHÚ THÍCH THÌ LỆCH MÀ KHÔNG AI BIẾT
=================================================================================================
Trước hôm nay, «một khung kéo Da tốn bao nhiêu» chỉ nằm trong CHÚ THÍCH: đầu `usePreviewScheduler.ts`
(identity 21–23 · skin 56–80 · reshape 273–313 ms, đo 29/07) và sổ nợ N73 (Skin 50,07 · Reshape
60,75 ms, đo 22/09). Hai nguồn đã lệch nhau gấp 4 lần ở Reshape — và không máy nào kêu. Bàn đo có sẵn
(`profile_drag.py`, `chay-do-hieusuat.mjs`) chỉ IN số; một bản cài chậm đi 2–3 lần vẫn đi qua mọi cổng.

Ý học từ bàn đo hiệu năng của repo Concat (AGPL-3 — CHỈ HỌC Ý, không chép dòng nào): mỗi thứ Boss phải
chờ là MỘT kịch bản trên dữ liệu cố định, mang MỘT ngân sách «tối đa» (thời gian, số lần) hoặc «tối
thiểu» (tốc độ); `--check` gặp một dòng vượt ngân sách thì thoát 1; và vặn một núm thì số lần làm lại
việc nặng (ở đó là giải mã khung, ở đây là đọc ảnh · dò mặt · dựng MaskCache · dựng phiên) phải bằng 0.

=================================================================================================
BA LOẠI DÒNG, BA LOẠI ĐỘ TIN
=================================================================================================
  preview.*   thời gian MỘT khung kéo qua ĐÚNG đường `/preview` (`pipeline.render_preview` — phiên,
              ô đệm K=1, JPEG; thiếu mỗi HTTP loopback 2–5 ms), proxy 1600 của ảnh 44,8 MP, TRUNG VỊ
              `LAN` khung kéo sau một khung chốt + một khung kéo khởi động. Kéo = mỗi khung đổi giá trị
              đúng MỘT thanh (ô K=1 trượt đúng chỗ như tay người kéo).
  xuat.45mp   một lần `render_file` khổ gốc (45 MP) với công thức «thật» của `profile_drag.realistic()`.
  dem.*       SỐ LỜI GỌI việc nặng trong 19 khung kéo SAU khung đầu — phải = 0. Không phụ thuộc đồng hồ
              hay tải máy (BAY §O.1: «đo ổn định bằng ĐẾM VIỆC») ⇒ luôn chấm, kể cả khi máy bận; phép
              thử tất định của cùng bộ đếm ở `tests/test_ngan_sach.py` (`check:ngansach`, cổng cha chạy).

Thời gian thì phụ thuộc máy ⇒ MÁY BẬN (load 1 phút > `TAI_MOI_LOI` × số lõi) ⇒ các dòng thời gian in
`⊘ BỎ QUA MỘT PHẦN` và KHÔNG chấm (BAY §O.4: nghi chậm thì kiểm tải trước). `--bo-kiem-tai` ép chấm —
chỉ dùng cho đối chứng dương hoặc khi Boss muốn số lúc máy bận, và số in kèm nhãn «máy bận».

NGÂN SÁCH = `HE_SO` (2,5) × CƠ SỞ; cơ sở là trung vị đo trên MÁY CHUẨN (máy Boss dùng hằng ngày — quyết
định §32d của đợt «Học từ mã mở»), ghi trong `DIEU_KIEN_DO`. 2,5× để máy chuẩn lúc hơi bận vẫn qua mà
hồi quy 2–3 lần thì đỏ. Luôn in SỐ THẬT cạnh ngân sách — một dấu ✓ không kèm số là «đồng hồ chờ».
`--de-xuat` in thêm cột «cơ sở mới = trung vị vừa đo» để đặt lại bảng khi máy rảnh (sửa tay `BANG`).

ĐỐI CHỨNG DƯƠNG (luật «mọi phép đo phải có đối chứng dương»):
  · trễ chèn:   `SKY_NGANSACH_TRE_MS=200` (+ tuỳ chọn `SKY_NGANSACH_TRE_BUOC=<module>.<hàm>`, mặc định
                `freqsep.smooth_skin`) bọc đúng một bước của chuỗi Da bằng `time.sleep` ⇒ `preview.da` và
                `preview.da.tuongtac` phải ĐỎ. Chèn ở tầng bàn đo, engine không đổi một byte.
  · tắt memo:   `SKY_NGANSACH_TAT_MEMO=1` vứt phiên + sổ dò mặt trước MỖI khung (như thể `session_for` /
                `faces_at` mất trí nhớ) ⇒ mọi dòng `dem.*` phải ĐỎ.
"""

from __future__ import annotations

import copy
import dataclasses
import functools
import os
import shutil
import statistics
import sys
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Callable, Iterator

_ENGINE = Path(__file__).resolve().parent.parent
if str(_ENGINE) not in sys.path:
    sys.path.insert(0, str(_ENGINE))

#: Ảnh cố định của mọi kịch bản — cùng tấm với `tests/test_preview_stage_memo.py` (44,8 MP, có mặt).
ANH = _ENGINE.parent / "Demo" / "Ảnh Raw demo" / "BCPP_03062026_L3_8.JPG"
KHO_NET = 1600
#: Khổ KHUNG TƯƠNG TÁC mà app xin cho khổ nét 1600 — `khoTuongTac(1600, 0.62)` ở `app/src/lib/draftTier.ts`
#: (max(720, round(1600·0,62/2)·2) = 992, cộng bit chẵn-lẻ 0). Đổi tỉ lệ ở đó thì sửa ở đây.
KHO_TAM = 992
LAN = 5
BUOC_DEM = 20
HE_SO = 2.5
#: Máy bận = load 1 phút > nửa số lõi. Máy chuẩn 18 lõi ⇒ ngưỡng 9.
TAI_MOI_LOI = 0.5


# =================================================================================================
# 1. BẢNG — một nguồn sự thật cho mọi ngân sách engine
# =================================================================================================

@dataclasses.dataclass(frozen=True)
class NganSach:
    """Một dòng: `toi_da` (thời gian, số lần — phải ≤ trần) hoặc `toi_thieu` (tốc độ — phải ≥ sàn)."""
    kieu: str
    co_so: float
    don_vi: str
    viec: str

    @property
    def muc(self) -> float:
        """Trần (tối đa) hoặc sàn (tối thiểu) = `HE_SO` × cơ sở / cơ sở ÷ `HE_SO`."""
        return self.co_so * HE_SO if self.kieu == "toi_da" else self.co_so / HE_SO

    def dat(self, gia_tri: float) -> bool:
        return gia_tri <= self.muc if self.kieu == "toi_da" else gia_tri >= self.muc


#: Điều kiện đo của CƠ SỞ — in ở đầu mỗi lượt để số hôm nay so được với số hôm đặt bảng.
DIEU_KIEN_DO = ("Apple M5 Max 18 lõi · 128 GB · macOS 27.0 · 24/09/2026 · công thức hiện hành "
                "(`PIPELINE_VERSION_CURRENT` = 6) · BCPP_03062026_L3_8.JPG 8192×5464 · cơ sở = trung vị THẤP "
                "NHẤT của 3 lượt liền, load 1 phút 60 / 21 / 29 (12 làn đang biên dịch ⇒ MÁY BẬN, cơ sở LỆCH "
                "CAO) — đặt lại bằng `--de-xuat` khi máy rảnh")

#: Trung vị ba lượt đặt bảng (24/09, load 60 · 21 · 29) — cơ sở lấy số THẤP NHẤT: lượt ít bị tranh CPU nhất
#: là lượt gần giá thật nhất (cùng lẽ «MIN chứ không trung bình» của `_agg` trong `profile_drag.py`); số
#: cao là tải, không phải mã. Ghi đủ để người đặt lại bảng thấy dao động mà bảng đang nuốt.
#:   identity 36,6 · 35,3 · 80,8   màu 117,1 · 66,6 · 142,9   nếp 115,5 · 67,8 · 78,0   da 196,0 · 96,7 · 98,9
#:   mụn 290,2 · 166,1 · 214,9   bóp mặt 201,6 · 174,2 · 225,0   bảy nhóm 1 058,8 · 852,6 · 1 017,7
#:   da tạm 78,9 · 39,4 · 38,8   bóp mặt tạm 171,0 · 111,9 · 101,8   xuất 45 MP 139 337 · 77 920 · 80 720
BANG: dict[str, NganSach] = {
    # ── khung kéo qua `/preview` (trung vị 5 khung), khổ nét 1600 ───────────────────────────────
    "preview.identity": NganSach("toi_da", 35.3, "ms", "khung không chỉnh gì (bỏ ô K=1) — sàn của mọi khung"),
    "preview.mau": NganSach("toi_da", 66.6, "ms", "kéo Exposure"),
    "preview.nep": NganSach("toi_da", 67.8, "ms", "kéo Nếp trán (LaMa nền còn treo)"),
    "preview.da": NganSach("toi_da", 96.7, "ms", "kéo Làm mịn có vân"),
    "preview.mun": NganSach("toi_da", 166.1, "ms", "kéo Mụn & tàn nhang"),
    "preview.bopmat": NganSach("toi_da", 174.2, "ms", "kéo Hàm trái"),
    "preview.bay_nhom": NganSach("toi_da", 852.6, "ms", "công thức thật (`realistic()`), kéo Tách tần số"),
    # ── khung TẠM của tầng tương tác (khổ 992) — đúng khung app xin khi kéo Da / Bóp mặt ─────
    "preview.da.tuongtac": NganSach("toi_da", 38.8, "ms", "kéo Làm mịn có vân, khung tạm 992"),
    "preview.bopmat.tuongtac": NganSach("toi_da", 101.8, "ms", "kéo Hàm trái, khung tạm 992"),
    # ── xuất khổ gốc ──────────────────────────────────────────────────────────────────────────
    "xuat.45mp": NganSach("toi_da", 77920.0, "ms", "xuất 1 ảnh 44,8 MP, công thức thật"),
    # ── phép đếm: 19 khung kéo SAU khung đầu (tất định, không phụ thuộc tải) ───────────────────
    "dem.da20.doc_anh": NganSach("toi_da", 0, "lần", "kéo Da 20 bước: đọc ảnh"),
    "dem.da20.do_mat": NganSach("toi_da", 0, "lần", "kéo Da 20 bước: dò mặt"),
    "dem.da20.mask_cache": NganSach("toi_da", 0, "lần", "kéo Da 20 bước: dựng MaskCache"),
    "dem.da20.phien": NganSach("toi_da", 0, "lần", "kéo Da 20 bước: dựng phiên"),
    "dem.bopmat20.doc_anh": NganSach("toi_da", 0, "lần", "kéo Bóp mặt 20 bước: đọc ảnh"),
    "dem.bopmat20.do_mat": NganSach("toi_da", 0, "lần", "kéo Bóp mặt 20 bước: dò mặt"),
    "dem.bopmat20.mask_cache": NganSach("toi_da", 0, "lần", "kéo Bóp mặt 20 bước: dựng MaskCache"),
    "dem.bopmat20.phien": NganSach("toi_da", 0, "lần", "kéo Bóp mặt 20 bước: dựng phiên"),
}


def la_dem(khoa: str) -> bool:
    return khoa.startswith("dem.")


@dataclasses.dataclass
class Dong:
    khoa: str
    gia_tri: float | None
    ngan_sach: NganSach
    trang_thai: str          # "dat" · "vuot" · "thieu" · "bo_qua"
    ghi_chu: str = ""


def danh_gia(so_do: dict[str, float | None], bo_qua: "set[str] | frozenset[str]" = frozenset(),
             bang: dict[str, NganSach] | None = None) -> list[Dong]:
    """Chấm MỌI dòng của bảng — thuần, không đo gì. Dòng thiếu số (kịch bản ném, bị lọc bởi `--chi`
    mà vẫn được hỏi) là `thieu` ⇒ ĐỎ: bảng đổi tên mà số không theo thì đỏ, không lặng lẽ xanh."""
    bang = BANG if bang is None else bang
    ra: list[Dong] = []
    for khoa, ns in bang.items():
        if khoa in bo_qua:
            ra.append(Dong(khoa, so_do.get(khoa), ns, "bo_qua"))
            continue
        v = so_do.get(khoa)
        if v is None:
            ra.append(Dong(khoa, None, ns, "thieu"))
        else:
            ra.append(Dong(khoa, float(v), ns, "dat" if ns.dat(float(v)) else "vuot"))
    return ra


def may_ban(tai: float | None = None, loi: int | None = None) -> tuple[bool, str]:
    """(bận?, câu mô tả). Tham số chỉ để phép thử bơm số; mặc định đọc máy thật."""
    tai = os.getloadavg()[0] if tai is None else float(tai)
    loi = (os.cpu_count() or 1) if loi is None else int(loi)
    nguong = TAI_MOI_LOI * loi
    return tai > nguong, f"load 1 phút {tai:.1f} / {loi} lõi (ngưỡng bận {nguong:.1f})"


# =================================================================================================
# 2. PHÉP ĐẾM — bọc (patch) các cửa việc nặng rồi đếm, khuôn `tests/test_preview_stage_memo.py`
# =================================================================================================

CUA_DEM = ("doc_anh", "do_mat", "mask_cache", "phien")


class Dem:
    def __init__(self) -> None:
        self.so = dict.fromkeys(CUA_DEM, 0)

    def chup(self) -> dict[str, int]:
        return dict(self.so)


@contextmanager
def dem_cua() -> Iterator[Dem]:
    """
    Đếm lời gọi bốn việc nặng trong khối `with`:

      doc_anh     `core.imread` — MỌI module `retouch.*` đang giữ tham chiếu riêng (`from .core import
                  imread`: `pipeline`, `design`…) đều được bọc, không chỉ `core.imread`: vá một chỗ mà
                  người gọi đi qua chỗ kia là bộ đếm câm (bẫy «hai kiểu import» ghi ở `_TARGETS` của
                  `profile_drag.py`).
      do_mat      `landmarks.detect` — cửa dò mặt duy nhất (cả `faces_at` lẫn `geometry.face_anchor`
                  gọi qua thuộc tính module).
      mask_cache  `masks.MaskCache.__init__`.
      phien       `pipeline.Session.__init__`.

    Khôi phục trong `finally` — một phép đếm ném giữa chừng không được để engine bị bọc.
    """
    from retouch import core, landmarks, masks, pipeline

    dem = Dem()
    va: list[tuple[Any, str, Any]] = []

    def boc(ten: str, fn: Callable) -> Callable:
        @functools.wraps(fn)
        def w(*a: Any, **kw: Any) -> Any:
            dem.so[ten] += 1
            return fn(*a, **kw)
        return w

    goc_imread = core.imread
    for ten_mod, mod in list(sys.modules.items()):
        if (ten_mod == "retouch" or ten_mod.startswith("retouch.")) and \
                getattr(mod, "imread", None) is goc_imread:
            va.append((mod, "imread", goc_imread))
    va.append((landmarks, "detect", landmarks.detect))
    va.append((masks.MaskCache, "__init__", masks.MaskCache.__init__))
    va.append((pipeline.Session, "__init__", pipeline.Session.__init__))
    ten_cua = {"imread": "doc_anh", "detect": "do_mat"}
    try:
        for obj, attr, goc in va:
            ten = ten_cua.get(attr) or ("mask_cache" if obj is masks.MaskCache else "phien")
            setattr(obj, attr, boc(ten, goc))
        yield dem
    finally:
        for obj, attr, goc in reversed(va):
            setattr(obj, attr, goc)


@contextmanager
def tat_memo_phan_tich() -> Iterator[None]:
    """ĐỐI CHỨNG DƯƠNG của phép đếm: vứt mọi phiên + sổ dò mặt trước MỖI lượt `session_for` — như thể
    engine mất trí nhớ phân tích giữa hai khung kéo. Bộ đếm phải thấy đọc ảnh / dò mặt / MaskCache > 0."""
    from retouch import pipeline

    goc = pipeline.session_for

    @functools.wraps(goc)
    def quen(*a: Any, **kw: Any) -> Any:
        pipeline.drop_sessions()
        pipeline.invalidate_faces()
        return goc(*a, **kw)

    pipeline.session_for = quen
    try:
        yield
    finally:
        pipeline.session_for = goc


@contextmanager
def chen_tre(ms: float, buoc: str) -> Iterator[None]:
    """ĐỐI CHỨNG DƯƠNG của dòng thời gian: bọc hàm `<module>.<tên>` của `retouch` bằng `time.sleep(ms)`.
    Chỉ bàn đo bọc — file engine không đổi. `ms <= 0` ⇒ không làm gì (mặc định)."""
    if ms <= 0:
        yield
        return
    import importlib
    ten_mod, _, ten_ham = buoc.rpartition(".")
    mod = importlib.import_module(f"retouch.{ten_mod}")
    goc = getattr(mod, ten_ham)

    @functools.wraps(goc)
    def cham(*a: Any, **kw: Any) -> Any:
        time.sleep(ms / 1000.0)
        return goc(*a, **kw)

    setattr(mod, ten_ham, cham)
    try:
        yield
    finally:
        setattr(mod, ten_ham, goc)


# =================================================================================================
# 3. KỊCH BẢN — mỗi thứ Boss phải chờ, trên dữ liệu cố định
# =================================================================================================

def _cong_thuc(nhom: dict[str, dict[str, Any]] | None = None) -> dict[str, Any]:
    """Params dạng JSON như app gửi cho một ảnh MỚI: công thức hiện hành + đúng các nhóm được nêu."""
    from retouch.params import PIPELINE_VERSION_CURRENT
    return {"pipeline_version": PIPELINE_VERSION_CURRENT, **copy.deepcopy(nhom or {})}


def _that() -> dict[str, Any]:
    """Công thức «một bản chỉnh thật» của `profile_drag.realistic()` (female + 12 thanh Camera Raw + 4
    nhóm tonecurve + 8 thanh bóp mặt) ở dạng JSON — dùng lại, không chép tay lần hai."""
    from retouch.params import PIPELINE_VERSION_CURRENT
    d = dataclasses.asdict(_profile_drag().realistic())
    d["pipeline_version"] = PIPELINE_VERSION_CURRENT
    return d


def _profile_drag() -> Any:
    """Module `profile_drag` ĐANG CHẠY — khi nó là `__main__` (`profile_drag.py --check`) thì dùng chính nó,
    không `import` lần hai (lần hai chạy lại cả đầu module: nạp model, dựng pool luồng)."""
    m = sys.modules.get("profile_drag")
    if m is None:
        chinh = sys.modules.get("__main__")
        if chinh is not None and Path(getattr(chinh, "__file__", "") or "").name == "profile_drag.py":
            return chinh
        import profile_drag as m                                   # noqa: PLC0415
    return m


def _dat(duong: str, gia_tri: float) -> Callable[[dict[str, Any]], None]:
    nhom, _, truong = duong.partition(".")

    def f(p: dict[str, Any]) -> None:
        p.setdefault(nhom, {})[truong] = gia_tri
    return f


#: kịch bản → (công thức nền, thanh kéo, giá trị ở bước i, khổ tạm (0 = khung nét), bỏ ô K=1)
def kich_ban_preview() -> dict[str, tuple[dict[str, Any], str | None, Callable[[int], float], int, bool]]:
    return {
        "preview.identity": (_cong_thuc(), None, lambda i: 0.0, 0, True),
        "preview.mau": (_cong_thuc(), "color.exposure", lambda i: 0.10 + 0.02 * i, 0, False),
        "preview.nep": (_cong_thuc({"wrinkle": {"forehead": 30.0, "eye_wrinkles": 25.0}}),
                        "wrinkle.forehead", lambda i: 30.0 + i, 0, False),
        "preview.da": (_cong_thuc({"skin": {"textured_smoothing": 35.0}}),
                       "skin.textured_smoothing", lambda i: 35.0 + i, 0, False),
        "preview.mun": (_cong_thuc({"blemish": {"blemish_amount": 50.0}}),
                        "blemish.blemish_amount", lambda i: 50.0 + i, 0, False),
        "preview.bopmat": (_cong_thuc({"reshape": {"jaw_l": 15.0, "jaw_r": 15.0}}),
                           "reshape.jaw_l", lambda i: 15.0 + i, 0, False),
        "preview.bay_nhom": (_that(), "skin.freq_sep", lambda i: 40.0 + i, 0, False),
        "preview.da.tuongtac": (_cong_thuc({"skin": {"textured_smoothing": 35.0}}),
                                "skin.textured_smoothing", lambda i: 35.0 + i, KHO_TAM, False),
        "preview.bopmat.tuongtac": (_cong_thuc({"reshape": {"jaw_l": 15.0, "jaw_r": 15.0}}),
                                    "reshape.jaw_l", lambda i: 15.0 + i, KHO_TAM, False),
    }


def _cho_lama_ranh(han_s: float = 60.0) -> None:
    """LaMa nền (nếp / mụn) mở cổng sau 1,5 s lặng và ăn CPU ở luồng riêng — kịch bản sau phải bắt đầu
    khi hai trạm đã rảnh, không thì nó đo cả việc của kịch bản trước."""
    from retouch import blemish, wrinkle
    han = time.monotonic() + han_s
    while time.monotonic() < han:
        ban = False
        for tram in (wrinkle._TRAM, blemish._TRAM):
            w = getattr(tram, "worker", None)
            if (w is not None and w.is_alive()) or getattr(tram, "want", None):
                ban = True
        if not ban:
            return
        time.sleep(0.1)


def keo(ten: str, lan: int = LAN) -> dict[str, Any]:
    """
    Một cú kéo qua đúng đường `/preview`: khung CHỐT (mở ảnh), [làm ấm tầng tương tác như app], một
    khung kéo khởi động, rồi `lan` khung kéo bấm giờ. Trả trung vị · min · mẫu (ms).
    """
    from retouch import pipeline

    nen, duong, gia, kho_tam, khong_dem = kich_ban_preview()[ten]

    def cong_thuc(i: int) -> dict[str, Any]:
        q = copy.deepcopy(nen)
        if duong:
            _dat(duong, gia(i))(q)
        return q

    pipeline.render_preview(str(ANH), cong_thuc(0), max_size=KHO_NET, chot=True, khong_dem=khong_dem)
    if kho_tam:
        # Đúng lượt app làm lúc rảnh (`POST /lam-am-tuong-tac`): phiên nháp khổ tạm + neo của phiên nét.
        pipeline.render_preview(str(ANH), cong_thuc(0), max_size=kho_tam, lam_am=True, tuong_tac=KHO_NET)
    mau: list[float] = []
    tam: list[int] = []
    for i in range(1, lan + 2):
        t0 = time.perf_counter()
        _jpg, meta = pipeline.render_preview(str(ANH), cong_thuc(i), max_size=KHO_NET,
                                             tuong_tac=kho_tam, khong_dem=khong_dem)
        ms = (time.perf_counter() - t0) * 1000.0
        if i > 1:                                   # khung kéo đầu là khởi động — không bấm giờ
            mau.append(ms)
        tam.append(int(meta.get("tuongTac") or 0))
    ra: dict[str, Any] = {"trung_vi": statistics.median(mau), "min": min(mau), "mau": mau}
    if kho_tam and not all(t > 0 for t in tam):
        # Xin khung tạm mà engine trả khung nét ⇒ kịch bản đo SAI thứ nó khai — thành lỗi, không thành số.
        raise RuntimeError(f"{ten}: engine không trả khung tạm ({tam}) — tầng tương tác không bật được")
    return ra


def dem_keo(ten: str, buoc: int = BUOC_DEM) -> dict[str, dict[str, int]]:
    """Phép đếm: kéo `buoc` bước từ phiên LẠNH. Trả số lần của khung ĐẦU (phải > 0 — đối chứng rằng bộ
    đếm đang sống) và của `buoc − 1` khung SAU (phải = 0)."""
    from retouch import pipeline
    pipeline.drop_sessions()
    pipeline.invalidate_faces()
    nen, duong, gia, kho_tam, khong_dem = kich_ban_preview()[ten]
    with dem_cua() as dem:
        for i in range(buoc):
            q = copy.deepcopy(nen)
            if duong:
                _dat(duong, gia(i))(q)
            pipeline.render_preview(str(ANH), q, max_size=KHO_NET, chot=(i == 0),
                                    tuong_tac=kho_tam, khong_dem=khong_dem)
            if i == 0:
                dau = dem.chup()
        sau = dem.chup()
    return {"dau": dau, "sau": {k: sau[k] - dau[k] for k in CUA_DEM}}


def do_xuat() -> dict[str, Any]:
    """Một lần xuất khổ gốc (`render_file`) với công thức thật, ra thư mục tạm (xoá ngay)."""
    from retouch import pipeline
    ra_dir = Path(tempfile.mkdtemp(prefix="sky_ngansach_"))
    try:
        t0 = time.perf_counter()
        r = pipeline.render_file({"path": str(ANH), "params": _that()}, {"outputDir": str(ra_dir)})
        ms = (time.perf_counter() - t0) * 1000.0
        return {"trung_vi": ms, "min": ms, "mau": [ms], "kho": f"{r.get('width')}×{r.get('height')}"}
    finally:
        shutil.rmtree(ra_dir, ignore_errors=True)


# =================================================================================================
# 4. NGƯỜI LÁI — `profile_drag.py --check` / `--ngansach`
# =================================================================================================

_KY = {"dat": "✓", "vuot": "✗", "thieu": "✗", "bo_qua": "⊘"}


def _so(v: float | None, don_vi: str) -> str:
    if v is None:
        return "—"
    return f"{v:,.0f} {don_vi}".replace(",", " ") if don_vi == "lần" or v >= 100 else f"{v:.1f} {don_vi}"


def in_bang(dong: list[Dong], ban: bool, de_xuat: bool) -> None:
    print(f"\n  {'kịch bản':<26}{'đo':>12}  {'ngân sách':>16}  {'cơ sở':>11}  việc")
    for d in dong:
        ns = d.ngan_sach
        dau = "≤" if ns.kieu == "toi_da" else "≥"
        tach = f"{dau} {_so(ns.muc, ns.don_vi)}"
        them = ""
        if d.trang_thai == "thieu":
            them = "  ← THIẾU SỐ (kịch bản ném hoặc không chạy)"
        elif d.trang_thai == "bo_qua":
            them = "  ← không chấm (máy bận / không chạy)"
        elif ban and not la_dem(d.khoa):
            them = "  (máy bận)"
        if de_xuat and d.gia_tri is not None and not la_dem(d.khoa):
            them += f"  · cơ sở đề xuất {d.gia_tri:.1f}"
        print(f"{_KY[d.trang_thai]} {d.khoa:<26}{_so(d.gia_tri, ns.don_vi):>12}  {tach:>16}  "
              f"{_so(ns.co_so, ns.don_vi):>11}  {ns.viec}{d.ghi_chu and ' · ' + d.ghi_chu}{them}")


def chay(check: bool, chi: "list[str] | None" = None, khong_xuat: bool = False,
         bo_kiem_tai: bool = False, de_xuat: bool = False, lan: int = LAN) -> int:
    """Chạy bảng. Trả mã thoát: 0 đạt / ⊘, 1 có dòng vượt hoặc thiếu (chỉ khi `check`), 2 thiếu ảnh."""
    if not ANH.is_file():
        print(f"⊘ BỎ QUA — không có ảnh kịch bản {ANH} (Demo/ nằm ngoài git)")
        return 0
    ban, tai = may_ban()
    cham_gio = bo_kiem_tai or not ban
    print(f"NGÂN SÁCH ENGINE (HM-KT-11) — ngân sách = {HE_SO} × cơ sở\n  cơ sở đo: {DIEU_KIEN_DO}\n"
          f"  lượt này: {tai} · {'MÁY BẬN — ' + ('vẫn chấm (--bo-kiem-tai)' if cham_gio else 'dòng thời gian KHÔNG chấm') if ban else 'máy rảnh'}")
    tre_ms = float(os.environ.get("SKY_NGANSACH_TRE_MS") or 0)
    tre_buoc = os.environ.get("SKY_NGANSACH_TRE_BUOC") or "freqsep.smooth_skin"
    tat_memo = os.environ.get("SKY_NGANSACH_TAT_MEMO") == "1"
    if tre_ms > 0:
        print(f"  ĐỐI CHỨNG DƯƠNG: chèn trễ {tre_ms:.0f} ms vào `{tre_buoc}` — dòng Da phải ĐỎ")
    if tat_memo:
        print("  ĐỐI CHỨNG DƯƠNG: tắt memo phân tích (vứt phiên + sổ dò mặt mỗi khung) — dòng dem.* phải ĐỎ")

    muon = set(chi) if chi else set(BANG)
    la = sorted(set(muon) - set(BANG) - {k.rsplit(".", 1)[0] for k in BANG if la_dem(k)})
    if la:
        print(f"✗ --chi có khoá lạ: {', '.join(la)}", file=sys.stderr)
        return 2
    # `--chi dem.da20` chọn cả bốn cửa của nhóm; khoá thời gian chỉ chọn đúng tên (không bung `preview.da`
    # ra `preview.da.tuongtac`).
    can = lambda k: k in muon or (la_dem(k) and k.rsplit(".", 1)[0] in muon)  # noqa: E731
    so_do: dict[str, float | None] = {}
    bo_qua: set[str] = {k for k in BANG if not can(k)}
    if not cham_gio:
        bo_qua |= {k for k in BANG if not la_dem(k)}

    ctx_memo = tat_memo_phan_tich() if tat_memo else _khong()
    with chen_tre(tre_ms, tre_buoc), ctx_memo:
        # PHÉP ĐẾM TRƯỚC: tất định, luôn chấm, và nó bắt đầu từ phiên lạnh — chạy sau các kịch bản thời
        # gian thì phiên đã ấm từ trước, khung «đầu» không còn đếm được gì để làm đối chứng.
        for nhom, ten in (("dem.da20", "preview.da"), ("dem.bopmat20", "preview.bopmat")):
            if not any(can(k) for k in BANG if k.startswith(nhom + ".")):
                continue
            try:
                r = dem_keo(ten)
                for k in CUA_DEM:
                    so_do[f"{nhom}.{k}"] = r["sau"][k]
                dau = " · ".join(f"{k} {r['dau'][k]}" for k in CUA_DEM)
                print(f"  {nhom}: khung đầu (phiên lạnh) {dau} — bộ đếm đang sống" if all(
                    r["dau"][k] > 0 for k in CUA_DEM) else f"  {nhom}: khung đầu {dau} — ⚠ có cửa đếm 0 ở khung lạnh")
            except Exception as e:                              # noqa: BLE001 — ném là «thiếu số» ⇒ đỏ
                print(f"  ✗ {nhom} ném: {type(e).__name__}: {e}")
        if cham_gio:
            for ten in kich_ban_preview():
                if not can(ten):
                    continue
                _cho_lama_ranh()
                try:
                    r = keo(ten, lan)
                    so_do[ten] = r["trung_vi"]
                    print(f"  {ten}: trung vị {r['trung_vi']:.1f} ms · min {r['min']:.1f} · "
                          f"mẫu {', '.join(f'{x:.0f}' for x in r['mau'])}")
                except Exception as e:                          # noqa: BLE001
                    print(f"  ✗ {ten} ném: {type(e).__name__}: {e}")
            if can("xuat.45mp") and not khong_xuat:
                _cho_lama_ranh()
                try:
                    r = do_xuat()
                    so_do["xuat.45mp"] = r["trung_vi"]
                    print(f"  xuat.45mp: {r['trung_vi']:.0f} ms ({r['kho']})")
                except Exception as e:                          # noqa: BLE001
                    print(f"  ✗ xuat.45mp ném: {type(e).__name__}: {e}")
            elif khong_xuat:
                bo_qua.add("xuat.45mp")
        _cho_lama_ranh()

    dong = danh_gia(so_do, bo_qua)
    in_bang(dong, ban, de_xuat)
    vuot = [d for d in dong if d.trang_thai in ("vuot", "thieu")]
    bo = [d.khoa for d in dong if d.trang_thai == "bo_qua"]
    if bo:
        print(f"⊘ BỎ QUA MỘT PHẦN — {len(bo)} dòng không chấm"
              f"{' (máy bận: ' + tai + ')' if ban and not cham_gio else ''}")
    dat = sum(1 for d in dong if d.trang_thai == "dat")
    print(f"{'✗' if vuot else '✓'} ngân sách engine: {dat} đạt · {len(vuot)} vượt/thiếu · {len(bo)} ⊘")
    return 1 if (check and vuot) else 0


@contextmanager
def _khong() -> Iterator[None]:
    yield
