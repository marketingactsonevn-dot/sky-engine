"""
Vignette SAU KHI CẮT — bước cuối cùng chạm vào pixel, sau cả bước hình học.

=================================================================================================
"SAU KHI CẮT" LÀ TOÀN BỘ Ý NGHĨA CỦA MODULE NÀY
=================================================================================================
Ống kính cũng tạo vignette, nhưng đó là một khuyết tật gắn với KHUNG ẢNH GỐC và nó thuộc về bước
hiệu chỉnh ống kính. Cái ở đây là một quyết định TẠO HÌNH: người dàn khung muốn một vùng tối ôm
lấy bốn góc của KHUNG CUỐI CÙNG, để mắt người xem bị dẫn vào giữa.

Hai thứ đó khác nhau ở đúng một điểm, và điểm đó quyết định vị trí trong chuỗi: nếu chạy trước
bước cắt thì cắt lệch tâm sẽ mang theo một vùng tối lệch tâm, và người dùng phải tự bù bằng cách
kéo `midpoint` — một việc không ai làm được bằng mắt. Lightroom tách hẳn hai panel vì lý do này,
và gọi cái ở đây là "Post-Crop Vignetting".

Hệ quả kỹ thuật: module này chạy SAU `geometry.apply()`, tức sau khi ảnh đã đổi khổ. Nó là bước
DUY NHẤT trong cả engine ở phía sau bước hình học.

=================================================================================================
BẤT BIẾN ĐỘ PHÂN GIẢI LÀ MIỄN PHÍ Ở ĐÂY, VÀ ĐÓ LÀ LÝ DO DÙNG TOẠ ĐỘ CHUẨN HOÁ
=================================================================================================
Mọi phép tính chạy trên lưới `x, y ∈ [-1, 1]` dựng từ chính kích thước khung. Không có một con số
pixel nào trong file này. Preview 1600px và export 5464px vì thế cho ra CÙNG một trường độ sáng
tính theo tỉ lệ — không cần quy chiếu, không cần hiệu chỉnh, không có gì để lệch.

=================================================================================================
LÀM TỐI PHẢI Ở KHÔNG GIAN TUYẾN TÍNH
=================================================================================================
Vignette là hiện tượng THIẾU ÁNH SÁNG, và ánh sáng cộng/nhân tuyến tính. Nhân 0.5 vào giá trị
sRGB không phải là giảm một khẩu — nó giảm khoảng 1.6 khẩu ở vùng tối và 0.7 khẩu ở vùng sáng,
nên góc ảnh bị bóp nghẹt trong khi vùng giữa gần như không nhúc nhích. Đo trên một dốc xám: nhân
trên sRGB làm mức 32/255 tụt còn 16 (−1 khẩu) trong khi mức 224 chỉ tụt còn 158 (−0.5 khẩu) —
đường cong bị vặn, không phải bị làm tối.

Ở đây đổi sang tuyến tính, nhân, rồi trả về gamma. Đắt hơn hai lần đổi không gian màu (~12 ms ở
1600px) và đó là cái giá đúng.
"""
from __future__ import annotations

import dataclasses
import os
import threading

import numpy as np

from . import core
from .params import VignetteParams

#: Hệ số độ sáng Rec.709 theo thứ tự BGR. Lặp lại thay vì import chéo từ `color` — module này
#: đứng SAU bước hình học và không có lý do gì phụ thuộc vào chuỗi màu.
_LUMA_BGR = np.array([0.0722, 0.7152, 0.2126], dtype=np.float32)

#: Hệ số làm tối/sáng lớn nhất ở `amount = ±100`, trên thang TUYẾN TÍNH.
#:
#: 0.82 nghĩa là góc ảnh tối nhất còn 18% ánh sáng — khoảng 2.5 khẩu. Đó là mức mà một vignette
#: kéo hết cỡ vẫn còn đọc được chi tiết ở góc; sâu hơn nữa thì góc thành đen tuyệt đối và thanh
#: trượt không còn phân biệt được 90 với 100.
VIG_MAX_DARK = 0.82

#: Chiều ngược lại yếu hơn HẲN, và đó là chủ ý. Làm SÁNG góc ảnh đẩy nhanh vào vùng cháy — vượt
#: 1.0 là mất trắng vĩnh viễn, không cứu được. 0.45 là mức còn nằm trong dải an toàn của một ảnh
#: phơi sáng đúng.
VIG_MAX_LIGHT = 0.45

#: Số mũ siêu ê-líp ở `roundness = -100` và `+100`.
#:
#: Số mũ 2 là hình ê-líp thật (theo tỉ lệ khung). Số mũ lớn kéo đường bao về phía HÌNH CHỮ NHẬT
#: của khung — đó chính là thứ `roundness` âm mô tả trong Lightroom: "bám theo hình khung cắt".
#: Số mũ nhỏ hơn 2 làm nó nhọn về bốn phía như một hình thoi bo tròn.
ROUND_N_MIN, ROUND_N_MAX = 1.30, 6.0

#: Bề rộng vùng chuyển ở `feather = 0` và `= 100`, tính theo bán kính chuẩn hoá.
#:
#: KHÔNG cho phép bằng 0. Một biên cứng tuyệt đối trên vùng chuyển mượt là đường viền thấy rõ
#: nhất mà một bức ảnh có thể có, và nó còn bị nhấn mạnh thêm bởi bước lượng tử 8 bit. 0.06 là
#: mức mỏng nhất mà mắt vẫn đọc là "một mép", không phải "một lỗi".
FEATHER_MIN, FEATHER_MAX = 0.06, 1.10


def touched(p: VignetteParams | None) -> bool:
    """
    Chỉ `amount` mới mở cổng.

    Bốn núm còn lại chỉ TẠO HÌNH cho trường độ sáng; với `amount = 0` thì trường đó nhân với 0.
    Tính chúng vào đây là bắt cả chuỗi chạy hai lần đổi không gian màu để nhân một mảng toàn số 1.
    """
    # `float(NaN) != 0.0` là True — cổng mở, rồi `bipolar(NaN) = 0` cho trường toàn 1.0, và ảnh
    # đi một vòng linear→gamma vô ích: không sai màu nhưng tốn ~12 ms và cv2.pow "rửa" NaN thành
    # rác 1.4e+16 ở vài đường khác. Đo được cả hai. Chặn ngay tại cổng là rẻ nhất.
    if p is None:
        return False
    a = float(p.amount)
    return bool(np.isfinite(a) and a != 0.0)


def _field_rows(h: int, w: int, y0: int, y1: int, p: VignetteParams) -> np.ndarray:
    """Trường vignette đúng cho dải hàng `[y0, y1)` — trùng bit từng float với `field((h, w), p)[y0:y1]`."""
    long_edge = float(max(h, w))
    ys = (np.arange(y0, y1, dtype=np.float32) - (h - 1) * 0.5) * (2.0 / long_edge)
    xs = (np.arange(w, dtype=np.float32) - (w - 1) * 0.5) * (2.0 / long_edge)

    n = _exponent(p.roundness)
    d = (np.abs(xs)[None, :] ** n + np.abs(ys)[:, None] ** n) ** (1.0 / n)

    half_diag = float(np.hypot(w, h) / long_edge)
    mid = half_diag * (0.15 + 0.85 * core.norm(p.midpoint))

    soft = FEATHER_MIN + (FEATHER_MAX - FEATHER_MIN) * core.norm(p.feather)
    t = np.clip((d - mid) / (soft * half_diag) + 0.5, 0.0, 1.0)
    w_edge = (t * t * (3.0 - 2.0 * t)).astype(np.float32)

    a = core.bipolar(p.amount)
    span = VIG_MAX_DARK if a < 0 else VIG_MAX_LIGHT
    return (1.0 + a * span * w_edge).astype(np.float32)


def field(shape: tuple[int, int], p: VignetteParams) -> np.ndarray:
    """
    Trường hệ số độ sáng, H×W float32. 1.0 ở giữa, khác 1.0 về phía góc.

    Tách khỏi `apply()` để bộ kiểm đo được TRỰC TIẾP hình dạng của trường — nếu chỉ đo qua ảnh
    thì mọi phép đo đều bị nội dung ảnh làm nhiễu, và không phân biệt nổi "đường bao tròn" với
    "đường bao chữ nhật".
    """
    h, w = int(shape[0]), int(shape[1])
    return _field_rows(h, w, 0, h, p)


def _exponent(roundness: float) -> float:
    """
    `roundness` → số mũ siêu ê-líp, ĐƠN ĐIỆU và đi qua đúng 2.0 ở giữa.

    Nội suy trên thang LOG chứ không thang thẳng: số mũ 1.3 và 6.0 cách điểm giữa 2.0 rất khác
    nhau về hình dạng nếu đo tuyến tính (0.7 so với 4.0), nhưng gần bằng nhau khi đo theo tỉ lệ.
    Nội suy thẳng làm nửa dương của thanh trượt gần như không đổi gì trong khi nửa âm đổi rất
    mạnh — thanh trượt lệch tay, và đó là lỗi cảm giác chứ không phải lỗi số.
    """
    r = core.bipolar(roundness)
    lo, mid_, hi = np.log(ROUND_N_MAX), np.log(2.0), np.log(ROUND_N_MIN)
    return float(np.exp(mid_ + (mid_ - lo) * r if r < 0 else mid_ + (hi - mid_) * r))


# =================================================================================================
# MEMO FIELD — R1 track C (số đo do2/do5 06/08 lúc dựng; nghiệm thu `engine/tests/test_roi_brush.py`)
# =================================================================================================
# `field()` là hàm GIẢI TÍCH theo toạ độ chuẩn hoá khung — không đọc một pixel nào của ảnh, nên
# cùng (shape, params) là cùng trường TỪNG BIT theo cấu tạo. Kéo bất kỳ thanh nào KHÁC nhóm
# vignette thì field đứng yên mà `apply` vẫn dựng lại nó mỗi khung: 4,1 ms trong 21,5 ms đo
# @1600 (do5). Memo K=1 trả lại đúng mảng cũ — mặc định bật, trùng bit không cần đo từng ảnh.
#
# KHOÁ LÀ TRỌN `VignetteParams` (kể cả `highlights` dù `field()` không đọc nó). Chiều an toàn:
# kéo thanh highlights thì tính lại field oan mất 4 ms, đổi lấy việc không ai phải nhớ `field()`
# đọc trường nào — ai muốn tối ưu chỗ này phải kèm vân tay lược đồ như `pipeline.DOAN_PORTRAIT.van_tay`.

#: Trần khổ được memo — cùng con số và cùng lý do với `noise._FIELD_MEMO_MAX_PX`: preview lọt
#: ((h,w) f32 @1600 = 6,8 MB), khổ xuất 45 MP đi đường cũ vì chỉ chạy một lần.
_FIELD_MEMO_MAX_PX = 2_300_000

#: TẮT MEMO ĐỂ ĐO ĐỐI CHỨNG: `RETOUCH_NO_FIELD_MEMO=1` — MỘT công tắc tắt cả hai memo R1
#: (trường hạt bên noise.py đọc cùng tên biến).
_FIELD_MEMO_OFF = os.environ.get("RETOUCH_NO_FIELD_MEMO") == "1"


class _FieldMemo:
    """Một ô memo K=1 cho tiến trình — khuôn y hệt `color._DoanMemo`."""

    __slots__ = ("lock", "key", "arr")

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.key: "tuple | None" = None
        self.arr: "np.ndarray | None" = None


_FIELD_MEMO = _FieldMemo()


def _field_memo(shape: "tuple[int, int]", p: VignetteParams) -> np.ndarray:
    """
    `field(shape, p)` qua memo. Mảng trả có thể CHỈ-ĐỌC — `apply` không ghi vào nó: nhánh
    `highlights > 0` sinh mảng mới (`g = 1.0 + (g−1.0)·…`), phép nhân cuối cũng vậy; test
    ghi-thử ném `ValueError` nằm ở tests/test_roi_brush.py.

    Params chứa NaN thì khoá `==` luôn sai (NaN != NaN) ⇒ MISS oan mỗi khung, không bao giờ
    HIT oan — đúng chiều an toàn.
    """
    h, w = int(shape[0]), int(shape[1])
    key = (h, w, dataclasses.astuple(p))
    dung_memo = (not _FIELD_MEMO_OFF) and h * w <= _FIELD_MEMO_MAX_PX
    if dung_memo:
        with _FIELD_MEMO.lock:
            if _FIELD_MEMO.arr is not None and _FIELD_MEMO.key == key:
                return _FIELD_MEMO.arr
    g = field((h, w), p)
    if dung_memo:
        g.setflags(write=False)
        with _FIELD_MEMO.lock:
            _FIELD_MEMO.key = key
            _FIELD_MEMO.arr = g
    return g


def apply(bgr: np.ndarray, p: VignetteParams | None) -> np.ndarray:
    """
    Áp vignette lên ảnh float32 BGR 0..1 ở GAMMA. Trả mảng mới, KHÔNG kẹp biên.

    `highlights` bảo vệ vùng sáng khỏi bị kéo tối. Nó tồn tại vì một lý do rất cụ thể: vignette
    làm tối đều tay sẽ dìm luôn những mảng sáng nằm ở góc — đèn nền, cửa sổ, tóc bắt sáng — và
    khi đó vùng tối trông như một tấm kính mờ dán lên ảnh chứ không như ánh sáng. Bảo vệ chúng
    lại thì vùng tối đọc ra là "ít ánh sáng tới đây hơn", đúng thứ mắt người chấp nhận.

    Áp bằng cách kéo hệ số về 1.0 theo độ sáng của chính pixel, chứ không phải bằng một phép trộn
    với ảnh gốc: trộn sẽ làm mất luôn cả phần chuyển tiếp và để lại một mép nhìn thấy được ở ranh
    giới vùng được bảo vệ.
    """
    if not touched(p):
        return bgr
    try:
        h, w = int(bgr.shape[0]), int(bgr.shape[1])
        hp = core.norm(p.highlights)
        # Gộp `clip → linear → (bảo vệ vùng sáng) → * g → gamma` vào MỘT lượt chia dải `pbands`:
        # tránh cấp 3–5 mảng 3 kênh toàn khung đồng thời (ở 24 MP giảm đỉnh RAM ~2,5 GB → ~450 MB,
        # trùng bit từng float với công thức toàn khung). Khổ nhỏ vẫn qua `_field_memo` để giữ tốc
        # độ kéo thanh trượt và hợp đồng chỉ-đọc trong `test_roi_brush.py`.
        g_full = _field_memo((h, w), p) if (not _FIELD_MEMO_OFF) and h * w <= _FIELD_MEMO_MAX_PX else None
        out = np.empty((h, w, bgr.shape[2]), dtype=np.float32)

        def _ap_dai(y0: int, y1: int) -> None:
            band = bgr[y0:y1]
            g = (g_full[y0:y1] if g_full is not None else _field_rows(h, w, y0, y1, p))[..., None]
            if hp > 0.0:
                lum = np.tensordot(band, _LUMA_BGR, axes=([2], [0])).astype(np.float32)
                # Chỉ bảo vệ vùng THẬT SỰ sáng. Ngưỡng 0.55 và bình phương để đuôi mảnh: bảo vệ tràn
                # xuống tông da là vignette biến mất đúng chỗ khuôn mặt, tức mất hẳn tác dụng dẫn mắt.
                k = np.clip((lum - 0.55) / 0.45, 0.0, 1.0)
                g = 1.0 + (g - 1.0) * (1.0 - (hp * k * k)[..., None])
            # TUYẾN TÍNH — xem đầu file. Nhân trên gamma làm vặn đường cong thay vì làm tối.
            lin = core._linear_band(np.clip(band.astype(np.float32, copy=False), 0.0, 1.0))
            lin *= g
            out[y0:y1] = core._gamma_band(lin)

        # Khổ xuất lớn (> 2,3 MP) chia lát 256 hàng và chạy song song theo lô nhỏ (≤ 4 lát/lượt)
        # để vừa tận dụng đa nhân (~4× nhanh hơn đơn luồng) vừa khóa chặt đỉnh RAM (~450 MB thay vì 2,5 GB).
        if h * w > _FIELD_MEMO_MAX_PX:
            buoc = 256
            lats = [(y0, min(h, y0 + buoc)) for y0 in range(0, h, buoc)]
            if getattr(core._IN_BAND, "on", False) or len(lats) <= 1:
                for y0, y1 in lats:
                    _ap_dai(y0, y1)
            else:
                def _chay(cap: tuple[int, int]) -> None:
                    core._IN_BAND.on = True
                    try:
                        _ap_dai(cap[0], cap[1])
                    finally:
                        core._IN_BAND.on = False
                lo = max(1, min(4, core.POOL._max_workers))
                for i in range(0, len(lats), lo):
                    list(core.POOL.map(_chay, lats[i:i + lo]))
        else:
            core.pbands(_ap_dai, h)
        return out
    except Exception:
        return bgr
