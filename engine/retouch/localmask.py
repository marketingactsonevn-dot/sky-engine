"""
CỌ TÔ HIỆU ỨNG CỤC BỘ — model mask CHUNG cho MỌI nhóm (P0 đợt 9, Đại ca ra lệnh 02/08).

Founding decision (Boss): design ONE shared mask model from the start — the effect brush and the
Design brush "share exactly one thing: a brushed raster mask", and a wrong design in the first group
would mean rewriting every later group. So the schema is FLAT and every stroke carries its group name:

    local.strokes = [ MaskStroke{group:"sharpen", radius, points, enabled, erase}, … ]

Nhóm thứ hai/ba/mười về sau là **0 dòng schema mới** — chỉ thêm một lời gọi `build()` ở stage
tương ứng trong `pipeline.apply` theo đúng khuôn ba dòng của nhóm đầu (sharpen).

NGỮ NGHĨA — đúng trực giác Adjustment Brush:
  · KHÔNG có nét nào cho nhóm → trả None → stage áp TOÀN KHUNG như hôm nay (bit-identical);
  · có nét TÔ THÊM (erase=False) → hiệu ứng CHỈ áp trong hợp các nét;
  · chỉ có nét TÔ BỚT (erase=True) → hiệu ứng toàn khung TRỪ vùng bớt;
  · có cả hai → hợp(thêm) × (1 − hợp(bớt)).

Bộ dựng mask TỪNG NÉT tái dùng nguyên `healing._stroke_mask` — đường liền `polylines` LINE_AA
shift=4, không phải chuỗi đĩa (bài học đã trả giá bên đó, đừng chép lại bằng circle). Toạ độ
nét là tỉ lệ 0..1 theo `brushStrokes.ts` — cùng chuẩn heal/liquify, nên preview 1600 và export
45 MP cho CÙNG một mask theo nghĩa tỉ lệ (bất biến độ phân giải nằm ngay trong đơn vị).
"""
from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

from . import healing
from .localadj import LocalLayer


@dataclass
class MaskStroke:
    """MỘT nét cọ hiệu ứng. Dataclass để xoá/tắt từng nét — cùng lệ `HealStroke`."""

    #: Nhóm hiệu ứng nét này thuộc về — ĐÚNG id nhóm UI ("sharpen", "noise", …). Tên lạ không
    #: ném: nét nằm im cho tới ngày nhóm đó có lời gọi `build()` — preset bản sau mở ở bản
    #: trước không được nổ.
    group: str = ""
    #: Bán kính cọ theo tỉ lệ CẠNH DÀI ảnh — cùng đơn vị `HealStroke.radius`.
    radius: float = 0.03
    #: Danh sách PHẲNG [x0,y0, x1,y1, …] tỉ lệ 0..1 — cùng chuẩn `brushStrokes.ts`.
    points: list[float] = field(default_factory=list)
    enabled: bool = True
    #: Nét TÔ BỚT — khoét hiệu ứng ra khỏi vùng (mặt nạ nhân với 1 − nét này).
    erase: bool = False


@dataclass
class LocalParams:
    """Túi nét cọ cục bộ của CẢ cây params — mọi nhóm chung một danh sách phẳng."""

    strokes: list[MaskStroke] = field(default_factory=list)
    #: LỚP CHỈNH CỤC BỘ gradient/tròn, mỗi lớp một bộ thanh riêng (HM-RT-08) — xem `localadj.py`. Trường
    #: CUỐI, mặc định rỗng ⇒ ảnh/phiên/preset cũ đọc lên y như trước. Cùng túi với nét cọ vì cùng luật:
    #: toạ độ tỉ lệ ở khung chưa biến đổi, lưu theo TỪNG ẢNH, vào khoá đoạn chân dung
    #: (`pipeline._local_key_prefix` giữ TRỌN trường này).
    layers: list[LocalLayer] = field(default_factory=list)


def strokes_for(p: "LocalParams | None", group: str) -> list[MaskStroke]:
    """Nét SỐNG của một nhóm. Trả [] khi không có gì — người gọi khỏi phòng thủ None."""
    if p is None:
        return []
    return [s for s in getattr(p, "strokes", []) or []
            if s.enabled and s.group == group and len(s.points) >= 2]


def build(shape: tuple[int, int], strokes: list[MaskStroke]) -> np.ndarray | None:
    """
    Gộp các nét của MỘT nhóm thành một mask float32 0..1 cỡ `shape`, hoặc None = toàn khung.

    `max` giữa các nét cùng loại (hai nét đè nhau không cộng quá 1), nhân giữa hai loại.
    """
    if not strokes:
        return None
    add: np.ndarray | None = None
    ers: np.ndarray | None = None
    for s in strokes:
        got = healing._stroke_mask(shape, s)
        if got is None:
            continue
        m, box, _ = got
        if s.erase:
            if ers is None:
                ers = np.zeros(shape, np.float32)
            np.maximum(ers[box], m, out=ers[box])
        else:
            if add is None:
                add = np.zeros(shape, np.float32)
            np.maximum(add[box], m, out=add[box])
    if add is None and ers is None:
        return None
    base = add if add is not None else np.ones(shape, np.float32)
    if ers is not None:
        base = base * (1.0 - ers)
    return base


def blend(base: np.ndarray, effected: np.ndarray,
          mask: np.ndarray | None) -> np.ndarray:
    """`effected` nguyên khi không mask; có mask thì trộn TỪNG PIXEL — khuôn `master_amount`."""
    if mask is None:
        return effected
    return base + (effected - base) * mask[..., None]


# =================================================================================================
# MASK HỘP BAO — bản dùng cho các nhóm chạy TRONG VÒNG LẶP KHUÔN MẶT
# =================================================================================================
# Vì sao có bản thứ hai chứ không dùng thẳng `build()` ở trên: bốn nhóm da (Blemish · Wrinkle ·
# Skin · Tone) không chạy một lần trên khung mà chạy MỘT LẦN CHO MỖI KHUÔN MẶT, trên MẢNH CẮT
# quanh mặt. Gọi `build()` ở đó thì mỗi mặt × mỗi nhóm cấp phát một mảng float32 CỠ KHUNG: ở ảnh
# xuất 45 MP đó là 180 MB một lần, và một ảnh hai mặt bốn nhóm là 1,4 GB đi qua RAM cho một thứ
# mà 99% là số 0.
#
# Bản này giữ ĐÚNG hộp bao các nét, cộng một hằng số cho phần ngoài hộp — nét cọ là thứ người ta
# quệt trên một phần khuôn mặt, không phải trên cả tấm ảnh. ĐO THẬT trên demo_train_1 ở khổ gốc
# 5464×8192 (44,8 MP), một mặt, nét vắt ngang 45% bề rộng mặt, bốn nhóm đều có nét:
#     build()        4 × 179 MB = 716 MB · 59,0 ms
#     build_boxed()  4 ×  18,9 MB = 75,5 MB · 17,7 ms      → 9,5× ít RAM, 3,3× nhanh hơn
# và con số của `build()` còn nhân thêm với SỐ KHUÔN MẶT, còn con số ở đây thì không.
#
# Toạ độ của mask là toạ độ KHUNG ĐẦY ĐỦ (nét cọ là của CẢ ẢNH, không thuộc khuôn mặt nào), nên
# nó dựng MỘT LẦN rồi mọi khuôn mặt dùng chung — `blend_win` tự cắt phần giao với mảnh cắt đang
# xử lý. Đó cũng chính là điều bảo đảm nét vẽ lên mặt A không dính sang mặt B: hai mặt có hai hộp
# cắt khác nhau, và phần giao của hộp nét với hộp mặt B là rỗng.


@dataclass
class BoxedMask:
    """Mask một nhóm, chỉ giữ HỘP BAO các nét — phần ngoài hộp là một hằng số."""

    #: float32 0..1, cỡ đúng hộp bao.
    data: np.ndarray
    #: Vị trí hộp trong KHUNG ĐẦY ĐỦ (cùng hệ với `_crop_for`).
    box: tuple[slice, slice]
    #: Giá trị mask NGOÀI hộp: 0.0 khi có nét tô thêm (ngoài nét = không hiệu ứng), 1.0 khi chỉ
    #: có nét tô bớt (ngoài nét = hiệu ứng đầy đủ). Đúng hai ngữ nghĩa của `build()` ở trên.
    outside: float


def build_boxed(shape: tuple[int, int], strokes: list[MaskStroke]) -> "BoxedMask | None":
    """Như `build()` nhưng chỉ cấp phát hộp bao. None = toàn khung, y hệt `build()`."""
    if not strokes:
        return None
    got = []
    for s in strokes:
        r = healing._stroke_mask(shape, s)
        if r is not None:
            got.append((r[0], r[1], bool(s.erase)))
    if not got:
        return None
    y0 = min(b[0].start for _, b, _ in got)
    y1 = max(b[0].stop for _, b, _ in got)
    x0 = min(b[1].start for _, b, _ in got)
    x1 = max(b[1].stop for _, b, _ in got)
    hw = (y1 - y0, x1 - x0)
    add: np.ndarray | None = None
    ers: np.ndarray | None = None
    for m, b, erase in got:
        sl = (slice(b[0].start - y0, b[0].stop - y0), slice(b[1].start - x0, b[1].stop - x0))
        if erase:
            if ers is None:
                ers = np.zeros(hw, np.float32)
            np.maximum(ers[sl], m, out=ers[sl])
        else:
            if add is None:
                add = np.zeros(hw, np.float32)
            np.maximum(add[sl], m, out=add[sl])
    outside = 0.0 if add is not None else 1.0
    base = add if add is not None else np.ones(hw, np.float32)
    if ers is not None:
        base = base * (1.0 - ers)
    return BoxedMask(base, (slice(y0, y1), slice(x0, x1)), outside)


def blend_win(base: np.ndarray, effected: np.ndarray, bm: "BoxedMask | None",
              box: "tuple[slice, slice] | None" = None) -> np.ndarray:
    """
    Trộn cho MỘT CỬA SỔ của khung — `base`/`effected` là mảnh cắt nằm ở `box` trong khung đầy đủ.

    `box=None` nghĩa là cửa sổ CHÍNH LÀ cả khung (dùng cho lời gọi toàn khung như `unify_body`).

    Không nét nào (`bm is None`) → trả THẲNG `effected`: đường cũ trùng bit, không một phép nhân
    nào chen vào. Cửa sổ không chạm nét nào → trả thẳng `base` hoặc `effected` theo `outside`,
    cũng không đụng tới một pixel — mặt B ở đầu kia tấm ảnh không trả một đồng nào cho nét vẽ ở
    mặt A.
    """
    if bm is None or effected is base:
        return effected
    h, w = base.shape[:2]
    wy0 = 0 if box is None else int(box[0].start)
    wx0 = 0 if box is None else int(box[1].start)
    by, bx = bm.box
    iy0, iy1 = max(by.start, wy0), min(by.stop, wy0 + h)
    ix0, ix1 = max(bx.start, wx0), min(bx.stop, wx0 + w)
    if iy1 <= iy0 or ix1 <= ix0:
        return effected if bm.outside >= 1.0 else base
    res = (effected if bm.outside >= 1.0 else base).copy()
    ws = (slice(iy0 - wy0, iy1 - wy0), slice(ix0 - wx0, ix1 - wx0))
    ms = (slice(iy0 - by.start, iy1 - by.start), slice(ix0 - bx.start, ix1 - bx.start))
    b, e = base[ws], effected[ws]
    res[ws] = b + (e - b) * bm.data[ms][..., None]
    return res


# =================================================================================================
# MASK CÓ THỨ TỰ — nền CHUNG của cọ Bảo vệ (MASK-01), cọ sửa mask tóc con (HAIR-01) và vùng
# đóng băng của Liquify (RS-02).  SHARED-C, 18/09.
# =================================================================================================
# `build()`/`build_boxed()` ở trên là KHÔNG thứ tự: hợp(thêm) × (1 − hợp(bớt)), tức một nét TÔ
# BỚT thắng MỌI nét tô thêm, kể cả nét vẽ SAU nó. Với cọ hiệu ứng thì đó là ngữ nghĩa đã giao và
# bảy nhóm cũ phải giữ trùng bit — nên hai hàm ấy KHÔNG đổi một chữ. Nhưng với một mask mà người
# dùng «tô rồi sửa» (bảo vệ → bỏ bảo vệ một góc → bảo vệ lại) thì thứ tự CHÍNH LÀ ý định: nét
# sau cùng phải thắng. Luật, theo đúng thứ tự trong `local.strokes`:
#
#     nét THÊM m:  M ← max(M, m)            nét BỚT m:  M ← M · (1 − m)            M₀ = 0
#
# SỬA MỘT MASK CÓ SẴN D (mask detector tóc con) bằng cùng dãy nét: D ← max(D, m) / D ← D·(1 − m).
# Không phải dựng lại dãy phép trên từng D: quy nạp theo từng nét cho
#
#     D_cuối = max(D · K, A)        với  A = mask có thứ tự dựng từ 0 (luật trên),
#                                        K = Π (1 − m_bớt)   — tích MỌI nét bớt.
#
# (thêm: max(max(DK, A), m) = max(DK, max(A, m)); bớt: max(DK, A)(1−m) = max(DK(1−m), A(1−m)) vì
# 1−m ≥ 0.) Nên MỘT lượt dựng cho ra cặp (A, K) và áp lên bao nhiêu cửa sổ của D cũng được —
# `apply_edits` là chủ DUY NHẤT của phép đó, pipeline và lớp phủ «stray» gọi chung một hàm thì
# không có đường nào để hai bên lệch nhau.

#: Id nhóm GIẢ của cọ Bảo vệ trong `local.strokes` — `erase=True` nghĩa là BỎ bảo vệ. Không có
#: `GroupDef` nào mang id này; nó không phải một hiệu ứng mà là mặt nạ nhân vào hiệu ứng khác.
PROTECT_GROUP = "protect"

#: Các nhóm NGHE THEO cọ Bảo vệ. Chỉ các phép «dọn da» — audit MASK-01 nói thẳng: phơi sáng /
#: tông màu KHÔNG được âm thầm thừa hưởng mặt nạ bảo vệ của việc dọn da. Nên 'tone', 'sharpen',
#: 'noise.*', makeup, restore, heal (nét vá tay là lệnh trực tiếp của người dùng) đứng NGOÀI.
#:
#: 'cleanup' có mặt ở đây vì nó ĐÚNG LÀ dọn da, nhưng nó nghe theo bằng ĐƯỜNG KHÁC: mask của nó
#: là mask DETECTOR, nên bảo vệ đi thẳng vào mask ấy qua `apply_edits(..., protect=…)` chứ không
#: qua `lmask('cleanup')`. Gọi `lmask('cleanup')` là một lỗi — nó sẽ hiểu nét cọ 'cleanup' theo
#: nghĩa TRỘN HIỆU ỨNG (bảy nhóm cũ) trong khi nghĩa thật là SỬA MASK, hai thứ ngược nhau ở nét
#: tô bớt: trộn-hiệu-ứng hiểu «đừng áp ở đây», sửa-mask hiểu «đây không phải tóc con».
PROTECT_SCOPE: tuple[str, ...] = ("blemish", "wrinkle", "skin", "cleanup", "texture")

#: Id nhóm panel của thanh «Stray Hair Removal» — nhóm DUY NHẤT có ngữ nghĩa SỬA MASK (HAIR-01,
#: 18/09). Nét của nó không trộn hiệu ứng: nó cộng/trừ vào chính mask mà detector tóc con dựng
#: ra, nên «tô thêm» = «chỗ này cũng là tóc con, vá đi» và «tô bớt» = «sợi này tôi muốn giữ».
CLEANUP_GROUP = "cleanup"

#: Mép mềm của cọ sửa mask tóc con: KHÔNG có, và đây là một lựa chọn chứ không phải chỗ quên.
#: Khác cọ Bảo vệ (mép cứng để lại bậc sáng vì nó ngồi GIỮA vùng đang bị sửa mạnh), cọ này nói
#: «vá đúng chỗ tôi tô» — nới thêm 0,5 r ra ngoài là vá lem sang phông/da mà người dùng không
#: hề tô tới. Và `strayhair.remove` đã có mép mềm của riêng nó: nó trộn theo GIÁ TRỊ mask
#: (`core.blend(src, repaired, soft, strength)`) và nong lõi cứng thêm 0,008 IPD trước khi vá,
#: nên biên vá không phải một bậc nhị phân dù mask vào là nhị phân.
CLEANUP_FEATHER = 0.0


#: MÉP MỀM của cọ Bảo vệ: dải dốc rộng 0,5 × bán kính CỦA CHÍNH NÉT ĐÓ, mềm RA NGOÀI vòng cọ
#: (xem `_mem_mep`). Vì sao cần, ĐO 18/09 trên demo_train_19 @1600, đĩa bảo vệ r = 22 px quanh
#: nốt ruồi, công thức mạnh (freq_sep 80 · even 50 · clarity 40 · grain tay 20): mép AA-cứng của
#: `_stroke_mask` để lại bậc sáng +0,41 → +1,72/255 trên đúng MỘT pixel quanh đĩa, cộng một cái
#: đĩa da KHÔNG hạt nằm giữa vùng da có hạt — mắt đọc ra ngay một hình tròn. Có mép mềm: +0,07 →
#: +0,62 → +0,98 trải trên ~11 px. Cọ hiệu ứng (bảy nhóm cũ) không mắc vì người dùng tô chúng
#: LÊN vùng muốn sửa; cọ Bảo vệ thì luôn nằm GIỮA vùng đang bị sửa mạnh nhất.
#: Theo bán kính nét chứ không theo cạnh ảnh: cọ nhỏ (0,5% cạnh dài) mà mềm theo cạnh ảnh là
#: mềm gấp mấy lần chính nó. Tỉ lệ ⇒ bất biến độ phân giải, preview 1600 và bản xuất 45 MP
#: cùng một hình.
PROTECT_FEATHER = 0.5


def _mem_mep(m: np.ndarray, rp: float, feather: float) -> np.ndarray:
    """
    Làm mềm mép một nét RA NGOÀI: giữ nguyên nét cứng, đắp thêm một dải dốc smoothstep rộng
    `feather`·r tính theo KHOẢNG CÁCH tới phần đã tô. Phần đã tô vẫn là 1.0 ĐÚNG TỪNG BIT (lõi
    bảo vệ phải trùng bit ảnh gốc — `1 − 1.0 == 0.0`), còn mềm ĐỐI XỨNG bằng blur thì lõi co
    vào: người dùng tô vừa khít nốt ruồi mà mép nốt ruồi chỉ được bảo vệ một nửa. (Bản thử đầu
    `min(2·blur, 1)` cũng hỏng đúng chỗ đó ở đầu nét TRÒN: mép lồi có blur < 0,5 nên 2·blur < 1
    ngay trong vòng cọ.) Hộp của `_stroke_mask` đã chừa lề `QUICK_PAD`·r = 2r ≥ dải dốc nên
    không phải nới hộp.
    """
    w = float(feather) * float(rp)
    if w < 1.5:
        return m
    d = cv2.distanceTransform((m < 0.5).astype(np.uint8), cv2.DIST_L2, 5)
    t = np.clip(1.0 - d / np.float32(w), 0.0, 1.0)
    return np.maximum(m, t * t * (3.0 - 2.0 * t)).astype(np.float32)


@dataclass
class OrderedEdits:
    """Cặp (A, K) của một dãy nét CÓ THỨ TỰ — xem khối ghi chú trên. Cùng hệ toạ độ KHUNG."""

    #: A — mask có thứ tự dựng từ 0; `outside` = 0.0. None khi không nét THÊM nào sống.
    add: "BoxedMask | None"
    #: K — tích (1 − nét bớt); `outside` = 1.0. None khi không nét BỚT nào sống.
    keep: "BoxedMask | None"


def build_edits(shape: tuple[int, int], strokes: list[MaskStroke],
                feather: float = 0.0, add_gate=None) -> "OrderedEdits | None":
    """
    Dựng cặp (A, K) theo ĐÚNG thứ tự danh sách. None = không nét nào sống (đường cũ trùng bit).

    `feather` > 0 làm mềm mép TỪNG nét ra ngoài theo bán kính của chính nó (`_mem_mep`) TRƯỚC
    khi ghép — nét bỏ-bảo-vệ mềm khoét một lỗ mềm, không để lại vành cứng bên trong vùng bảo vệ.

    `add_gate(box) -> ndarray 0..1` (tuỳ chọn) nhân vào TỪNG nét TÔ THÊM, trên hộp CỦA CHÍNH
    NÉT ẤY. Hộp của từng nét chứ không phải hộp chung là một quyết định có lý do: cổng của
    `strayhair` lấy ngưỡng từ THỐNG KÊ CỦA CỬA SỔ, nên gộp hai nét ở hai đầu ảnh vào một hộp là
    lấy thống kê của cả vùng giữa — tô thêm nét thứ hai ở góc kia làm nét thứ nhất đổi kết quả.
    Nét TÔ BỚT KHÔNG qua cổng: «giữ sợi này lại» là một lời từ chối, nó phải luôn được nghe.
    """
    got = []
    for s in strokes or []:
        r = healing._stroke_mask(shape, s)
        if r is not None:
            m = _mem_mep(r[0], r[2], feather) if feather > 0.0 else r[0]
            if add_gate is not None and not s.erase:
                g = np.asarray(add_gate(r[1]), np.float32)
                if g.shape != m.shape:
                    # Cổng là một lớp AN TOÀN — lệch khổ thì khớp lại bằng nội suy chứ KHÔNG bỏ
                    # qua: «tính không được thì thôi» là đúng cái kiểu hỏng im lặng phải tránh.
                    g = cv2.resize(g, (m.shape[1], m.shape[0]), interpolation=cv2.INTER_LINEAR)
                m = m * np.clip(g, 0.0, 1.0)
            got.append((m, r[1], bool(s.erase)))
    if not got:
        return None
    y0 = min(b[0].start for _, b, _ in got)
    y1 = max(b[0].stop for _, b, _ in got)
    x0 = min(b[1].start for _, b, _ in got)
    x1 = max(b[1].stop for _, b, _ in got)
    hw = (y1 - y0, x1 - x0)
    a: np.ndarray | None = None
    k: np.ndarray | None = None
    for m, b, erase in got:
        sl = (slice(b[0].start - y0, b[0].stop - y0), slice(b[1].start - x0, b[1].stop - x0))
        if erase:
            if k is None:
                k = np.ones(hw, np.float32)
            k[sl] *= (1.0 - m)
            if a is not None:
                a[sl] *= (1.0 - m)
        else:
            if a is None:
                a = np.zeros(hw, np.float32)
            np.maximum(a[sl], m, out=a[sl])
    box = (slice(y0, y1), slice(x0, x1))
    return OrderedEdits(None if a is None else BoxedMask(a, box, 0.0),
                        None if k is None else BoxedMask(k, box, 1.0))


def build_ordered_boxed(shape: tuple[int, int], strokes: list[MaskStroke],
                        feather: float = 0.0) -> "BoxedMask | None":
    """
    Mask CÓ THỨ TỰ dựng từ 0 (vế A): thêm → max, bớt → nhân (1 − m), nét SAU thắng nét trước.

    None khi không nét THÊM nào sống — chỉ có nét bớt trên nền 0 thì vẫn là 0, và trả None để
    người gọi đi đúng đường cũ trùng bit thay vì nhân với một mảng toàn 0.
    """
    ed = build_edits(shape, strokes, feather)
    return None if ed is None else ed.add


def build_protect(shape: tuple[int, int], p: "LocalParams | None") -> "BoxedMask | None":
    """
    Mask BẢO VỆ của người dùng — MỘT cửa cho pipeline, lớp phủ mask tóc (`hairrestore`) và bộ
    kiểm, để «vùng bảo vệ» không bao giờ có hai định nghĩa (nhóm nào, thứ tự nào, mép mềm bao
    nhiêu). None = ảnh không có vùng bảo vệ nào.
    """
    return build_ordered_boxed(shape, strokes_for(p, PROTECT_GROUP), PROTECT_FEATHER)


def build_cleanup(shape: tuple[int, int], p: "LocalParams | None") -> "OrderedEdits | None":
    """
    Nét SỬA MASK tóc con của người dùng, CHƯA QUA CỔNG — dạng hình học thuần.

    ĐƯỜNG SẢN XUẤT KHÔNG GỌI HÀM NÀY. Cả ba nơi cầm mask tóc con (hai nhánh của
    `pipeline.apply` và lớp «stray» của `hairrestore.mask_overlay`) gọi `strayhair.user_edits`,
    tức hàm này CỘNG cổng «ở đây có sợi không» — thiếu cổng thì một nét cọ cỡ mặc định quét dọc
    chân tóc biến mái tóc thành một vũng da nhoè (xem `strayhair.ADD_LINE_KERNEL`).

    Hàm này còn ở đây vì nó là ĐỐI CHỨNG: các ca kiểm dựng lại «bản không cổng» bằng nó để phép
    thử ĐỎ trên mã cũ và XANH trên mã mới. None = ảnh không có nét nào.
    """
    return build_edits(shape, strokes_for(p, CLEANUP_GROUP), CLEANUP_FEATHER)


def has_add(edits: "OrderedEdits | None") -> bool:
    """Dãy nét này có tô THÊM không — tức có chỗ nào người dùng bảo «đây cũng là tóc con»."""
    return edits is not None and edits.add is not None


# Cổng tô THÊM tính trên hộp TỪNG NÉT (`add_gate` của `build_edits`), KHÔNG gộp cả hộp: gộp hộp
# làm ngưỡng thống kê của nét này phụ thuộc chỗ người dùng tô nét kia.


def _giao(bm: BoxedMask, h: int, w: int, box: "tuple[slice, slice] | None"):
    """Phần giao của hộp mask với một cửa sổ → (lát trong cửa sổ, lát trong mask) hoặc None."""
    wy0 = 0 if box is None else int(box[0].start)
    wx0 = 0 if box is None else int(box[1].start)
    by, bx = bm.box
    iy0, iy1 = max(by.start, wy0), min(by.stop, wy0 + h)
    ix0, ix1 = max(bx.start, wx0), min(bx.stop, wx0 + w)
    if iy1 <= iy0 or ix1 <= ix0:
        return None
    return ((slice(iy0 - wy0, iy1 - wy0), slice(ix0 - wx0, ix1 - wx0)),
            (slice(iy0 - by.start, iy1 - by.start), slice(ix0 - bx.start, ix1 - bx.start)))


def apply_edits(mask_win: np.ndarray, box: "tuple[slice, slice] | None" = None,
                edits: "OrderedEdits | None" = None,
                protect: "BoxedMask | None" = None) -> np.ndarray:
    """
    Sửa MỘT CỬA SỔ của một mask có sẵn (mask detector) bằng nét người dùng rồi nhân (1 − Bảo vệ):

        D' = max(D · K, A) · (1 − P)

    `mask_win` nằm ở `box` trong khung đầy đủ (`None` = chính là cả khung) — cùng hợp đồng
    `blend_win`. KHÔNG BAO GIỜ ghi vào `mask_win`: mask detector sống trong memo của `MaskCache`,
    ghi đè nó là nét cọ hôm nay thành mask «gốc» của khung sau. Không có gì chạm cửa sổ → trả
    ĐÚNG object vào (trùng bit, không một phép nhân nào chen vào đường cũ).
    """
    h, w = mask_win.shape[:2]
    out = mask_win
    if edits is not None and edits.keep is not None:
        g = _giao(edits.keep, h, w, box)
        if g is not None:
            out = np.array(out, np.float32, copy=True)
            out[g[0]] *= edits.keep.data[g[1]]
    if edits is not None and edits.add is not None:
        g = _giao(edits.add, h, w, box)
        if g is not None:
            if out is mask_win:
                out = np.array(out, np.float32, copy=True)
            np.maximum(out[g[0]], edits.add.data[g[1]], out=out[g[0]])
    if protect is not None:
        g = _giao(protect, h, w, box)
        if g is not None:
            if out is mask_win:
                out = np.array(out, np.float32, copy=True)
            out[g[0]] *= (1.0 - protect.data[g[1]])
    return out


def combine_protect(bm: "BoxedMask | None", protect: "BoxedMask | None") -> "BoxedMask | None":
    """
    Nhân (1 − P) vào mask HIỆU ỨNG của một nhóm nằm trong `PROTECT_SCOPE`.

    · không Bảo vệ → trả ĐÚNG `bm` (kể cả None): công thức cũ không có nét 'protect' đi đúng
      object cũ, trùng bit;
    · nhóm không có nét (`bm` None = toàn khung) → (1 − P) trên hộp của P, NGOÀI hộp = 1.0 —
      không cấp phát gì cỡ khung (ở 45 MP một mảng cỡ khung là 180 MB, xem số đo ở `BoxedMask`);
    · nhóm có nét thêm (ngoài = 0) → nhân trong phần giao, hộp giữ nguyên;
    · nhóm chỉ có nét bớt (ngoài = 1) → hộp HỢP của hai bên, vì cả hai đều khoét từ nền 1.
    """
    if protect is None:
        return bm
    inv = 1.0 - protect.data
    if bm is None:
        return BoxedMask(inv, protect.box, 1.0)
    (by, bx), (py, px) = bm.box, protect.box
    if bm.outside < 1.0:
        iy0, iy1 = max(by.start, py.start), min(by.stop, py.stop)
        ix0, ix1 = max(bx.start, px.start), min(bx.stop, px.stop)
        if iy1 <= iy0 or ix1 <= ix0:
            return bm
        data = bm.data.copy()
        data[iy0 - by.start:iy1 - by.start, ix0 - bx.start:ix1 - bx.start] *= \
            inv[iy0 - py.start:iy1 - py.start, ix0 - px.start:ix1 - px.start]
        return BoxedMask(data, bm.box, bm.outside)
    y0, y1 = min(by.start, py.start), max(by.stop, py.stop)
    x0, x1 = min(bx.start, px.start), max(bx.stop, px.stop)
    data = np.ones((y1 - y0, x1 - x0), np.float32)
    data[by.start - y0:by.stop - y0, bx.start - x0:bx.stop - x0] = bm.data
    data[py.start - y0:py.stop - y0, px.start - x0:px.stop - x0] *= inv
    return BoxedMask(data, (slice(y0, y1), slice(x0, x1)), 1.0)
