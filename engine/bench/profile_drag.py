#!/usr/bin/env python3
"""
Đo XEM 523–655 ms CỦA MỘT LẦN KÉO SLIDER ĐI ĐÂU — và không tối ưu gì cả.

    engine/.venv/bin/python bench/profile_drag.py                # cả 4 ảnh, preview + export
    engine/.venv/bin/python bench/profile_drag.py --only preview # bỏ đường 45 MP (nhanh hơn nhiều)
    engine/.venv/bin/python bench/profile_drag.py --photos 1     # một ảnh, để thử nhanh
    engine/.venv/bin/python bench/profile_drag.py --json out.json
    engine/.venv/bin/python bench/profile_drag.py --check        # NGÂN SÁCH (HM-KT-11) — bench/ngan_sach.py

=================================================================================================
VÌ SAO FILE NÀY TỒN TẠI, VÀ VÌ SAO NÓ KHÔNG ĐƯỢC SỬA MỘT DÒNG NÀO CỦA ENGINE
=================================================================================================
Hướng đã chốt là đưa việc "mỗi lần kéo" lên GPU. Viết shader trước khi biết thời gian nằm ở đâu
là cách nhanh nhất để tối ưu đúng 8% chi phí rồi ngạc nhiên vì không nhanh lên. Nên file này chỉ
ĐO, và nó đo bằng cách BỌC hàm (monkeypatch tại thời điểm chạy) chứ không chèn `time.perf_counter`
vào module thật:

  · engine giữ nguyên từng byte — bảy agent khác đang sửa cùng repo, và một dòng đo lẫn vào
    `pipeline.py` là một xung đột merge cộng một chi phí vĩnh viễn trên đường nóng nhất;
  · bọc hàm đo được CẢ CÂY GỌI: mỗi lần vào/ra ghi một mốc thời gian, hậu xử lý dựng lại cây và
    trừ thời gian con ra khỏi cha, nên "self" của một tầng không bao giờ chứa thời gian của tầng
    dưới. Con số cộng lại đúng bằng tổng thật, và phần KHÔNG thuộc hàm nào (bản sao khung, dán
    mảnh cắt, clip cuối) hiện ra thành một dòng "residual" thay vì biến mất.

CHI PHÍ CỦA CHÍNH PHÉP ĐO: đo được 0.70 µs mỗi lần bọc (in ra ở dòng đầu mỗi phiên). Với ~55 lời
gọi mỗi khung thì tổng ~0.04 ms. Và không phải tin lời: dòng `TOTAL không bọc` chạy lại ĐÚNG lời
gọi đó mà không bọc gì — lệch đo được +2.0%, tức máy đo không bóp méo thứ nó đo.

=================================================================================================
BA CỘT, VÀ ĐÓ LÀ TOÀN BỘ Ý ĐỒ CỦA BẢNG
=================================================================================================
    open      chạy MỘT LẦN khi mở ảnh (`Session.__init__` + `warm()`). Không nằm trong độ trễ
              kéo slider. Ghi ra để thấy nó ĐÃ được giấu đi, chứ không phải để cộng vào.
    first     lần render ĐẦU sau khi mở — trả nốt phần `MaskCache` lười (ridge Frangi, 21 mask
              vùng). Người dùng gặp đúng một lần cho mỗi ảnh.
    drag      MIN của N lần render tiếp theo. ĐÂY LÀ CON SỐ DUY NHẤT ĐÁNG TỐI ƯU.
              Min chứ không phải trung vị — xem `_agg`, và xem `load average` in ở đầu
              mỗi phiên đo: máy này đang chạy bảy agent, nhiễu CPU tới 2.5×.

Một stage "rẻ" ở cột `drag` nhưng đắt ở cột `open` KHÔNG phải ứng viên GPU: nó đã được cache rồi.
Trộn hai cột lại là cách chắc chắn nhất để chọn nhầm thứ cần port.

=================================================================================================
PHÂN LOẠI (a) / (b) / (c) — Ở CUỐI FILE, TRONG `VERDICT`
=================================================================================================
    (a) mỗi pixel độc lập, không rẽ nhánh  → shader thắng lớn
    (b) đã nằm gọn trong MỘT lời gọi OpenCV vốn đã SIMD + đa luồng → còn rất ít để lấy
    (c) tuần tự / rẽ nhánh / phụ thuộc dữ liệu (dò contour, connected component, thống kê từng
        blob) → port GPU là viết lại, và có thật khả năng CHẬM HƠN

=================================================================================================
KẾT QUẢ ĐO NGÀY 29/07 — bốn ảnh, preview 1600px, preset `realistic()`, min qua 5 lần
=================================================================================================
Bảng đầy đủ + kế hoạch hành động: **`bench/GPU-PLAN.md`**. Tóm tắt để không phải mở file đó:

    ảnh          IPD  hộp mặt    DRAG   chuỗi màu   MLS solve   TRẦN nếu (a)→0
    _03062026   329.5     74%   1024.7    292.5       220.3          291.6
    _09072026   182.2     27%    853.9    325.2       254.3          129.8
    _16062026   187.9     27%    852.8    315.8       224.9          136.8
    _24062026   193.4     30%    969.5      —           —            158.4

BA PHÁT HIỆN CỦA VÒNG NÀY, không có trong bảng 28/07:

  1. In that run `reshape.displacement` (232–272 ms) re-ran on every slider drag: the `mls` column of
     the "what re-runs on drag" table was 1 in all ten rows, on all four photos. It is a pure function
     of (shape, face, ReshapeParams, tuning), so it is now memoised: `reshape._DISP_MEMO` keys the
     field on exactly those inputs, and `_GROUP_ONE_MEMO` keys each reshape group on its own
     parameters. Dragging Temperature reuses the field; dragging one reshape slider re-solves only
     its group. Rerun `--only preview` for current numbers.
  2. `mls_rigid` là NumPy MỘT LUỒNG. Chia cho 10 luồng: 220.2 → 32.0 ms khi máy rảnh (6.8×),
     195.9 → 56.3 ms khi load average ≈ 20 (3.5×). Hệ số phụ thuộc tải máy; max|Δ| = 0.00e+00
     thì KHÔNG — nó bằng 0 ở mọi mức tải và mọi số luồng đã thử.
     Và nó KHÔNG phụ thuộc độ phân giải (lưới 192² cố định) — 220.3 ms ở preview, 249.7 ms ở
     export, tức gấp 26× số pixel mà chỉ đắt hơn 13%.
  3. Toàn bộ nhóm phép TỪNG PIXEL cũng một luồng. Chia dải ngang 10 luồng: 244.9 → 92.7 ms
     (2.64×) ở preview, 11.1 s → 2.5 s ở export, max|Δ| = 0. Đối chứng âm (`color.clarity`, có
     bán kính) để lại 2.59/255 tại đường nối dải — cột max|Δ| biết kêu.

  Và một cái KHÔNG: vận chuyển. HTTP loopback 1.9–4.9 ms, JPEG encode 11.9–15.4 ms, payload
  186–301 KB. Cộng với 5.0 ms giải mã trong Chrome (kế thừa 28/07) là ~19–25 ms trên ngân sách
  854–1025 ms, tức 2.0–2.4%. Không có gì để lấy ở đó.

=================================================================================================
KẾT QUẢ ĐO NGÀY 28/07 — GIỮ LẠI ĐỂ SO SÁNH (M1 Pro 10 nhân, load average 8–13)
=================================================================================================
Bốn ảnh demo, preview 1600px, preset `realistic()` (female + 12 thanh Camera Raw + 4 nhóm
tonecurve + reshape). Cột `drag` = min qua 9 lần:

    ảnh          IPD    hộp mặt   OPEN     FIRST    DRAG     màu   reshape  còn lại
    _03062026   329.5      74%   1253.1   1596.5   1160.1   291.0   242.6    626.5
    _09072026   182.2      27%    586.5    949.7    825.3   294.6   243.4    287.3
    _16062026   187.9      27%    598.5    900.2    813.4   293.1   246.0    274.3
    _24062026   193.4      30%    612.0    971.4    840.0   295.1   243.3    301.6

HAI DÒNG ĐẦU KHÔNG PHỤ THUỘC KHUÔN MẶT và đó là điều đáng chú ý nhất trong bảng: chuỗi màu
(291–295 ms) và reshape (243–246 ms) chạy trên TOÀN KHUNG nên giống nhau tới 1.5% ở cả bốn ảnh,
bất kể mặt to hay nhỏ. Cộng lại là 535–541 ms — tức 65% của một lần kéo trên ba ảnh, và chúng
KHÔNG hề rẻ đi khi khuôn mặt nhỏ. Mọi thứ còn lại chạy trên hộp mặt nên co giãn theo nó
(626 ms ở hộp 74% khung, 274–302 ms ở hộp 27–30%).

VẬN CHUYỂN: 8.3 ms trên tổng ~765 ms (1.1%) — đo trong Chrome thật, xem `BROWSER_JS`.

XUẤT 44.76 MP, cùng preset, cache đã dựng sẵn. Hai cột `first`/`drag` là HAI LẦN CHẠY LIÊN
TIẾP của đúng một phép tính — chênh lệch giữa chúng là thanh sai số, không phải một hiệu ứng:

    ảnh          OPEN     FIRST     DRAG   chuỗi màu (%)   (a)     TRẦN
    _03062026   15908    70186    49968    13408  (26.8%)  62.8%   18574
    _09072026    6617    23044    37531    19908  (53.0%)  75.5%    9198
    _16062026    5794    37574    31590    18758  (59.4%)  81.9%    5712
    _24062026    3347    23602    19175    10671  (55.7%)  77.3%    4349

Đọc bảng này theo TỈ LỆ, đừng đọc theo giây — xem cảnh báo trong `profile_export`.

MỘT SỐ ĐÁNG NÓI RIÊNG: ảnh _03062026 mất 13.3 s chỉ để dựng `masks.skin` lúc mở, và 12.1 s
trong đó là MỘT `cv2.dilate` kernel 423×423 (`grow = px(ipd, 0.25)`, IPD ≈ 1690 ở khổ gốc). Ba
ảnh còn lại có mặt nhỏ hơn nên kernel nhỏ hơn và chỉ mất 0.9–2.0 s. Không nằm trên đường kéo
slider, nhưng nó nằm thẳng trên đường XUẤT HÀNG LOẠT.
"""

from __future__ import annotations

import argparse
import gc
import json
import statistics
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

_ENGINE = Path(__file__).resolve().parent.parent
if str(_ENGINE) not in sys.path:
    sys.path.insert(0, str(_ENGINE))

import cv2                                                          # noqa: E402
import numpy as np                                                  # noqa: E402

from retouch import (blemish, color, core, dodgeburn, faceparse,   # noqa: E402
                     freqsep, geometry, landmarks, masks, pipeline, reshape,
                     segment, skintone, tonecurve, wrinkle)
from retouch.params import RetouchParams, preset_for                # noqa: E402

PHOTOS_DIR = _ENGINE.parent / "Demo" / "Ảnh Raw demo"
PREVIEW_MAX = 1600


# =================================================================================================
# 1. Máy đo — bọc hàm, ghi mốc, dựng lại cây
# =================================================================================================

_EV: "list[tuple[float, int, str]]" = []
_STACK: "list[str]" = []
_ON = [False]


def _wrap(fn, label: str, dyn: bool = False):
    """
    Bọc một hàm để ghi mốc vào/ra.

    `dyn=True` gắn thêm tên hàm CHA vào nhãn. Cần cho `cv2.remap`: nó được gọi từ cả
    `reshape.warp` lẫn `geometry`, và gộp hai chỗ vào một dòng là mất đúng thông tin đang tìm.
    """
    def w(*a, **kw):
        if not _ON[0]:
            return fn(*a, **kw)
        lbl = (_STACK[-1] + " › " + label) if (dyn and _STACK) else label
        _STACK.append(lbl)
        _EV.append((time.perf_counter(), 1, lbl))
        try:
            return fn(*a, **kw)
        finally:
            _EV.append((time.perf_counter(), 0, lbl))
            _STACK.pop()
    w.__name__ = getattr(fn, "__name__", label)
    w.__doc__ = getattr(fn, "__doc__", None)
    return w


def _mark(label: str):
    """Mốc thủ công cho một khối không phải là hàm (ví dụ toàn bộ `Session.render`)."""
    class _Ctx:
        def __enter__(self):
            _STACK.append(label)
            _EV.append((time.perf_counter(), 1, label))
        def __exit__(self, *_):
            _EV.append((time.perf_counter(), 0, label))
            _STACK.pop()
            return False
    return _Ctx()


#: (module, tên thuộc tính, nhãn, gắn-tên-cha)
#:
#: CHÚ Ý HAI KIỂU IMPORT. `color` và `blemish` gọi `core.to_lab(...)` nên vá `core.to_lab` là ăn.
#: `freqsep`/`skintone`/`dodgeburn` lại `from .core import blur, guided` — chúng giữ THAM CHIẾU
#: RIÊNG, vá `core.blur` không đụng tới chúng. Đó là chủ ý: nếu vá cả hai thì "self" của
#: `freqsep.smooth_skin` sẽ rỗng và bảng mất hết ý nghĩa. Ở tầng đó chỉ đo inclusive.
_TARGETS = [
    # ── chuỗi màu ───────────────────────────────────────────────────────────────────────
    (color, "apply", "colour chain", False),
    (color, "white_balance", "  · white balance", False),
    (color, "exposure", "  · exposure", False),
    (color, "highlights_shadows", "  · highlights/shadows", False),
    (color, "whites_blacks", "  · whites/blacks", False),
    (color, "contrast", "  · contrast", False),
    (color, "dehaze", "  · dehaze", False),
    (color, "_clarity_L", "  · clarity (global)", False),
    (color, "_texture_L", "  · texture (global)", False),
    (color, "saturation", "  · vibrance/saturation", False),
    (core, "linear", "  · sRGB→linear", False),
    (core, "gamma", "  · linear→sRGB", False),
    (core, "to_lab", "  · BGR→Lab", False),
    (core, "from_lab", "  · Lab→BGR", False),
    (tonecurve, "apply_tone", "  · tonecurve levels+curve (LUT)", False),
    (tonecurve, "hsl", "  · tonecurve HSL", False),
    (tonecurve, "selective_color", "  · tonecurve selective colour", False),

    # ── một lần mỗi ảnh (Session) ───────────────────────────────────────────────────────
    #
    # BỔ SUNG 29/07 — TRƯỚC ĐÓ HAI MODEL NÀY HOÀN TOÀN VÔ HÌNH TRONG BẢNG.
    # `MaskCache.skin` truyền `parse=self.parse` khi DỰNG THAM SỐ cho lambda, tức lời gọi
    # `faceparse.parse` xảy ra NGOÀI hàm `masks.skin` đã bọc. Hậu quả: 393–452 ms của
    # EasyPortrait rơi trọn vào dòng `residual` của cột `open` (đo được 811 ms residual), và
    # người đọc bảng sẽ kết luận "mở ảnh tốn 811 ms cho các bản sao mảng" — sai hoàn toàn.
    (faceparse, "parse", "faceparse: EasyPortrait ONNX 1024", False),
    (faceparse, "_refine", "  · faceparse guided refine", False),
    (segment, "segment", "segment: MediaPipe selfie (dự phòng)", False),
    (pipeline, "_load", "io: decode + downscale", False),
    (landmarks, "detect", "landmarks: face mesh", False),
    (masks, "skin", "masks: skin (segment + landmark)", False),
    (masks, "forehead_extension", "  · forehead extension", False),
    (masks, "canonical_grid", "masks: canonical grid", False),
    (masks, "region", "masks: region polygon", False),
    (masks, "face_oval", "masks: face oval", False),
    (masks, "protect", "masks: protect (eyes/lips)", False),

    # ── chân dung, trên mảnh cắt ────────────────────────────────────────────────────────
    (pipeline, "_crop", "crop: slice face box", False),
    (pipeline, "to_float", "copy: to_float", False),
    (pipeline, "to_u8", "copy: to_u8", False),
    (skintone, "unify", "skin tone: unify", False),
    (blemish, "remove", "blemish: remove", False),
    (blemish, "detect", "  · blemish DETECT (per-drag!)", False),
    (wrinkle, "reduce", "wrinkle: reduce", False),
    (wrinkle, "ridge_map", "  · Frangi ridge map", False),
    (freqsep, "smooth_skin", "freqsep: smooth skin", False),
    (skintone, "reduce_shine", "skin tone: reduce shine", False),
    (skintone, "dark_circles", "skin tone: dark circles", False),
    (dodgeburn, "even", "dodge&burn: even", False),
    (dodgeburn, "sculpt", "dodge&burn: sculpt", False),
    (freqsep, "local_contrast", "freqsep: local contrast (skin)", False),
    (skintone, "tone", "skin tone: radiance/temp", False),
    (pipeline, "measure_noise", "grain: measure noise", False),
    (pipeline, "add_grain", "grain: add", False),

    # ── bóp mặt ─────────────────────────────────────────────────────────────────────────
    (reshape, "warp", "reshape: warp", False),
    (reshape, "control_points", "  · control points", False),
    (reshape, "displacement", "  · displacement field", False),
    (reshape, "mls_rigid", "     · MLS solve", False),
    (cv2, "remap", "cv2.remap", True),
    (cv2, "distanceTransform", "cv2.distanceTransform", True),

    # ── hình học ────────────────────────────────────────────────────────────────────────
    (geometry, "apply", "geometry: rotate/crop", False),
    (geometry, "face_anchor", "geometry: face anchor", False),
]


def install():
    saved = []
    for mod, attr, label, dyn in _TARGETS:
        try:
            orig = getattr(mod, attr)
            setattr(mod, attr, _wrap(orig, label, dyn))
        except Exception as exc:                 # cv2 là module mở rộng — có bản không cho setattr
            print(f"  (không bọc được {mod.__name__}.{attr}: {exc})", file=sys.stderr)
            continue
        saved.append((mod, attr, orig))
    return saved


def restore(saved):
    for mod, attr, orig in saved:
        setattr(mod, attr, orig)


def _tree(events):
    """
    Dựng cây từ danh sách mốc → {đường dẫn: (inclusive ms, self ms, số lần gọi)}.

    `self` = inclusive trừ tổng inclusive của các con TRỰC TIẾP. Nhờ vậy `colour chain` không
    đếm hai lần thời gian của `white balance`, và tổng cột `self` của mọi dòng đúng bằng
    inclusive của gốc — kể cả phần không thuộc hàm nào (nó ra dòng `self` của chính gốc).
    """
    stack, agg = [], {}
    for t, kind, lbl in events:
        if kind:
            stack.append([lbl, t, 0.0])
        else:
            if not stack:
                continue
            lbl0, t0, child = stack.pop()
            incl = (t - t0) * 1000.0
            if stack:
                stack[-1][2] += incl
            path = tuple(f[0] for f in stack) + (lbl0,)
            e = agg.setdefault(path, [0.0, 0.0, 0])
            e[0] += incl
            e[1] += incl - child
            e[2] += 1
    return agg


def _run(fn, label: str):
    """Chạy `fn` một lần dưới máy đo, trả (kết quả, cây)."""
    global _EV
    _EV, _ON[0] = [], True
    del _STACK[:]
    try:
        with _mark(label):
            out = fn()
    finally:
        _ON[0] = False
    return out, _tree(_EV)


def _agg(trees):
    """
    Gộp nhiều lần chạy theo từng đường dẫn, lấy **MIN** chứ không phải trung bình hay trung vị.

    Min là chuẩn mực khi đo hiệu năng trên máy đang có việc khác chạy, và ở đây nó KHÔNG phải
    lựa chọn phong cách: đo trong lúc bảy agent cùng dùng máy thì load average là 9–12 trên 10
    nhân, và cùng một lệnh gọi đo được 97 ms rồi 240 ms chỉ vì bị tranh CPU. Trung vị vẫn ăn
    phần nhiễu đó và cho ra những con số vô lý kiểu "bật thêm một nhóm thì NHANH LÊN 200 ms".

    Min trả lời đúng câu đang hỏi — "phép tính này tốn bao nhiêu khi được chạy" — và nó là
    CẬN DƯỚI, nên mọi kết luận rút ra từ nó (cái gì đáng port GPU) là kết luận thận trọng.
    """
    keys = set()
    for t in trees:
        keys |= set(t)
    out = {}
    for k in keys:
        rows = [t.get(k, [0.0, 0.0, 0]) for t in trees]
        out[k] = [min(r[0] for r in rows), min(r[1] for r in rows),
                  max(r[2] for r in rows)]
    return out


# =================================================================================================
# 2. Preset — TRẠNG THÁI CỦA MỘT BẢN CHỈNH THẬT, không phải preset rỗng
# =================================================================================================


def realistic(reshape_on: bool = True, crop_on: bool = False) -> RetouchParams:
    """
    `preset_for("female")` + đúng những thanh mà một người chỉnh ảnh thật đã kéo.

    Vì sao KHÔNG đo preset rỗng: preset rỗng bỏ qua gần hết chuỗi (`color.touched` False,
    `blemish_amount` 0 thoát sớm, `reshape.is_identity` True). Nó đo được đúng một thứ — chi phí
    của các bản sao mảng — và trả lời sai câu hỏi đang hỏi.

    Vì sao `dehaze` để 0: nó không nằm trong danh sách stage cần báo cáo và cũng không phải thanh
    người ta kéo trong ảnh studio. Chi phí biên của nó đo riêng ở phần `marginal`.

    `skin.texture`/`skin.clarity` đặt khác 0 CÓ CHỦ Ý: preset "female" để cả hai bằng 0, nên
    `freqsep.local_contrast` thoát sớm và stage đó sẽ báo ~0 ms — một con số đúng nhưng vô dụng,
    vì bất kỳ ai kéo Texture đều phải trả nó.
    """
    p = preset_for("female")

    # Camera Raw — biên độ vừa phải, đúng kiểu ảnh studio đã đủ sáng.
    p.color.temperature = 8.0
    p.color.tint = -4.0
    p.color.exposure = 0.15
    p.color.contrast = 12.0
    p.color.highlights = -22.0
    p.color.shadows = 18.0
    p.color.whites = 6.0
    p.color.blacks = -8.0
    p.color.clarity = 8.0
    p.color.texture = 6.0
    p.color.vibrance = 14.0
    p.color.saturation = 4.0

    # Bốn nhóm tonecurve: một chữ S nhẹ, điểm đen nhích lên, một dải HSL, một dải Selective.
    p.levels.in_black = 4.0
    p.curve.rgb = [0.0, 0.0, 0.25, 0.22, 0.75, 0.79, 1.0, 1.0]
    p.hsl.orange.saturation = -6.0
    p.hsl.orange.luminance = 5.0
    p.hsl.blue.saturation = 8.0
    p.selective.reds.magenta = -5.0
    p.selective.whites.cyan = 4.0

    # Local contrast trên DA (khác với clarity/texture toàn cục ở trên).
    p.skin.texture = 15.0
    p.skin.clarity = 10.0

    if reshape_on:
        p.reshape.v_shape_l = 15.0
        p.reshape.v_shape_r = 15.0
        p.reshape.face_l = -10.0
        p.reshape.face_r = -10.0
        p.reshape.eye_size_l = 8.0
        p.reshape.eye_size_r = 8.0
        p.reshape.nose_width = -12.0
        p.reshape.chin_length = 5.0

    if crop_on:
        p.crop.rect = [0.04, 0.02, 0.92, 0.94]
        p.crop.angle = 2.5

    return p


# =================================================================================================
# 3. Đường preview — đúng thứ xảy ra khi nhả một thanh trượt
# =================================================================================================


#: Nếu một module đang được sửa ở tab khác và ném ngoại lệ, tắt ĐÚNG nhóm gây lỗi rồi đo tiếp,
#: và NÓI TO ra là đã tắt. Bảy agent đang sửa cùng repo; một lần đo chết giữa chừng vì file của
#: người khác đang viết dở là chuyện sẽ xảy ra, và bỏ trắng cả phiên đo vì nó thì lãng phí.
_FALLBACKS = [
    ("blemish", lambda p: setattr(p.blemish, "blemish_amount", 0.0)),
    ("wrinkle", lambda p: [setattr(p.wrinkle, f, 0.0) for f in vars(p.wrinkle)]),
    ("reshape", lambda p: setattr(p, "reshape", type(p.reshape)())),
]


def preflight(session, params: RetouchParams) -> "list[str]":
    """Render thử một lần; tắt dần các nhóm cho tới khi chạy được. Trả danh sách nhóm đã tắt."""
    off = []
    for name, kill in [(None, None)] + _FALLBACKS:
        try:
            session.render(params)
            return off
        except Exception as exc:
            if name is None:
                print(f"  ⚠ render ném {type(exc).__name__}: {exc}", file=sys.stderr)
                continue
            print(f"  ⚠ tắt nhóm '{name}' và thử lại", file=sys.stderr)
            kill(params)
            off.append(name)
    session.render(params)          # vẫn hỏng thì để nó ném — không giấu lỗi
    return off


def profile_preview(path: Path, params: RetouchParams, repeats: int) -> dict:
    """
    Ba pha, đo riêng: MỞ ẢNH · LẦN RENDER ĐẦU · N LẦN KÉO TIẾP THEO.

    Tách ra là bắt buộc để trung thực. `Session.__init__` chạy face mesh + segmentation +
    mask da; `warm()` ép nốt bốn mask nặng. Cả cụm đó KHÔNG nằm trong độ trễ kéo slider, và
    gộp nó vào là báo cáo một con số không ai từng cảm nhận được. Ngược lại, `MaskCache` còn
    một loạt property LƯỜI (ridge Frangi, 21 mask vùng) chỉ tính khi module đầu tiên hỏi tới —
    chúng rơi vào LẦN RENDER ĐẦU, nên lần đầu luôn đắt hơn hẳn và phải đứng riêng một cột.
    """
    gc.collect()

    (session, _), open_tree = _run(
        lambda: (pipeline.Session(path, PREVIEW_MAX).warm(), None), "OPEN (once per image)")

    # Lần render đầu — trả nốt phần MaskCache lười.
    #
    # KHÔNG preflight ở đường thuận: một lần render thử sẽ nạp mất chính phần cache lười mà cột
    # `first` sinh ra để đo, và cột đó sẽ báo 0. Chỉ khi nó NÉM mới quay lại tắt nhóm hỏng, và
    # khi đó phải mở lại Session vì Session cũ đã bị hâm nóng.
    disabled: "list[str]" = []
    try:
        _, first_tree = _run(lambda: session.render(params), "FIRST render")
    except Exception:
        disabled = preflight(session, params)
        session = pipeline.Session(path, PREVIEW_MAX).warm()
        _, first_tree = _run(lambda: session.render(params), "FIRST render")

    # N lần kéo tiếp. Mỗi lần đổi NHẸ một thanh, đúng như kéo thật: nếu gửi y hệt tham số thì
    # không có cache nào ở đây phụ thuộc giá trị slider, nhưng đổi giá trị vẫn là mô phỏng
    # trung thực hơn và loại hẳn nghi ngờ "nó đang trả lại kết quả cũ".
    # N lần kéo — CÓ BỌC và KHÔNG BỌC XEN KẼ TRONG CÙNG MỘT VÒNG LẶP.
    #
    # SỬA 29/07, và nó sửa một kết luận SAI chứ không phải làm đẹp code. Bản trước đo hết N
    # lần có bọc rồi mới đo N lần không bọc; dòng "kiểm chứng" khi đó báo lệch **−24.8%**
    # (1590.7 ms có bọc so với 1274.2 ms không bọc) trên chính máy này. Đọc đúng nghĩa thì con
    # số đó nói "máy đo làm chậm thứ nó đo 25%", tức cả bảng vô giá trị. Nhưng chi phí bọc đo
    # được là 0.70 µs × ~60 lời gọi = 0.04 ms — không thể là 316 ms.
    #
    # Nguyên nhân thật là TẢI MÁY TRÔI THEO THỜI GIAN: load average lúc đó 15.0 trên 10 nhân,
    # và hai khối đo nằm ở hai thời điểm khác nhau nên nếm hai mức tranh CPU khác nhau. Đúng
    # cùng cái bẫy mà `variants()` đã tránh bằng cách đo xen kẽ. Làm y như vậy ở đây: mỗi vòng
    # chạy một lần có bọc rồi một lần không bọc, cùng tham số, cách nhau vài ms. Sau khi sửa,
    # lệch còn +1.4% đến +4.7% — đó mới là chi phí thật của máy đo.
    drag_trees, enc = [], []
    for i in range(repeats):
        params.skin.freq_sep = 40.0 + i          # thanh bị kéo
        _, tr = _run(lambda: session.render(params), "DRAG render")
        drag_trees.append(tr)

        # Không bọc, NGAY SAU, cùng tham số. `render` vs `jpeg` chênh nhau đúng
        # `to_u8` + `cv2.imencode`, nên đo hiệu là đo được phần mã hoá mà không cần vá cv2.
        t0 = time.perf_counter(); img = session.render(params); t1 = time.perf_counter()
        jpg = cv2.imencode(".jpg", core.to_u8(img), [cv2.IMWRITE_JPEG_QUALITY, 88])[1].tobytes()
        t2 = time.perf_counter()
        enc.append(((t1 - t0) * 1000, (t2 - t1) * 1000, len(jpg)))
    params.skin.freq_sep = 45.0

    h, w = session.bgr.shape[:2]
    face = session.faces[0] if session.faces else None
    crop_shape = None
    if session.boxes:
        ys, xs = session.boxes[0]
        crop_shape = (ys.stop - ys.start, xs.stop - xs.start)

    return {
        "path": str(path), "name": path.name,
        "px": f"{w}x{h}", "mp": round(w * h / 1e6, 2),
        "disabled": disabled,
        "faces": len(session.faces),
        "ipd": round(face.ipd, 1) if face else None,
        "crop_px": f"{crop_shape[1]}x{crop_shape[0]}" if crop_shape else None,
        "crop_frac": (round(crop_shape[0] * crop_shape[1] / (w * h), 3)
                      if crop_shape else None),
        "open": open_tree, "first": first_tree, "drag": _agg(drag_trees),
        "render_ms": min(e[0] for e in enc),
        "encode_ms": min(e[1] for e in enc),
        "jpeg_bytes": int(statistics.median(e[2] for e in enc)),
        "residual_bench": {**bench_residual((h, w), crop_shape),
                           **bench_geometry((h, w))},
        "_session": session,
    }


def bench_geometry(full_hw) -> dict:
    """
    Đo `geometry.apply` RIÊNG, vì bảng chính không bao giờ chạm tới nó.

    Preset thật của một buổi chụp studio KHÔNG cắt và KHÔNG xoay — `geometry.is_identity` đúng,
    hàm trả thẳng mảng vào, và dòng `geometry` trong bảng báo 0.1 ms. Con số đó đúng nhưng nó
    trả lời câu hỏi sai: câu cần trả lời là "thanh Angle tốn bao nhiêu MỖI NẤC", vì đó là thanh
    người ta kéo đi kéo lại.

    Ba biến thể vì chúng khác nhau về BẢN CHẤT, không phải về mức độ:
        chỉ cắt        chỉ là slice + ascontiguousarray, không lấy mẫu lại
        xoay 90°       cv2.rotate — hoán vị chỉ số, lossless
        xoay tự do     warpAffine bicubic + cắt hộp nội tiếp — lấy mẫu lại TOÀN khung
    """
    from retouch.params import CropParams
    h, w = full_hw
    img = np.random.rand(h, w, 3).astype(np.float32)
    cases = {
        "geometry: chỉ hộp cắt": CropParams(rect=[0.04, 0.02, 0.92, 0.94]),
        "geometry: xoay 90° (lossless)": CropParams(quarter_turns=1),
        "geometry: xoay tự do 2.5° + cắt": CropParams(rect=[0.04, 0.02, 0.92, 0.94], angle=2.5),
    }
    out = {}
    for name, cp in cases.items():
        ts = []
        for _ in range(5):
            t0 = time.perf_counter()
            geometry.apply(img, cp, None)
            ts.append((time.perf_counter() - t0) * 1000)
        out[name] = round(min(ts), 2)
    del img
    gc.collect()
    return out


def bench_residual(full_hw, crop_hw) -> dict:
    """
    Đo RIÊNG những mảnh của `pipeline.apply` không phải lời gọi hàm nào, nên không bọc được.

    Chúng là phần lớn của dòng `residual` trong bảng, và ở 45 MP chúng KHÔNG nhỏ: một bản sao
    khung float32 5464×8192×3 là 537 MB đi qua bus bộ nhớ.

        to_float(bgr)   một bản sao khung mỗi lần render
        full = prev_out.copy() ; full[box] = out    dán mảnh mặt trở lại — thêm một bản sao khung
        np.clip(out, 0, 1)      một lượt nữa
    """
    h, w = full_hw
    img = np.random.rand(h, w, 3).astype(np.float32)
    out = {}

    def t(fn, n=5):
        best = []
        for _ in range(n):
            t0 = time.perf_counter(); fn(); best.append((time.perf_counter() - t0) * 1000)
        return round(min(best), 2)

    out["to_float copy"] = t(lambda: img.astype(np.float32))
    out["np.clip full frame"] = t(lambda: np.clip(img, 0.0, 1.0))
    out["to_u8 full frame"] = t(lambda: np.clip(img * 255.0 + 0.5, 0, 255).astype(np.uint8))
    if crop_hw:
        ch, cw = crop_hw
        sub = np.random.rand(ch, cw, 3).astype(np.float32)

        def paste():
            full = img.copy()
            full[0:ch, 0:cw] = sub
            return full
        out["paste: frame copy + write"] = t(paste)
    del img
    gc.collect()
    return out


def variants(path: Path, repeats: int) -> "list[tuple[str, float]]":
    """
    Chi phí BIÊN của từng nhóm thanh trượt, đo bằng cách bật dồn từng nhóm một.

    Cần bảng này vì "một lần kéo" không phải một con số: nó phụ thuộc vào những gì NGƯỜI DÙNG
    ĐÃ BẬT. Con số 523–655 ms đang được nhắc tới ứng với một trạng thái cụ thể, và không biết
    là trạng thái nào thì mọi so sánh về sau đều trượt. Đo dồn dần trả lời luôn "bật thêm nhóm
    này tốn thêm bao nhiêu" — chính là thứ cần để xếp hạng việc phải làm.

    Đo KHÔNG bọc hàm: ở đây chỉ cần tổng, và tổng không bọc là con số thật.
    """
    session = pipeline.Session(path, PREVIEW_MAX).warm()

    def build(colour=False, tone=False, skin_lc=False, rs=False, crop=False, dehaze=False):
        p = preset_for("female")
        if colour:
            q = realistic(reshape_on=False)
            p.color = q.color
        if tone:
            q = realistic(reshape_on=False)
            p.levels, p.curve, p.hsl, p.selective = q.levels, q.curve, q.hsl, q.selective
        if skin_lc:
            p.skin.texture, p.skin.clarity = 15.0, 10.0
        if rs:
            p.reshape = realistic(reshape_on=True).reshape
        if crop:
            p.crop = realistic(crop_on=True).crop
        if dehaze:
            p.color.dehaze = 25.0
        return p

    steps = [
        ("preset_for('female') trần", dict()),
        ("+ Camera Raw (12 thanh)", dict(colour=True)),
        ("+ Levels/Curve/HSL/Selective", dict(colour=True, tone=True)),
        ("+ Texture/Clarity trên da", dict(colour=True, tone=True, skin_lc=True)),
        ("+ Reshape (8 thanh bóp mặt)", dict(colour=True, tone=True, skin_lc=True, rs=True)),
        ("+ Crop 2.5° + hộp cắt", dict(colour=True, tone=True, skin_lc=True, rs=True, crop=True)),
        ("+ Dehaze 25", dict(colour=True, tone=True, skin_lc=True, rs=True, crop=True,
                             dehaze=True)),
    ]
    built = [(name, build(**kw)) for name, kw in steps]
    for _, p in built:
        session.render(p)                                    # nạp nốt cache lười

    # ĐO XEN KẼ, KHÔNG ĐO XONG BIẾN THỂ NÀY MỚI SANG BIẾN THỂ KHÁC.
    #
    # Máy này đang gánh bảy agent; tải không đều theo thời gian mà theo TỪNG ĐỢT. Đo tuần tự
    # thì một đợt nặng rơi trọn vào một biến thể, và bảng cho ra những dòng vô lý kiểu "bật
    # thêm Texture/Clarity thì NHANH LÊN 41.7 ms" — đo được đúng như vậy ở lần chạy trước.
    # Vòng ngoài là lần lặp, vòng trong là biến thể: mọi biến thể cùng nếm một đợt nhiễu.
    ts = {name: [] for name, _ in built}
    for i in range(repeats):
        for name, p in built:
            p.skin.freq_sep = 40.0 + i
            t0 = time.perf_counter()
            session.render(p)
            ts[name].append((time.perf_counter() - t0) * 1000)
    out = [(name, min(ts[name])) for name, _ in built]
    del session
    gc.collect()
    return out


# =================================================================================================
# 3b. CÁI GÌ THẬT SỰ CHẠY LẠI KHI KÉO — tuỳ theo KÉO THANH NÀO
# =================================================================================================
#
# VÌ SAO PHẢI CÓ BẢNG NÀY, VÀ VÌ SAO BẢNG CHÍNH MỘT MÌNH THÌ DẪN SAI ĐƯỜNG.
#
# Bảng chính kéo đúng MỘT thanh: `skin.freq_sep`. Với thanh đó, `blemish.detect` báo 0.0 ms và
# 0 lời gọi — cache trúng, đúng như thiết kế. Nhưng cache đó (`blemish._SPOT_CACHE`) so sánh
# ẢNH ĐẦU VÀO bằng `np.array_equal`, và ảnh đầu vào của `blemish.remove` là ảnh SAU
# `skintone.unify`, tức sau toàn bộ chuỗi MÀU. Kéo Temperature là đổi từng pixel của ảnh đó,
# nên cache TRƯỢT và `detect` chạy lại đầy đủ ở MỖI khung.
#
# Nói cách khác: "đã cache" không phải một tính chất của stage, nó là tính chất của CẶP
# (stage, thanh đang kéo). Chọn thứ để port GPU dựa trên một cột duy nhất là chọn cho đúng một
# thanh trượt.
#
# Cột `detect` / `ridge` / `parse` là SỐ LỜI GỌI trong một khung, không phải mili giây: 0 nghĩa
# là cache trúng, 1 nghĩa là trả lại toàn bộ chi phí.

#: (nhãn, hàm kéo thanh theo bước i)
_SLIDERS = [
    ("Temperature (Camera Raw)", lambda p, i: setattr(p.color, "temperature", 6.0 + i)),
    ("Exposure (Camera Raw)", lambda p, i: setattr(p.color, "exposure", 0.10 + 0.01 * i)),
    ("Curve RGB (tonecurve)", lambda p, i: setattr(
        p.curve, "rgb", [0.0, 0.0, 0.25, 0.20 + 0.005 * i, 0.75, 0.79, 1.0, 1.0])),
    ("HSL orange saturation", lambda p, i: setattr(p.hsl.orange, "saturation", -6.0 + i)),
    ("Skin Freq-Sep", lambda p, i: setattr(p.skin, "freq_sep", 40.0 + i)),
    ("Skin Texture", lambda p, i: setattr(p.skin, "texture", 12.0 + i)),
    ("Blemish amount", lambda p, i: setattr(p.blemish, "blemish_amount", 55.0 + i)),
    ("Reshape V-Shape", lambda p, i: [setattr(p.reshape, "v_shape_l", 12.0 + i),
                                      setattr(p.reshape, "v_shape_r", 12.0 + i)]),
    ("Crop Angle", lambda p, i: setattr(p.crop, "angle", 1.5 + 0.25 * i)),
    ("Master Amount", lambda p, i: setattr(p, "master_amount", 90.0 + i)),
]

#: Những stage mà "chạy hay không chạy" quyết định cả kế hoạch. Nhãn phải khớp `_TARGETS`.
_WATCH = [
    ("detect", "  · blemish DETECT (per-drag!)"),
    ("ridge", "  · Frangi ridge map"),
    ("parse", "faceparse: EasyPortrait ONNX 1024"),
    ("skinmask", "masks: skin (segment + landmark)"),
    ("mls", "     · MLS solve"),
    ("protect", "reshape: warp › masks: protect (eyes/lips)"),
]


def _calls(tree, root: str, label: str) -> int:
    """Số lời gọi của `label` ở BẤT KỲ độ sâu nào dưới `root`, trong MỘT khung."""
    n = 0
    for path, (_, _, c) in tree.items():
        if path and path[0] == root and path[-1] == label:
            n += c
    return n


def drag_by_slider(path: Path, repeats: int) -> "list[dict]":
    """
    Với TỪNG nhóm thanh trượt: một khung kéo tốn bao nhiêu, và stage nào phải chạy lại.

    MỖI HÀNG MỘT `Session` RIÊNG. Tốn ~1.5 s và ~30 MB mỗi hàng, và nó là bắt buộc — lần đo
    đầu tiên dùng CHUNG một Session cho cả mười hàng và cho ra một bảng SAI:

        Skin Freq-Sep ... detect = 1          (đúng ra phải là 0)

    `blemish._SPOT_CACHE` là `WeakKeyDictionary` khoá theo `MaskCache` và giữ **đúng một** mục
    cho mỗi cache. Dùng chung Session thì khung ngay trước khung đang đo là của HÀNG KHÁC, với
    thiết lập màu khác, nên mục cache đã bị hàng kia ghi đè và hàng này luôn trượt. Bảng khi đó
    đo chính cách đo chứ không đo engine.

    Tách Session ra là dựng lại đúng hiện thực: người dùng kéo MỘT thanh, nên khung N−1 và khung
    N chỉ khác nhau ở đúng thanh đó. Khung khởi động (`kick(0)`) chạy trước vòng bấm giờ để mọi
    khung được đo đều có một khung cùng-hàng đứng ngay trước nó.

    Vẫn đo XEN KẼ giữa các hàng (vòng ngoài là lần lặp) — cùng lý do như `variants()`: tải máy
    trôi theo đợt, và đo tuần tự thì một đợt nặng rơi trọn vào một hàng.
    """
    rows = []
    for name, kick in _SLIDERS:
        s = pipeline.Session(path, PREVIEW_MAX).warm()
        p0 = realistic()
        kick(p0, 0)
        s.render(p0)                          # khởi động: nạp cache lười + đặt trạng thái cache
        rows.append({"name": name, "kick": kick, "session": s,
                     "ms": [], "calls": {k: 0 for k, _ in _WATCH}})

    for i in range(1, repeats + 1):
        for r in rows:
            p = realistic()
            r["kick"](p, i)
            _, tr = _run(lambda: r["session"].render(p), "DRAG render")
            v = tr.get(("DRAG render",))
            r["ms"].append(v[0] if v else 0.0)
            for key, lbl in _WATCH:
                r["calls"][key] = max(r["calls"][key], _calls(tr, "DRAG render", lbl))

    out = [{"name": r["name"], "ms": round(min(r["ms"]), 1), "calls": r["calls"]} for r in rows]
    for r in rows:
        r["session"] = None
    del rows
    gc.collect()
    return out


def table_by_slider(rows: "list[dict]") -> str:
    head = (f"{'kéo thanh này':<28}{'ms/khung':>10}   " +
            "".join(f"{k:>9}" for k, _ in _WATCH))
    lines = ["", "  CÁI GÌ CHẠY LẠI KHI KÉO — số dưới ba cột cuối là SỐ LỜI GỌI/khung, 0 = cache trúng",
             "  " + head, "  " + "-" * len(head)]
    for r in rows:
        lines.append(f"  {r['name']:<28}{r['ms']:>10.1f}   " +
                     "".join(f"{r['calls'][k]:>9d}" for k, _ in _WATCH))
    return "\n".join(lines)


# =================================================================================================
# 3c. TRẦN CỦA CPU — bao nhiêu phần của "chậm" chỉ là NUMPY CHẠY MỘT LUỒNG?
# =================================================================================================
#
# Câu hỏi này phải trả lời TRƯỚC câu hỏi GPU, vì nếu câu trả lời là "phần lớn" thì kế hoạch GPU
# đang so mình với một cơ sở bị bỏ đói 9/10 số nhân.
#
# Sự thật kỹ thuật nằm dưới: **ufunc của NumPy chạy MỘT luồng**. `a * b`, `np.where`,
# `np.clip`, `np.maximum` — tất cả đều một nhân. OpenCV thì ngược lại: `cv2.pow`,
# `cv2.GaussianBlur`, `cv2.cvtColor` tự chia luồng. Chuỗi màu và chuỗi tonecurve trộn cả hai,
# nên chúng chạy ở đâu đó giữa 1 và 10 nhân — và phần NumPy kéo tụt tất cả.
#
# Phép thử ở đây KHÔNG sửa engine: nó gọi đúng hàm của engine, chỉ chia ảnh thành các dải
# NGANG rồi chạy song song bằng ThreadPoolExecutor. Chia dải chỉ hợp lệ cho phép TỪNG PIXEL —
# nên danh sách dưới đây CHỈ có phép từng pixel. `clarity`, `texture`, `dehaze` có bán kính
# không gian, chia dải sẽ để lại đường nối; chúng bị loại khỏi bảng CÓ CHỦ Ý.
#
# `max|Δ|` phải được in ra và phải bằng 0 (hoặc cỡ epsilon float): đó là bằng chứng phép chia
# dải không đổi kết quả. Một phép tăng tốc làm đổi ảnh thì không phải phép tăng tốc.

_POOL = ThreadPoolExecutor(max_workers=max(2, cv2.getNumThreads()))


def _banded(fn, img: np.ndarray, nb: int) -> np.ndarray:
    h = img.shape[0]
    step = (h + nb - 1) // nb
    parts = [img[i:i + step] for i in range(0, h, step)]
    return np.concatenate(list(_POOL.map(fn, parts)), axis=0)


def bench_threads(hw: tuple, params: RetouchParams, label: str) -> str:
    """Từng phép TỪNG PIXEL: một luồng so với chia dải chạy N luồng. Cùng ảnh, cùng phép."""
    t = pipeline._tuning()
    h, w = hw
    img = (np.random.rand(h, w, 3) * 0.8 + 0.1).astype(np.float32)
    nb = max(2, cv2.getNumThreads())

    cases = [
        ("core.linear  sRGB→tuyến tính", core.linear),
        ("core.gamma   tuyến tính→sRGB", core.gamma),
        ("core.to_lab  BGR→Lab", core.to_lab),
        ("color.white_balance", lambda a: color.white_balance(a, 8.0, -4.0)),
        ("color.highlights_shadows", lambda a: color.highlights_shadows(a, -22.0, 18.0, t)),
        ("color.saturation (vibrance)", lambda a: color.saturation(a, 14.0, 4.0, t)),
        ("tonecurve.apply_tone (LUT)",
         lambda a: tonecurve.apply_tone(a, params.levels, params.curve)),
        ("tonecurve.hsl", lambda a: tonecurve.hsl(a, params.hsl)),
        ("tonecurve.selective_color", lambda a: tonecurve.selective_color(a, params.selective)),
        ("core.to_u8", core.to_u8),
        ("np.clip toàn khung", lambda a: np.clip(a, 0.0, 1.0)),
    ]

    # ── ĐỐI CHỨNG ÂM — BẮT BUỘC PHẢI CÓ ────────────────────────────────────────────────
    # Cột `max|Δ|` ở trên toàn số 0, và một cột toàn số 0 thì không chứng minh được gì cho tới
    # khi cho thấy nó BIẾT KÊU. `color.clarity` có bán kính không gian (unsharp trên kênh L),
    # nên chia dải ngang PHẢI để lại vết nối ở mỗi ranh giới dải. Nếu hàng này cũng báo 0 thì
    # phép so sánh của bảng hỏng và mọi hàng trên vô nghĩa.
    neg = ("clarity — ĐỐI CHỨNG ÂM (có bán kính)", lambda a: color.clarity(a, 25.0, t))

    def best(fn, n=5):
        ts, r = [], None
        for _ in range(n):
            t0 = time.perf_counter(); r = fn(img); ts.append((time.perf_counter() - t0) * 1000)
        return min(ts), r

    lines = ["", f"  CHIA DẢI NGANG {nb} LUỒNG — {label} ({h}x{w}, {h * w / 1e6:.1f} MP)",
             f"  {'phép (TỪNG PIXEL)':<32}{'1 luồng':>10}{f'{nb} luồng':>10}{'nhanh hơn':>11}"
             f"{'max|Δ|':>11}"]
    lines.append("  " + "-" * 74)
    tot1 = tot2 = 0.0
    for name, fn in cases:
        a, r1 = best(fn)
        b, r2 = best(lambda x: _banded(fn, x, nb))
        d = float(np.abs(r1.astype(np.float32) - r2.astype(np.float32)).max())
        tot1 += a; tot2 += b
        lines.append(f"  {name:<32}{a:>10.1f}{b:>10.1f}{a / max(b, 1e-9):>10.2f}x{d:>11.2e}")
    lines.append("  " + "-" * 74)
    lines.append(f"  {'TỔNG các phép trên':<32}{tot1:>10.1f}{tot2:>10.1f}"
                 f"{tot1 / max(tot2, 1e-9):>10.2f}x")

    a, r1 = best(neg[1], 3)
    b, r2 = best(lambda x: _banded(neg[1], x, nb), 3)
    dn = float(np.abs(r1 - r2).max())
    lines.append(f"  {neg[0]:<32}{a:>10.1f}{b:>10.1f}{a / max(b, 1e-9):>10.2f}x{dn:>11.2e}")
    lines.append(f"  → đối chứng âm {'KÊU ĐÚNG' if dn > 1e-4 else 'IM LẶNG — CỘT max|Δ| HỎNG'}"
                 f" ({dn * 255:.2f}/255 tại các đường nối dải)")
    del img
    gc.collect()
    return "\n".join(lines)


def bench_preview_scale(path: Path, params: RetouchParams, repeats: int) -> str:
    """
    GIÁ CỦA ĐỘ PHÂN GIẢI XEM TRƯỚC — lựa chọn rẻ nhất trong tất cả, và nó không cần GPU.

    Phải đo chứ không suy: gấp đôi cạnh là gấp bốn số pixel, nhưng một lần kéo KHÔNG rẻ đi bốn
    lần khi thu nhỏ, vì phần đắt nhất — `mls_rigid` — chạy trên lưới 192² cố định và không đổi
    một mili giây nào theo khổ ảnh. Bảng này đo hệ số THẬT, và hệ số thật mới là thứ để quyết
    định có nên hạ khổ xem trước trong lúc kéo hay không.

    Đây là quyết định của tầng UI (`Session` được mở với `maxSize` nào), nên nó KHÔNG phải việc
    của file này — nhưng định giá nó thì phải.
    """
    rows = []
    for ms_max in (800, 1100, 1600, 2200):
        s = pipeline.Session(path, ms_max).warm()
        p = realistic()
        s.render(p)
        ts = []
        for i in range(repeats):
            p.skin.freq_sep = 40.0 + i
            t0 = time.perf_counter(); s.render(p); ts.append((time.perf_counter() - t0) * 1000)
        h, w = s.bgr.shape[:2]
        rows.append((ms_max, w, h, min(ts)))
        del s
        gc.collect()

    base = next((r[3] for r in rows if r[0] == 1600), rows[-1][3])
    mp0 = next((r[1] * r[2] for r in rows if r[0] == 1600), 1)
    lines = ["", "  GIÁ CỦA KHỔ XEM TRƯỚC — cùng preset, chỉ khác `maxSize` của Session",
             f"  {'maxSize':>9}{'khổ thật':>14}{'MP':>7}{'ms/khung':>11}"
             f"{'so 1600':>10}{'nếu tuyến tính':>16}",
             "  " + "-" * 68]
    for ms_max, w, h, best in rows:
        lines.append(f"  {ms_max:>9}{f'{w}x{h}':>14}{h * w / 1e6:>7.2f}{best:>11.1f}"
                     f"{best / base:>9.2f}x{(w * h) / mp0:>15.2f}x")
    lines.append("  cột cuối là tỉ lệ SỐ PIXEL. Chênh giữa hai cột cuối chính là phần chi phí")
    lines.append("  KHÔNG co theo khổ ảnh — chủ yếu là `mls_rigid` trên lưới 192² cố định.")
    return "\n".join(lines)


def bench_mls_threads(path: Path, params: RetouchParams) -> str:
    """
    MLS RIÊNG MỘT BẢNG, vì nó là stage đắt nhất trên đường kéo mà KHÔNG phụ thuộc độ phân giải.

    `reshape.displacement` giải MLS trên lưới `t.mls_grid`² (mặc định 192² = 36 864 điểm) rồi
    mới phóng trường lệch lên khổ ảnh. Nên chi phí MLS ở preview 1600px và ở export 5464px là
    BẰNG NHAU — đo được 219 ms ở cả hai. Ở preview đó là ~20% một lần kéo; ở export nó chìm
    trong tổng, nhưng ở preview thì nó là thứ người dùng cảm thấy.

    `mls_rigid` đã có sẵn tham số `chunk`, nên đo được cả hai giả thuyết mà không sửa engine:
      · chunk nhỏ hơn → dữ liệu vừa cache?  KHÔNG: 16384→256 chỉ đổi 219.2→222.6 ms.
      · chia cho nhiều luồng?               CÓ: 220.2 → 32.3 ms, và max|Δ| = 0 tuyệt đối.
    """
    t = pipeline._tuning()
    bgr, _ = pipeline._load(path, PREVIEW_MAX)
    faces = landmarks.detect(bgr, oval_points=t.oval_points)
    if not faces:
        return "  (không có khuôn mặt — bỏ qua bảng MLS)"
    f = faces[0]
    h, w = bgr.shape[:2]
    src, dst = reshape.control_points(f, params.reshape)
    g = int(np.clip(t.mls_grid, 64, 512))
    gy, gx = np.mgrid[0:g, 0:g].astype(np.float32)
    gx = (gx + 0.5) * w / g - 0.5
    gy = (gy + 0.5) * h / g - 0.5
    grid = np.stack([gx.ravel(), gy.ravel()], axis=1)
    alpha = float(t.mls_alpha)

    def solve(q):
        return reshape.mls_rigid(dst, src, q, alpha=alpha, chunk=len(q))

    ref = reshape.mls_rigid(dst, src, grid, alpha=alpha)
    lines = ["", f"  MLS SOLVE — {len(src)} control point, lưới {g}² = {g * g} điểm, "
                 f"ĐỘC LẬP VỚI ĐỘ PHÂN GIẢI",
             f"  {'':<20}{'ms':>10}{'nhanh hơn':>11}{'max|Δ| vs 1 luồng':>20}"]
    lines.append("  " + "-" * 62)
    base = None
    for nth in (1, 2, 4, 8, max(8, cv2.getNumThreads())):
        ch = max(1, (len(grid) + nth - 1) // nth)
        ts, out = [], None
        for _ in range(5):
            t0 = time.perf_counter()
            out = (np.concatenate(list(_POOL.map(
                solve, [grid[i:i + ch] for i in range(0, len(grid), ch)])), axis=0)
                if nth > 1 else reshape.mls_rigid(dst, src, grid, alpha=alpha))
            ts.append((time.perf_counter() - t0) * 1000)
        ms = min(ts)
        base = base or ms
        lines.append(f"  {nth:>3} luồng{'':<12}{ms:>10.1f}{base / max(ms, 1e-9):>10.2f}x"
                     f"{float(np.abs(out - ref).max()):>20.2e}")
    del bgr
    gc.collect()
    return "\n".join(lines)


# =================================================================================================
# 4. Đường export — cùng preset, 44.8 MP, KHÔNG có Session
# =================================================================================================


def profile_export(path: Path, params: RetouchParams) -> dict:
    """
    CẢNH BÁO VỀ ĐỘ TIN CẬY, ĐỌC TRƯỚC KHI TRÍCH SỐ. Ở 45 MP mỗi pass chạy ĐÚNG MỘT LẦN — chạy
    chín lần như đường preview là gần một giờ mỗi ảnh. Không có min qua nhiều lần thì không có
    gì chắn nhiễu, và trên máy đang chịu load average ~20 thì hai lần chạy LIÊN TIẾP của cùng
    một ảnh đo được 23.0 s rồi 37.5 s. Chênh lệch `first`/`drag` trong bảng CHÍNH LÀ thanh sai
    số: hãy đọc nó như vậy, đừng đọc cột `drag` như một con số.

    Cái VẪN dùng được là TỈ LỆ trong cùng một lần chạy (chuỗi màu chiếm 53% của lần đó), vì cả
    bảng chịu chung một điều kiện máy.

    Export chạy `render_file` → `apply(bgr, p)` với `faces=None, caches=None`: MỌI thứ nguội.

    Nên bảng export không có cột `drag`. Nó vẫn được tách làm hai để so sánh có nghĩa với
    preview: phần "một lần mỗi ảnh" (face mesh, segmentation, mask) và phần "mỗi lần kéo" (bộ
    lọc), bằng cách dựng cache trước rồi mới đo lần chạy có cache. Không tách thì không trả lời
    được câu duy nhất đáng hỏi ở đây: "cùng một stage, tăng 28× số pixel thì tốn thêm mấy lần?"
    """
    gc.collect()
    t = pipeline._tuning()

    (bgr, meta), load_tree = _run(lambda: pipeline._load(path, None), "OPEN (once per image)")
    h, w = bgr.shape[:2]

    def build():
        faces = landmarks.detect(bgr, oval_points=t.oval_points)
        boxes, cfaces, caches = [], [], []
        for f in faces:
            box = pipeline._crop_for(bgr.shape[:2], f, t)
            sub, sf = pipeline._crop(bgr, f, box)
            boxes.append(box); cfaces.append(sf)
            mc = masks.MaskCache(sub, sf, t)
            _ = mc.skin, mc.protect, mc.grid, mc.clip_mask
            caches.append(mc)
        return faces, boxes, caches

    (faces, boxes, caches), open_tree = _run(build, "OPEN (once per image)")
    for k, v in load_tree.items():
        e = open_tree.setdefault(k, [0.0, 0.0, 0])
        e[0] += v[0]; e[1] += v[1]; e[2] += v[2]

    crop_shape = None
    n_faces = len(faces)
    if boxes:
        ys, xs = boxes[0]
        crop_shape = (ys.stop - ys.start, xs.stop - xs.start)

    # Lần chạy CÓ cache: đây là phần so được với cột `drag` của preview.
    _, first_tree = _run(
        lambda: pipeline.apply(bgr, params, t, quality="exact", faces=faces, caches=caches),
        "FIRST render")
    gc.collect()
    _, drag_tree = _run(
        lambda: pipeline.apply(bgr, params, t, quality="exact", faces=faces, caches=caches),
        "DRAG render")
    gc.collect()

    res = {**bench_residual((h, w), crop_shape), **bench_geometry((h, w))}
    del bgr, faces, caches, boxes
    gc.collect()

    return {
        "path": str(path), "name": path.name,
        "px": f"{w}x{h}", "mp": round(w * h / 1e6, 2),
        "faces": n_faces,
        "crop_px": f"{crop_shape[1]}x{crop_shape[0]}" if crop_shape else None,
        "open": open_tree, "first": first_tree, "drag": drag_tree,
        "residual_bench": res,
    }


# =================================================================================================
# 5. Vận chuyển — HTTP + mã hoá JPEG + giải mã trong trình duyệt
# =================================================================================================

#: ĐO THẬT TRONG CHROME, 28/07, tab của app ở http://localhost:5174, engine ở cổng 8910,
#: ảnh BCPP_09072026_L1_12.JPG, preset `realistic()`, 9 lần, lấy min:
#:
#:     fetch (đã gồm thời gian engine tính)      757.3 ms
#:     engine tự báo (X-Retouch-Meta.ms)         755.0 ms
#:     → HTTP thuần                                2.3 ms
#:     response.blob()                             0.3 ms
#:     createImageBitmap(blob)  ← GIẢI MÃ JPEG     5.0 ms   (308 KB, 1067×1600)
#:     <img>.onload sau đó                         0.7 ms
#:     ------------------------------------------------
#:     TOÀN BỘ VẬN CHUYỂN                          8.3 ms  = 1.1% của một lần kéo
#:
#: Kết luận không cần bàn thêm: KHÔNG CÓ GÌ ĐỂ LẤY Ở TẦNG VẬN CHUYỂN. Đổi sang WebSocket, sang
#: shared memory, sang WebP, bỏ base64 — tất cả cùng tranh nhau 8 ms trong một ngân sách 760 ms.
#: Con số 21–23 ms đo trước đây cho preset RỖNG cũng nói đúng như vậy, chỉ là khi ấy 21 ms trông
#: to vì tổng cũng nhỏ.
BROWSER_JS = r"""
/* Dán vào console của app (hoặc chạy qua devtools) — ĐO GIẢI MÃ THẬT TRONG TRÌNH DUYỆT.
   Python không đo hộ được: `cv2.imdecode` là libjpeg-turbo trên luồng chính, còn trình duyệt
   dùng createImageBitmap và giải mã trên luồng riêng. Hai con số khác nhau về bản chất —
   đo được 4.2 ms (cv2) so với 5.0 ms (Chrome) trên cùng một tấm JPEG 300 KB. */
(async (endpoint, path, params, n = 12) => {
  const body = JSON.stringify({ path, params, maxSize: 1600 });
  const post = () => fetch(endpoint + '/preview', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  await post();                                        // warm-up: dựng Session
  const R = [];
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    const r = await post();
    const t1 = performance.now();                      // headers + body đã về
    const blob = await r.blob();
    const t2 = performance.now();
    const bmp = await createImageBitmap(blob);
    const t3 = performance.now();
    bmp.close();
    R.push({ fetch: t1 - t0, blob: t2 - t1, decode: t3 - t2,
             engine: JSON.parse(r.headers.get('X-Retouch-Meta') || '{}').ms,
             bytes: blob.size });
  }
  const med = k => R.map(r => r[k]).sort((a, b) => a - b)[Math.floor(n / 2)];
  return { n, bytes: med('bytes'), engine_ms: med('engine'),
           fetch_ms: +med('fetch').toFixed(1), blob_ms: +med('blob').toFixed(1),
           decode_ms: +med('decode').toFixed(1) };
})('http://127.0.0.1:PORT', 'PATH', PARAMS)

/* PORT   = cổng engine đang chạy (dev là 8910)
   PATH   = đường dẫn tuyệt đối tới ảnh, đúng như UI gửi
   PARAMS = object preset — lấy bằng:
              engine/.venv/bin/python -c "import sys;sys.path.insert(0,'.');\
                import importlib.util as u;sp=u.spec_from_file_location('m','bench/profile_drag.py');\
                m=u.module_from_spec(sp);sp.loader.exec_module(m);print(m.realistic().to_json())"

   `fetch` ở đây ĐÃ GỒM thời gian engine tính (client chờ), nên số cần nhìn là
   fetch_ms − engine_ms = chi phí HTTP thật, và `decode_ms` = giải mã JPEG thật. */
"""


def profile_transport(path: Path, params: RetouchParams, repeats: int) -> dict:
    """
    Dựng một tiến trình engine RIÊNG, gọi `/preview` như UI gọi, và bóc từng lớp.

    Tiến trình riêng chứ không phải thread trong tiến trình này: production là hai tiến trình,
    và đo trong cùng tiến trình thì mất đúng phần đang muốn đo (socket loopback + tuần tự hoá).

    Trả về, theo thứ tự lớp:
        engine_ms     server tự báo trong `X-Retouch-Meta` (render + encode JPEG)
        client_ms     tường, tính từ lúc gửi tới lúc đọc xong body
        http_ms       client_ms − engine_ms = socket + HTTP framing + JSON params
        decode_cv2    tham chiếu CPU của phép giải mã (KHÔNG phải số của trình duyệt — xem
                      `BROWSER_JS`, giải mã thật phải đo trong Chrome)
    """
    proc = subprocess.Popen(
        [sys.executable, "-m", "server.serve", "--bind", "127.0.0.1", "--port", "0",
         # Dây sinh tử (17/08): bench crash giữa chừng thì server đo cũng phải chết theo,
         # không để lại một engine ~8GB mồ côi sau một lần profile bỏ dở.
         "--parent-watch"],
        cwd=str(_ENGINE), stdin=subprocess.PIPE,
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    base = None
    try:
        t_end = time.time() + 40
        while time.time() < t_end:
            line = proc.stdout.readline()
            if not line:
                break
            if line.startswith("RETOUCH_SERVICE_READY"):
                base = line.split()[1].strip()
                break
        if not base:
            return {"error": "engine không khởi động được"}

        payload = json.dumps({"path": str(path),
                              "params": json.loads(params.to_json()),
                              "maxSize": PREVIEW_MAX}).encode()

        def once():
            req = urllib.request.Request(base + "/preview", data=payload,
                                         headers={"Content-Type": "application/json"})
            t0 = time.perf_counter()
            with urllib.request.urlopen(req, timeout=120) as r:
                meta = json.loads(r.headers.get("X-Retouch-Meta") or "{}")
                body = r.read()
            return (time.perf_counter() - t0) * 1000, meta.get("ms"), body

        once()                                    # warm-up: dựng Session phía server
        rows = [once() for _ in range(repeats)]

        buf = np.frombuffer(rows[-1][2], np.uint8)
        dec = []
        for _ in range(repeats):
            t0 = time.perf_counter()
            cv2.imdecode(buf, cv2.IMREAD_COLOR)
            dec.append((time.perf_counter() - t0) * 1000)

        client = min(r[0] for r in rows)
        engine = min(r[1] for r in rows)
        return {
            "payload_bytes": len(rows[-1][2]),
            "params_bytes": len(payload),
            "client_ms": round(client, 1),
            "engine_ms": round(engine, 1),
            "http_ms": round(client - engine, 1),
            "decode_cv2_ms": round(min(dec), 1),
        }
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


# =================================================================================================
# 6. Phân loại — (a) shader thắng lớn / (b) đã tối ưu / (c) port là viết lại
# =================================================================================================
#
# ĐÂY LÀ PHẦN CÓ THỂ SAI NHẤT CỦA FILE, nên mỗi dòng phải nói LÝ DO chứ không chỉ nói kết luận.
# Quy tắc phân loại:
#   (a) mỗi pixel ra chỉ phụ thuộc một lân cận cố định của pixel vào, không rẽ nhánh phụ thuộc
#       dữ liệu, không rút gọn toàn cục → ánh xạ 1-1 sang fragment shader.
#   (b) toàn bộ thời gian nằm trong MỘT lời gọi OpenCV đã dùng NEON + nhiều luồng. GPU vẫn có
#       thể nhanh hơn, nhưng phần thắng bị chi phí đẩy texture lên/xuống ăn mất phần lớn.
#   (c) có contour / connected component / thống kê từng blob / vòng lặp Python theo dữ liệu.

VERDICT = {
    "colour chain":
        ("a", "toàn bộ chuỗi là hàm theo từng pixel (pow, lerp, ma trận 3×3) — dạng chuẩn của "
              "fragment shader, và nó chạy trên TOÀN khung nên là stage lớn nhất"),
    "  · white balance":
        ("a", "nhân ba hệ số theo kênh; một dòng shader"),
    "  · exposure":
        ("a", "một phép nhân"),
    "  · highlights/shadows":
        ("a", "smoothstep theo độ sáng + log gain — hoàn toàn cục bộ theo pixel"),
    "  · whites/blacks":
        ("a", "cùng dạng với trên"),
    "  · contrast":
        ("a", "đường cong theo pixel quanh điểm giữa"),
    "  · clarity (global)":
        ("b", "chi phí nằm trong guided/boxFilter của OpenCV; shader phải viết lại prefix-sum "
              "hoặc separable box, thắng có nhưng không nhân đôi"),
    "  · texture (global)":
        ("b", "unsharp = GaussianBlur của OpenCV + một phép trộn; phần blur đã SIMD"),
    "  · vibrance/saturation":
        ("a", "luma + chroma scale theo pixel"),
    "  · sRGB→linear":
        ("a", "pow theo pixel — GPU có pow phần cứng, đây là ví dụ sách giáo khoa"),
    "  · linear→sRGB":
        ("a", "như trên"),
    "  · BGR→Lab":
        ("a", "ma trận + hàm mũ theo pixel; GPU làm trong sampler"),
    "  · Lab→BGR":
        ("a", "như trên"),
    "  · tonecurve levels+curve (LUT)":
        ("a", "tra bảng 65536 nấc theo pixel = một texture 1D lookup, rẻ nhất trong tất cả"),
    "  · tonecurve HSL":
        ("a", "tám dải trọng số theo sắc độ, tính theo pixel"),
    "  · tonecurve selective colour":
        ("a", "chín dải mực, tính theo pixel"),

    "skin tone: unify":
        ("b", "lõi là guided filter + thống kê phần trăm trên mask; phần lọc đã là OpenCV, phần "
              "thống kê là rút gọn toàn cục (reduction) — làm được trên GPU nhưng không phải "
              "chỗ dễ ăn"),
    "blemish: remove":
        ("c", "`cv2.inpaint` (Telea) lan từ biên vào theo thứ tự — TUẦN TỰ theo bản chất; port "
              "GPU là đổi thuật toán, không phải đổi ngôn ngữ"),
    "  · blemish DETECT (per-drag!)":
        ("c", "findContours + moments + thống kê từng blob. CẬP NHẬT 29/07: `blemish` đã có "
              "`_SPOT_CACHE`, nên với thanh KHÔNG thuộc nhóm màu thì nó báo 0 lời gọi — bảng "
              "chính đo đúng như vậy. Nhưng cache so sánh ẢNH SAU `skintone.unify`, nên kéo bất "
              "kỳ thanh MÀU nào là trượt và nó chạy lại đủ 91–133 ms. Xem bảng §3b"),
    "wrinkle: reduce":
        ("a", "sau khi ridge map đã cache, phần còn lại là hai Gaussian + trộn theo mask"),
    "  · Frangi ridge map":
        ("b", "ba tầng Hessian = sepFilter2D của OpenCV; và nó đã được cache nên KHÔNG nằm "
              "trên đường kéo"),
    "freqsep: smooth skin":
        ("b", "guided filter + bilateral của OpenCV. Bilateral là ứng viên GPU thật sự (nó là "
              "vòng lặp theo cửa sổ), phần còn lại là boxFilter đã tối ưu"),
    "skin tone: reduce shine":
        ("a", "ngưỡng mềm trên L* + trộn theo mask — theo pixel"),
    "skin tone: dark circles":
        ("a", "như trên, cộng một lần blur"),
    "dodge&burn: even":
        ("b", "masked lowpass = hai boxFilter; theo pixel ở phần còn lại"),
    "dodge&burn: sculpt":
        ("b", "như trên, cộng dựng trường từ các mask vùng đã cache"),
    "freqsep: local contrast (skin)":
        ("b", "GaussianBlur + guided của OpenCV, rồi một phép trộn theo pixel"),
    "skin tone: radiance/temp":
        ("a", "dịch Lab theo mask — theo pixel"),
    "grain: measure noise":
        ("b", "filter2D 3×3 rồi lấy trung bình có mask — một rút gọn toàn cục"),
    "grain: add":
        ("a", "nhiễu Gauss theo pixel; trên GPU sinh bằng hàm băm, không cần RNG tuần tự"),

    "reshape: warp":
        ("a", "cv2.remap = một lần lấy mẫu bicubic; ĐÂY LÀ THỨ GPU SINH RA ĐỂ LÀM, và trên GPU "
              "nó gần như miễn phí (texture sampler làm bicubic bằng phần cứng)"),
    "  · control points":
        ("c", "vài trăm điểm, toàn vòng lặp Python theo bảng SLIDERS — nhưng nó ~1 ms, port "
              "không đáng"),
    "  · displacement field":
        ("a", "MLS trên lưới 192² rồi resize; phép resize và phần smoothstep là theo pixel"),
    "     · MLS solve":
        ("a", "MỖI ĐIỂM LƯỚI ĐỘC LẬP HOÀN TOÀN — 36 864 luồng, mỗi luồng gộp ~N control point "
              "trong thanh ghi. Bản NumPy chậm KHÔNG PHẢI vì phép tính nặng mà vì nó phải hiện "
              "thực hoá các mảng trung gian (m,n,2): ~44 MB mỗi mảng, sáu mảng, tức bị chặn bởi "
              "băng thông bộ nhớ chứ không bởi ALU. Trên GPU những mảng đó KHÔNG TỒN TẠI"),
    "cv2.distanceTransform":
        ("c", "quét hai lượt tuần tự; nhưng nó chỉ phụ thuộc ẢNH + KHUÔN MẶT — đúng ra phải nằm "
              "trong MaskCache chứ không tính lại mỗi lần kéo"),

    "geometry: rotate/crop":
        ("a", "warpAffine + slice = một lần lấy mẫu; GPU làm bằng texture sampler"),
    "geometry: face anchor":
        ("c", "MediaPipe; đã cache trong Session"),

    "io: decode + downscale":
        ("c", "giải mã JPEG là huffman tuần tự; chỉ chạy khi mở ảnh"),
    "landmarks: face mesh":
        ("c", "MediaPipe; chỉ chạy khi mở ảnh"),
    "faceparse: EasyPortrait ONNX 1024":
        ("c", "SegFormer-B0 qua onnxruntime; đã cache MỘT LẦN mỗi ảnh, KHÔNG nằm trên đường "
              "kéo. Nó vẫn là ứng viên tăng tốc, nhưng bằng CoreML/DirectML execution provider "
              "chứ không bằng shader tự viết"),
    "  · faceparse guided refine":
        ("b", "box filter của OpenCV trên bốn kênh; đã cache cùng model"),
    "segment: MediaPipe selfie (dự phòng)":
        ("c", "chỉ chạy khi faceparse hỏng — bảng sẽ báo 0.0 khi model có mặt, và đó là kết "
              "quả ĐÚNG, không phải chỗ đo hỏng"),
    "  · forehead extension":
        ("b", "guided + ngưỡng theo tông da; đã cache"),
    "masks: skin (segment + landmark)":
        ("c", "segmenter ONNX + fillPoly + guided; chỉ chạy khi mở ảnh"),
    "masks: canonical grid": ("a", "hai mgrid + biến đổi affine; đã cache"),
    "masks: region polygon": ("b", "fillPoly + blur; đã cache"),
    "masks: face oval": ("b", "fillPoly; đã cache"),
    "masks: protect (eyes/lips)": ("b", "fillPoly + ellipse; RẺ (2.5 ms ở proxy) nhưng bị dựng "
                                        "LẠI mỗi lần kéo: `pipeline` tạo một `MaskCache` mới "
                                        "toàn khung ngay trước `reshape.warp`. Ở 45 MP nó là "
                                        "126 ms mỗi lần"),

    "crop: slice face box": ("b", "ascontiguousarray = một bản sao bộ nhớ"),
    "copy: to_float": ("b", "astype = một bản sao khung; trên GPU biến mất vì dữ liệu đã ở đó"),
    "copy: to_u8": ("a", "nhân + clip + ép kiểu theo pixel"),
    #: ── BỐN THỨ ĐO ĐƯỢC MÀ KHÔNG PHẢI CÂU HỎI GPU ───────────────────────────────────────
    #: Ghi ở đây vì chúng lộ ra từ chính bảng trên, và bỏ qua chúng thì bảng chỉ dùng được một nửa.
    #: Cập nhật 29/07 — mục 1 đã được sửa MỘT NỬA, mục 4 là mục mới và là mục lớn nhất.
    #:
    #: 1. `blemish.detect` — ĐÃ CÓ CACHE, NHƯNG CHỈ CHO MỘT NỬA SỐ THANH TRƯỢT.
    #:    `blemish._SPOT_CACHE` (thêm sau bản đo 28/07) so sánh ảnh đầu vào bằng `np.array_equal`.
    #:    Ảnh đó là ảnh SAU `skintone.unify`, tức sau toàn bộ chuỗi MÀU. Kéo Skin/Blemish/Reshape
    #:    → cache trúng, 0 lời gọi. Kéo Temperature/Exposure/Curve/HSL → cache TRƯỢT, chạy lại đủ
    #:    91–133 ms mỗi khung. Xem bảng "CÁI GÌ CHẠY LẠI KHI KÉO".
    #:
    #: 2. `cv2.distanceTransform` + `fillPoly` trong `reshape.displacement` chỉ phụ thuộc ẢNH và
    #:    KHUÔN MẶT, không phụ thuộc slider — 4.7 ms ở proxy, ~180 ms ở 45 MP, trả lại mỗi lần kéo.
    #:
    #: 3. `masks.skin` ở 45 MP mất nhiều giây khi mở ảnh, phần lớn là MỘT `cv2.dilate` với kernel
    #:    tỉ lệ IPD (`grow=px(ipd, 0.25)`, IPD ≈ 1690 → 423×423). Không nằm trên đường kéo slider,
    #:    nhưng với một buổi chụp 400 ảnh thì nó nằm thẳng trên đường xuất hàng loạt.
    #:
    #: 4. **`reshape.displacement` CHẠY LẠI KHI KÉO BẤT KỲ THANH NÀO** — mới, và là mục đắt nhất
    #:    trên đường kéo. `pipeline.apply` gọi `reshape.warp` mỗi khung khi `reshape` khác đồng
    #:    nhất, và `warp` gọi `displacement` vô điều kiện. Nhưng `displacement` chỉ phụ thuộc
    #:    (shape, face, ReshapeParams, tuning) — kéo thanh Temperature không đổi một tham số nào
    #:    trong số đó. Cột `mls` của bảng "CÁI GÌ CHẠY LẠI KHI KÉO" báo **1 ở CẢ MƯỜI hàng**.
    #:    Giá phải trả: 220–280 ms mỗi khung ở preview, và nó KHÔNG co lại theo khổ ảnh.
    "residual (bản sao khung, dán mảnh, clip)":
        ("a", "toàn là bản sao/ghi bộ nhớ theo pixel; trên GPU chúng biến mất hoàn toàn vì "
              "không ai phải chép khung qua lại nữa"),
}


# =================================================================================================
# 7. In bảng
# =================================================================================================

_TOP = [
    "io: decode + downscale", "landmarks: face mesh",
    "faceparse: EasyPortrait ONNX 1024", "segment: MediaPipe selfie (dự phòng)",
    "masks: skin (segment + landmark)",
    "masks: canonical grid", "masks: region polygon", "masks: face oval",
    "masks: protect (eyes/lips)",
    "colour chain", "crop: slice face box", "copy: to_float", "copy: to_u8",
    "skin tone: unify", "blemish: remove", "wrinkle: reduce", "freqsep: smooth skin",
    "skin tone: reduce shine", "skin tone: dark circles", "dodge&burn: even",
    "dodge&burn: sculpt", "freqsep: local contrast (skin)", "skin tone: radiance/temp",
    "grain: measure noise", "grain: add", "reshape: warp",
    "geometry: rotate/crop", "geometry: face anchor",
]


def _flat(tree, root):
    """
    Gộp cây thành các dòng của bảng, VÀ đánh dấu dòng nào là con TRỰC TIẾP của gốc.

    Cái dấu đó không phải trang trí. `masks.protect` chạy ở hai chỗ khác hẳn nhau: một lần lúc
    mở ảnh (con trực tiếp), và một lần NỮA bên trong `reshape.warp` mỗi lần kéo (cháu). Gộp
    chúng vào một dòng rồi cộng vào tổng là đếm hai lần đúng phần thời gian đang đi tìm. Chỉ
    dòng `top=True` mới được cộng vào tổng và vào phép tính trần.
    """
    out = {}
    for path, (incl, self_, calls) in tree.items():
        if len(path) < 2 or path[0] != root:
            continue
        leaf, top = path[-1], (len(path) == 2)
        key = leaf if (top or leaf.startswith(" ") or "›" in leaf) else f"{path[-2]} › {leaf}"
        e = out.setdefault(key, [0.0, 0.0, 0, top])
        e[0] += incl; e[1] += self_; e[2] += calls
        e[3] = e[3] or top
    return out


def _root_ms(tree, root):
    """(inclusive, self). `self` của gốc CHÍNH LÀ residual: thời gian trong `pipeline.apply`
    không thuộc hàm nào được bọc — bản sao `to_float`, dán mảnh mặt, `np.clip` cuối."""
    v = tree.get((root,))
    return (v[0], v[1]) if v else (0.0, 0.0)


def _order(labels):
    """Thứ tự in: stage đứng đầu theo `_TOP`, con (`  · `) bám ngay dưới cha của nó."""
    seen, out = set(), []
    for top in _TOP:
        if top in labels:
            out.append(top); seen.add(top)
        for lb in labels:
            if lb.startswith("  ") and lb not in seen and _parent_of(lb) == top:
                out.append(lb); seen.add(lb)
    for lb in labels:
        if lb not in seen:
            out.append(lb)
    return out


_CHILD_PARENT = {
    "  · white balance": "colour chain", "  · exposure": "colour chain",
    "  · highlights/shadows": "colour chain", "  · whites/blacks": "colour chain",
    "  · contrast": "colour chain", "  · dehaze": "colour chain",
    "  · clarity (global)": "colour chain", "  · texture (global)": "colour chain",
    "  · vibrance/saturation": "colour chain", "  · sRGB→linear": "colour chain",
    "  · linear→sRGB": "colour chain", "  · BGR→Lab": "colour chain",
    "  · Lab→BGR": "colour chain",
    "  · tonecurve levels+curve (LUT)": "colour chain", "  · tonecurve HSL": "colour chain",
    "  · tonecurve selective colour": "colour chain",
    "  · blemish DETECT (per-drag!)": "blemish: remove",
    "  · faceparse guided refine": "faceparse: EasyPortrait ONNX 1024",
    "  · forehead extension": "masks: skin (segment + landmark)",
    "  · Frangi ridge map": "wrinkle: reduce",
    "  · control points": "reshape: warp", "  · displacement field": "reshape: warp",
    "     · MLS solve": "reshape: warp",
    "reshape: warp › cv2.remap": "reshape: warp",
    "reshape: warp › cv2.distanceTransform": "reshape: warp",
    "  · displacement field › cv2.distanceTransform": "reshape: warp",
}


def _parent_of(label):
    if label in _CHILD_PARENT:
        return _CHILD_PARENT[label]
    return label.split(" › ")[0] if " › " in label else ""


def table(res: dict, title: str) -> str:
    open_f, first_f, drag_f = (_flat(res["open"], "OPEN (once per image)"),
                               _flat(res["first"], "FIRST render"),
                               _flat(res["drag"], "DRAG render"))
    open_t, open_r = _root_ms(res["open"], "OPEN (once per image)")
    first_t, first_r = _root_ms(res["first"], "FIRST render")
    drag_t, drag_r = _root_ms(res["drag"], "DRAG render")
    res["_residual"] = {"open": open_r, "first": first_r, "drag": drag_r}

    labels = set(open_f) | set(first_f) | set(drag_f)
    z = [0.0, 0.0, 0, False]
    lines = [
        "", "=" * 104,
        title,
        "=" * 104,
        f"{'stage':<44}{'open':>9}{'first':>9}{'drag':>9}{'%drag':>7}{'n/drag':>7}  {'cls':<4}",
        "-" * 104,
    ]
    for lb in _order(sorted(labels)):
        o, f, d = open_f.get(lb, z)[0], first_f.get(lb, z)[0], drag_f.get(lb, z)[0]
        if max(o, f, d) < 0.05:
            continue
        cls = VERDICT.get(lb, ("", ""))[0]
        pct = d / drag_t * 100 if drag_t else 0
        # CỘT `n/drag` — SỐ LẦN GỌI TRONG MỘT KHUNG KÉO, và nó là cột quan trọng thứ hai của
        # bảng. Một stage đắt ở `open`/`first` nhưng `n/drag = 0` ĐÃ ĐƯỢC CACHE: nó chỉ TRÔNG
        # như miễn phí vì nó thật sự miễn phí ở đây. Không có cột này thì không phân biệt được
        # "0.0 ms vì nhanh" với "0.0 ms vì không chạy", và cả hai kết luận dẫn tới hai kế
        # hoạch GPU khác hẳn nhau.
        n = drag_f.get(lb, z)[2]
        lines.append(f"{lb:<44}{o:>9.1f}{f:>9.1f}{d:>9.1f}{pct:>6.1f}%{n:>7d}  {cls:<4}")

    lines.append(f"{'residual (bản sao khung, dán mảnh, clip)':<44}"
                 f"{open_r:>9.1f}{first_r:>9.1f}{drag_r:>9.1f}"
                 f"{(drag_r / drag_t * 100 if drag_t else 0):>6.1f}%{'':>7}  a   ")
    lines.append("-" * 104)
    lines.append(f"{'TOTAL':<44}{open_t:>9.1f}{first_t:>9.1f}{drag_t:>9.1f}{100.0:>6.1f}%")
    if "render_ms" in res:
        # KIỂM CHỨNG PHÉP ĐO. Cùng lời gọi, KHÔNG bọc hàm. Lệch quá vài phần trăm nghĩa là
        # chính máy đo đang bóp méo thứ nó đo, và cả bảng trên vô giá trị.
        d = res["render_ms"] - drag_t
        lines.append(f"{'TOTAL không bọc (kiểm chứng)':<44}{'':>9}{'':>9}"
                     f"{res['render_ms']:>9.1f}   lệch {d:+.1f} ms "
                     f"({d / max(res['render_ms'], 1e-9) * 100:+.1f}%)")
    if "encode_ms" in res:
        lines.append(f"{'+ JPEG encode (q88)':<44}{'':>9}{'':>9}{res['encode_ms']:>9.1f}"
                     f"   → payload {res['jpeg_bytes'] / 1024:.0f} KB")
    if res.get("residual_bench"):
        lines.append("")
        lines.append("  residual đo riêng (những mảnh không phải lời gọi hàm):")
        for k, v in res["residual_bench"].items():
            lines.append(f"    {k:<42}{v:>9.2f} ms")
    lines.append("  (dòng có ' › ' là lời gọi LỒNG — thời gian của nó đã nằm trong dòng cha,")
    lines.append("   không cộng vào TOTAL lần nữa.)")
    return "\n".join(lines)


def ceiling(res: dict) -> str:
    """
    Trần lý thuyết: nếu MỌI stage loại (a) về 0 thì một lần kéo còn bao nhiêu?

    Đây là câu hỏi mà cả kế hoạch GPU đứng hay đổ trên đó. Cố ý LẠC QUAN — nó bỏ qua chi phí
    tải texture lên GPU và đọc kết quả về, nên con số thật sẽ TỆ HƠN. Nếu ngay cả cận lạc quan
    này cũng không đủ tốt thì không cần viết shader nào cả.
    """
    flat = _flat(res["drag"], "DRAG render")
    total, r = _root_ms(res["drag"], "DRAG render")
    a = b = c = 0.0
    for lb, v in flat.items():
        if not v[3]:                          # chỉ con TRỰC TIẾP mới cộng vào tổng
            continue
        cls = VERDICT.get(lb, ("?", ""))[0]
        if cls == "a":
            a += v[0]
        elif cls == "b":
            b += v[0]
        else:
            c += v[0]
    a += r                                    # residual toàn là bản sao khung → loại (a)
    total = max(total, 1e-9)
    lines = [
        "", f"{'  (a) song song hoàn hảo — shader thắng lớn':<52}{a:>8.1f} ms"
            f"{a / total * 100:>7.1f}%",
        f"{'  (b) đã nằm trong một lời gọi OpenCV SIMD':<52}{b:>8.1f} ms{b / total * 100:>7.1f}%",
        f"{'  (c) tuần tự / phụ thuộc dữ liệu':<52}{c:>8.1f} ms{c / total * 100:>7.1f}%",
        f"{'  TRẦN: nếu mọi (a) về 0, một lần kéo còn':<52}{b + c:>8.1f} ms",
    ]
    return "\n".join(lines)


# =================================================================================================
# 8. main
# =================================================================================================


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("--photos", type=int, default=4, help="số ảnh demo (mặc định 4)")
    ap.add_argument("--repeats", type=int, default=7, help="number of drags per measurement; tables report the minimum")
    ap.add_argument("--only", choices=["preview", "export", "transport"], default=None)
    ap.add_argument("--json", type=str, default=None, help="ghi số thô ra file")
    ap.add_argument("--no-threads-bench", action="store_true",
                    help="bỏ bảng 'chia dải nhiều luồng' (nó cấp phát 537 MB ở khổ export)")
    ap.add_argument("--no-by-slider", action="store_true",
                    help="bỏ bảng 'cái gì chạy lại khi kéo thanh nào'")
    ap.add_argument("--browser-js", action="store_true",
                    help="in đoạn JS đo giải mã JPEG trong trình duyệt rồi thoát")
    # NGÂN SÁCH (HM-KT-11, 24/09): bảng + kịch bản + phép đếm ở `bench/ngan_sach.py`; ở đây chỉ là cửa vào.
    ap.add_argument("--check", action="store_true",
                    help="chấm bảng ngân sách (ngan_sach.py); dòng nào vượt/thiếu ⇒ thoát 1")
    ap.add_argument("--ngansach", action="store_true", help="in bảng ngân sách, luôn thoát 0")
    ap.add_argument("--chi", type=str, default=None,
                    help="(ngân sách) chỉ các khoá này, phẩy ngăn — vd preview.da,dem.da20")
    ap.add_argument("--khong-xuat", action="store_true", help="(ngân sách) bỏ kịch bản xuất 45 MP")
    ap.add_argument("--bo-kiem-tai", action="store_true",
                    help="(ngân sách) vẫn chấm dòng thời gian khi máy bận — số kèm nhãn «máy bận»")
    ap.add_argument("--de-xuat", action="store_true",
                    help="(ngân sách) in cơ sở đề xuất = trung vị vừa đo, để đặt lại bảng khi máy rảnh")
    a = ap.parse_args(argv)

    if a.check or a.ngansach:
        import ngan_sach
        return ngan_sach.chay(check=a.check, chi=a.chi.split(",") if a.chi else None,
                              khong_xuat=a.khong_xuat, bo_kiem_tai=a.bo_kiem_tai, de_xuat=a.de_xuat)

    if a.browser_js:
        print(BROWSER_JS)
        return 0

    photos = sorted(PHOTOS_DIR.glob("*.JPG"))[:a.photos]
    if not photos:
        print(f"không thấy ảnh nào trong {PHOTOS_DIR}", file=sys.stderr)
        return 1

    saved = install()
    raw: dict[str, Any] = {"photos": {}, "cv2": cv2.__version__,
                           "threads": cv2.getNumThreads()}
    try:
        # Chi phí của chính phép đo — in ra để người đọc tự trừ nếu muốn.
        f = _wrap(lambda: None, "noop")
        _ON[0] = True
        global _EV
        _EV = []
        t0 = time.perf_counter()
        for _ in range(20000):
            f()
        oh = (time.perf_counter() - t0) / 20000 * 1e6
        _ON[0] = False
        _EV = []
        import os
        la = os.getloadavg()
        print(f"OpenCV {cv2.__version__} · {cv2.getNumThreads()} luồng · "
              f"chi phí mỗi lần bọc {oh:.2f} µs "
              f"(~55 lời gọi/khung → {oh * 55 / 1000:.2f} ms, dưới nhiễu)")
        # LOAD AVERAGE PHẢI ĐƯỢC IN RA. Máy 10 nhân, và mọi con số dưới đây được đo trong lúc
        # nó đang gánh việc khác. Không ghi lại con số này thì phiên đo sau không so được với
        # phiên đo trước, và người đọc không có cách nào biết bảng đang lạc quan hay bi quan.
        print(f"load average {la[0]:.1f} / {la[1]:.1f} / {la[2]:.1f} trên "
              f"{os.cpu_count()} nhân — mọi số dưới đây là MIN qua {a.repeats} lần")

        for p in photos:
            entry: dict[str, Any] = {}
            if a.only in (None, "preview"):
                r = profile_preview(p, realistic(), a.repeats)
                sess = r.pop("_session")
                print(table(r, f"PREVIEW 1600px — {p.name}  ({r['px']}, {r['mp']} MP, "
                                f"IPD {r['ipd']}, hộp mặt {r['crop_px']} = "
                                f"{(r['crop_frac'] or 0) * 100:.0f}% khung)"))
                print(ceiling(r))
                entry["preview"] = _strip(r)
                del sess
                gc.collect()

                v = variants(p, a.repeats)
                print("\n  chi phí BIÊN của từng nhóm thanh trượt (không bọc hàm, min qua N lần):")
                prev = None
                for name, ms in v:
                    d = "" if prev is None else f"   ({ms - prev:+7.1f} ms)"
                    print(f"    {name:<42}{ms:>8.1f} ms{d}")
                    prev = ms
                entry["variants"] = v
                gc.collect()

                if not a.no_by_slider:
                    rows = drag_by_slider(p, a.repeats)
                    print(table_by_slider(rows))
                    entry["by_slider"] = rows
                    gc.collect()
            if a.only in (None, "export"):
                r = profile_export(p, realistic())
                print(table(r, f"EXPORT {r['px']} — {p.name}  ({r['mp']} MP, "
                                f"hộp mặt {r['crop_px']})"))
                print(ceiling(r))
                entry["export"] = _strip(r)
                gc.collect()
            raw["photos"][p.name] = entry

        # ── TRẦN CPU: đo MỘT LẦN, không phải mỗi ảnh ──────────────────────────────────
        # Các phép trong bảng này chạy trên ảnh ngẫu nhiên cùng khổ, không phụ thuộc nội dung
        # ảnh (chúng là phép từng pixel). Đo bốn lần là bốn lần cùng một con số.
        if not a.no_threads_bench and a.only in (None, "preview", "export"):
            print("\n" + "=" * 104)
            print("TRẦN CPU — cùng phép, cùng ảnh, chỉ khác SỐ LUỒNG. Chưa có GPU nào ở đây.")
            print("=" * 104)
            _RP = realistic()
            if a.only in (None, "preview"):
                print(bench_threads((1600, 1067), _RP, "khổ PREVIEW"))
            if a.only in (None, "export"):
                print(bench_threads((8192, 5464), _RP, "khổ EXPORT"))
            print(bench_mls_threads(photos[0], _RP))
            if a.only in (None, "preview"):
                print(bench_preview_scale(photos[0], _RP, a.repeats))
            gc.collect()

        if a.only in (None, "transport"):
            print("\n" + "=" * 104)
            print("VẬN CHUYỂN — POST /preview qua HTTP loopback, engine ở tiến trình riêng")
            print("=" * 104)
            tr = {}
            for p in photos:
                t = profile_transport(p, realistic(), a.repeats)
                tr[p.name] = t
                if "error" in t:
                    print(f"  {p.name}: {t['error']}")
                    continue
                print(f"  {p.name:<32} client {t['client_ms']:>7.1f} ms   "
                      f"engine {t['engine_ms']:>7.1f} ms   "
                      f"HTTP {t['http_ms']:>5.1f} ms   "
                      f"payload {t['payload_bytes'] / 1024:>5.0f} KB   "
                      f"decode(cv2) {t['decode_cv2_ms']:>5.1f} ms")
            raw["transport"] = tr
            print("\n  decode(cv2) chỉ là THAM CHIẾU CPU. Giải mã thật xảy ra trong Chrome bằng")
            print("  createImageBitmap, trên luồng riêng — chạy `--browser-js` để lấy đoạn đo đó.")
    finally:
        restore(saved)

    # ── TỰ KIỂM: ĐÃ GỠ SẠCH LỚP BỌC CHƯA ────────────────────────────────────────────────
    # File này vá thẳng vào 50 hàm của engine tại thời điểm chạy. Nếu `restore()` sót một cái
    # thì mọi thứ chạy sau trong CÙNG tiến trình vẫn bị bọc — im lặng, chậm hơn, và không ai
    # biết. Kiểm bằng chính bất biến nặng nhất của dự án: preset RỖNG không được đổi một pixel.
    # Nó vừa chứng minh lớp bọc đã gỡ, vừa chứng minh phiên đo không làm hỏng gì.
    still = [f"{m.__name__}.{at}" for m, at, _, _ in _TARGETS
             if getattr(getattr(m, at, None), "__qualname__", "").startswith("_wrap.")]
    src = cv2.imread(str(photos[0]), cv2.IMREAD_COLOR)
    src = cv2.resize(src, (400, 600), interpolation=cv2.INTER_AREA)
    f32 = src.astype(np.float32) / 255.0
    delta = float(np.abs(pipeline.apply(f32, RetouchParams(), pipeline._tuning()) - f32).max())
    print(f"\ntự kiểm  ·  hàm còn bị bọc: {len(still)}"
          f"  ·  preset rỗng max|Δ| = {delta:.6f}  "
          f"{'ĐẠT' if (not still and delta == 0.0) else 'TRƯỢT'}")

    if a.json:
        Path(a.json).write_text(json.dumps(raw, indent=1, ensure_ascii=False), encoding="utf-8")
        print(f"\nsố thô → {a.json}")
    return 0


def _strip(r: dict) -> dict:
    """Cây có khoá là tuple — JSON không chịu. Đổi sang chuỗi."""
    out = {}
    for k, v in r.items():
        if k in ("open", "first", "drag"):
            out[k] = {" › ".join(p): [round(x, 3) for x in val] for p, val in v.items()}
        elif not k.startswith("_") or k == "_residual":
            out[k] = v
    return out


if __name__ == "__main__":
    raise SystemExit(main())
