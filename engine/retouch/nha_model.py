"""
NHẢ MODEL AI KHI RẢNH (HM-AI-13) — một sổ, một bộ đếm «đang dùng», một lượt quét.

=================================================================================================
VÌ SAO CÓ FILE NÀY — SỐ ĐO, KHÔNG PHẢI CẢM GIÁC
=================================================================================================
Mọi module model của engine giữ phiên ONNX/MediaPipe SUỐT ĐỜI tiến trình: nạp một lần, không bao
giờ trả. Đo 24/09 (M5 Max 128 GB đang tải nặng — load average 12–13, ảnh tổng hợp 800×600,
`phys_footprint` qua `proc_pid_rusage` — đúng con số cột «Bộ nhớ» của Activity Monitor):

    nền (đã import onnxruntime)                    33,5 MB
    + LaMa nạp + 1 lượt                           580,1 MB   (+546,6)
    + BiRefNet nạp + 1 lượt                     6 747,0 MB   (+6 167,0)
    + thêm một lượt ấm mỗi model, rồi rảnh     11 728,4 MB   ← mã cũ đứng yên ở đây mãi mãi
    thả tham chiếu hai phiên                      202,3 MB   (−11 526,1)

Tức trọng số chỉ là phần nhỏ: phần lớn là KHO CẤP PHÁT (arena) của ONNX Runtime lớn theo khổ
kích hoạt 1024² của BiRefNet và không bao giờ co lại chừng nào phiên còn sống. Trên máy 16 GB đó là
cả cái máy; trên máy Boss đó là 11 GB mà MiniMax/sd.cpp cần cho trọng số của chúng.

Giá phải trả khi nhả (cùng lượt đo): lượt đầu sau khi nhả chậm hơn lượt ấm — LaMa 2 290 → 4 045 ms,
BiRefNet 4 384 → 5 733 ms — và ra TRÙNG TỪNG BIT với trước khi nhả (max|Δ| = 0 cả hai). Đó là lý
do mặc định là TẮT (núm `nha_model_ranh_phut` = 0): «dọn mà làm chậm là bug» (§K5 của
`docs/BAY-RETOUCH.md`) — bật hay không là lựa chọn của người dùng, có số đứng cạnh.

=================================================================================================
HỢP ĐỒNG — BA LUẬT, MỖI LUẬT CÓ PHÉP THỬ (`tests/test_nha_model.py`)
=================================================================================================
1. DÙNG LẠI `reset()` SẴN CÓ của từng module — sổ này KHÔNG tự cầm phiên, không dựng singleton
   thứ hai. Module tự khai mình vào sổ lúc import (`khai`), kèm hai hàm của chính nó.
2. BỘ ĐẾM «ĐANG DÙNG» (`muon` / `@dung`): kho mã mở tham khảo (Paperclip, MIT — kho phiên tái dùng
   của nó) KHÔNG đếm lượt mượn, nên một lượt suy luận dài hơn hạn rảnh có thể bị rút phiên giữa
   chừng. Ở đây module đang có người mượn KHÔNG BAO GIỜ bị nhả, và đồng hồ rảnh tính từ lúc TRẢ,
   không phải lúc mượn — lượt mượn dài hơn N không làm module «rảnh quá N».
   Nhả và mượn cùng đi qua `_KHOA`: module được chọn nhả mang cờ `dang_nha` từ lúc quyết (dưới
   khoá) tới lúc `reset()` xong, người mượn mới ĐỢI cờ ấy — không có khe nào giữa «thấy rảnh» và
   «gọi reset()» để một lượt mượn chen vào. `reset()` chạy NGOÀI `_KHOA` ⇒ sổ không bao giờ cầm
   khoá của mình trong lúc chờ khoá của module ⇒ không có vòng chờ.
3. GIỮ (`giu`): hạn giữ do app gia hạn — tab Phông nền đang mở thì BiRefNet không bị nhả, kể cả
   bởi nút «Dọn RAM». Hạn tự hết nếu app thôi gia hạn (đóng tab, app chết) — không có trạng thái
   treo nào cần người dọn.

Không đụng `_GPU_LOCK` (§K8): sổ này không chạy suy luận, chỉ quyết định lúc nào thả tham chiếu.
Một luồng đang cầm tham chiếu cục bộ tới phiên vẫn chạy xong an toàn dù sổ đã thả — nhưng luật 2
làm cho chuyện đó không xảy ra với module đã khai.

NGOÀI SỔ (có lý do, canh bởi phép «đủ cửa» của bộ kiểm): `protect.reset()` và
`backdrop_shadow.reset()` là xoá MEMO, không phải thả model — memo nằm dưới luật §K5, không dưới
đồng hồ rảnh. Chỗ còn dựng phiên mà ngoài sổ (xem `NGOAI_SO`) mỗi chỗ một lý do ghi rõ.
"""
from __future__ import annotations

import ctypes
import functools
import os
import sys
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Callable, Iterator, TypeVar

F = TypeVar("F", bound=Callable)

#: Chu kỳ quét của luồng nền (giây). Hạn rảnh tính bằng PHÚT nên nhả xảy ra trong [N, N+1) phút.
CHU_KY_QUET_GIAY = 60.0

#: Hạn «giữ» mặc định app xin mỗi nhịp (giây). App gia hạn mỗi 60 s ⇒ 180 s chịu được hai nhịp lỡ.
GIU_MAC_DINH_GIAY = 180.0

#: Nơi dựng phiên model mà CHƯA vào sổ — mỗi dòng một lý do. Bộ kiểm quét `retouch/*.py` tìm mọi
#: chỗ dựng phiên (`InferenceSession(` / `create_from_options(`); module nào dựng mà không khai vào
#: sổ và không có tên ở đây là ĐỎ. Chỉ được BỚT danh sách này, không được thêm «cho xanh».
NGOAI_SO: dict[str, str] = {
    "analyzer": "phiên dựng trong thân hàm, không giữ ở cấp module — tự chết sau mỗi lượt",
    "phong_to_video": "chạy trong TIẾN TRÌNH CON riêng (`main`, canh stdin) — phiên chết cùng tiến trình",
    "landmarks": "FaceLandmarker 3,8 MB, gọi trên MỌI khung render — nhả rồi nạp lại là thuế mỗi "
                 "lượt mở ảnh; chưa có reset()",
}


@dataclass
class _Muc:
    ten: str
    reset: Callable[[], None]
    loaded: Callable[[], bool]
    dang_dung: int = 0
    #: `time.monotonic()` lần cuối TRẢ phiên — hoặc lần đầu sổ thấy module đã nạp (preload lúc
    #: boot không đi qua `muon`; không có mốc này thì phiên vừa preload bị nhả ngay lượt quét đầu).
    lan_cuoi: float = 0.0
    so_lan_nha: int = 0
    #: Đang trong lời gọi `reset()` — người mượn mới ĐỢI tới khi xong (không chen vào khe).
    dang_nha: bool = False


_SO: dict[str, _Muc] = {}
#: Hạn «giữ» theo TÊN, tách khỏi sổ: app xin giữ `subject` ngay khi mở tab Phông nền, có khi TRƯỚC
#: lần đầu module ấy được import (engine nạp lười) — hạn phải sống sẵn chờ nó.
_GIU: dict[str, float] = {}
_KHOA = threading.Lock()
#: Người mượn đợi trên điều kiện này khi module đang bị nhả. `reset()` chạy NGOÀI `_KHOA` — sổ
#: không bao giờ cầm khoá của mình trong lúc gọi mã của module khác (khoá nạp, khoá suy luận của
#: nó), nên không thể có vòng chờ «sổ đợi module, module đợi sổ» dù module nào làm gì bên trong.
_DK = threading.Condition(_KHOA)

#: Hạn rảnh hiệu lực (giây) của luồng nền. 0 = TẮT — mặc định, trùng hành vi trước HM-AI-13.
_HAN_GIAY = 0.0

_LUONG: threading.Thread | None = None
_DUNG = threading.Event()


# ═════════════════════════════════════════════════════════════════════════════════════════════
# SỔ + BỘ ĐẾM
# ═════════════════════════════════════════════════════════════════════════════════════════════

def khai(ten: str, reset: Callable[[], None], loaded: Callable[[], bool]) -> None:
    """Module tự khai mình lúc import. Khai lại (reload module trong test) thì thay hàm, giữ đếm."""
    with _KHOA:
        m = _SO.get(ten)
        if m is None:
            _SO[ten] = _Muc(ten, reset, loaded)
        else:
            m.reset, m.loaded = reset, loaded


def da_khai() -> tuple[str, ...]:
    with _KHOA:
        return tuple(_SO)


def _vao(ten: str) -> "_Muc | None":
    with _DK:
        m = _SO.get(ten)
        if m is not None:
            while m.dang_nha:                              # đang nhả dở ⇒ đợi xong rồi nạp lại sạch
                _DK.wait()
            m.dang_dung += 1
            m.lan_cuoi = time.monotonic()
    return m


def _ra(m: "_Muc | None") -> None:
    if m is not None:
        with _DK:
            m.dang_dung -= 1
            m.lan_cuoi = time.monotonic()


@contextmanager
def muon(ten: str) -> Iterator[None]:
    """
    Mượn module `ten` trong suốt khối `with`. Tên chưa khai ⇒ không làm gì (module cũ, bản thử).

    Mốc rảnh ghi lúc TRẢ — lượt mượn kéo dài 20 phút rồi trả thì đồng hồ rảnh bắt đầu từ lúc trả.
    """
    m = _vao(ten)
    try:
        yield
    finally:
        _ra(m)


def dung(ten: str) -> Callable[[F], F]:
    """
    Bản trang trí của `muon` — một dòng trên hàm suy luận, không thụt lại thân hàm. Viết thẳng
    try/finally chứ không qua `muon`: bỏ lớp generator của `contextmanager`, giá mỗi lượt còn
    cỡ micro-giây — so với lượt suy luận nhanh nhất (segment ~138 ms) là dưới một phần vạn.
    """
    def boc(fn: F) -> F:
        @functools.wraps(fn)
        def chay(*a, **k):
            m = _vao(ten)
            try:
                return fn(*a, **k)
            finally:
                _ra(m)
        return chay  # type: ignore[return-value]
    return boc


def giu(ten: str, giay: float = GIU_MAC_DINH_GIAY) -> float:
    """Gia hạn «đừng nhả» cho `ten` thêm `giay` giây (kẹp 0..3600) tính từ bây giờ. Trả số giây còn giữ."""
    giay = max(0.0, min(float(giay), 3600.0))
    with _KHOA:
        bay_gio = time.monotonic()
        _GIU[ten] = max(_GIU.get(ten, 0.0), bay_gio + giay)
        return _GIU[ten] - bay_gio


# ═════════════════════════════════════════════════════════════════════════════════════════════
# QUÉT + NHẢ
# ═════════════════════════════════════════════════════════════════════════════════════════════

def footprint_bytes() -> int | None:
    """
    `phys_footprint` của CHÍNH tiến trình này (macOS) — con số cột «Bộ nhớ» của Activity Monitor.
    Máy khác / đọc hỏng ⇒ `None`: không đo được thì nói không đo được, đừng bịa số.
    """
    if sys.platform != "darwin":
        return None
    try:
        lib = ctypes.CDLL("/usr/lib/libproc.dylib")
        buf = (ctypes.c_uint8 * 512)()
        # RUSAGE_INFO_V2: ri_uuid[16] + 7 × uint64 ⇒ `ri_phys_footprint` ở byte 72.
        if lib.proc_pid_rusage(os.getpid(), 2, ctypes.byref(buf)) != 0:
            return None
        return int.from_bytes(bytes(buf[72:80]), "little")
    except Exception:                                      # noqa: BLE001
        return None


def quet(han_giay: float | None = None) -> list[dict]:
    """
    Nhả mọi module đã nạp, không ai mượn, hết hạn giữ, và rảnh ≥ hạn. Trả danh sách đã nhả, mỗi
    mục kèm `bytes` = footprint tiến trình giảm đi quanh đúng lời gọi `reset()` ấy (ĐO, không
    khai; `None` khi không đo được; kẹp ≥ 0 vì luồng khác có thể cấp phát cùng lúc).

    `han_giay=None` ⇒ hạn của luồng nền (`dat_han`); hạn ấy ≤ 0 là TẮT ⇒ không nhả gì.
    `han_giay=0` tường minh ⇒ nhả mọi thứ đang rảnh — nút «Dọn RAM» đi đường này.
    """
    han = _HAN_GIAY if han_giay is None else float(han_giay)
    if han_giay is None and han <= 0.0:
        return []
    chon: list[tuple[_Muc, float]] = []
    with _DK:                                              # 1) QUYẾT dưới khoá sổ
        bay_gio = time.monotonic()
        for m in _SO.values():
            if m.dang_nha:
                continue                                   # lượt quét khác (nút Dọn RAM) đang nhả nó
            try:
                da_nap = bool(m.loaded())
            except Exception:                              # noqa: BLE001
                da_nap = False
            if not da_nap:
                m.lan_cuoi = 0.0
                continue
            if m.lan_cuoi <= 0.0:
                m.lan_cuoi = bay_gio                       # lần đầu thấy nạp (preload) — bắt đầu đếm
                if han > 0.0:
                    continue
            if m.dang_dung > 0 or bay_gio < _GIU.get(m.ten, 0.0) or bay_gio - m.lan_cuoi < han:
                continue
            m.dang_nha = True                              # từ đây người mượn mới phải đợi
            chon.append((m, bay_gio - m.lan_cuoi))
    ra: list[dict] = []
    for m, ranh in chon:                                   # 2) NHẢ ngoài khoá sổ
        truoc = footprint_bytes()
        try:
            m.reset()
            ok = True
        except Exception:                                  # noqa: BLE001 — nhả hỏng thì thôi, đừng giết luồng quét
            ok = False
        sau = footprint_bytes()
        with _DK:                                          # 3) MỞ lại cho người mượn
            m.dang_nha = False
            if ok:
                m.so_lan_nha += 1
                m.lan_cuoi = 0.0
            _DK.notify_all()
        if ok:
            ra.append({"ten": m.ten, "ranhGiay": round(ranh, 1),
                       "bytes": (max(0, truoc - sau) if truoc is not None and sau is not None
                                 else None)})
    return ra


def trang_thai() -> list[dict]:
    """Sổ đọc được cho `GET /cache` — module nào đang nạp, ai đang mượn, rảnh bao lâu, có bị giữ."""
    out = []
    with _KHOA:
        bay_gio = time.monotonic()
        for m in _SO.values():
            try:
                da_nap = bool(m.loaded())
            except Exception:                              # noqa: BLE001
                da_nap = False
            out.append({
                "ten": m.ten,
                "napSan": da_nap,
                "dangDung": m.dang_dung,
                "ranhGiay": (round(bay_gio - m.lan_cuoi, 1)
                             if da_nap and m.dang_dung == 0 and m.lan_cuoi > 0 else None),
                "giuGiay": round(max(0.0, _GIU.get(m.ten, 0.0) - bay_gio), 1),
                "soLanNha": m.so_lan_nha,
            })
    return out


# ═════════════════════════════════════════════════════════════════════════════════════════════
# LUỒNG NỀN
# ═════════════════════════════════════════════════════════════════════════════════════════════

def dat_han(giay: float) -> float:
    """Đặt hạn rảnh của luồng nền (giây; ≤ 0 = tắt). Gọi lúc boot và ngay sau `PUT /tuning`."""
    global _HAN_GIAY
    _HAN_GIAY = max(0.0, float(giay))
    return _HAN_GIAY


def han_hien_tai() -> float:
    return _HAN_GIAY


def bat_luong_quet(ghi_log: Callable[[str], None] | None = None,
                   chu_ky: float = CHU_KY_QUET_GIAY) -> None:
    """
    Đẻ MỘT luồng daemon quét mỗi `chu_ky` giây. Gọi lại khi đã chạy ⇒ không làm gì. Hạn = 0 thì
    mỗi nhịp chỉ là một phép so — luồng tồn tại cả khi tắt để bật núm khỏi cần khởi động lại.
    """
    global _LUONG
    if _LUONG is not None and _LUONG.is_alive():
        return
    _DUNG.clear()

    def chay() -> None:
        while not _DUNG.wait(chu_ky):
            try:
                for d in quet():
                    if ghi_log:
                        mb = "?" if d["bytes"] is None else f"{d['bytes'] / 2**20:.0f}"
                        ghi_log(f"nhả model rảnh: {d['ten']} (footprint −{mb} MB)")
            except Exception:                              # noqa: BLE001 — luồng quét không được chết
                pass

    _LUONG = threading.Thread(target=chay, name="nha-model-ranh", daemon=True)
    _LUONG.start()
