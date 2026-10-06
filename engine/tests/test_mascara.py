"""
CỔNG CỦA TẦNG MASCARA — "mi đậm lên, và KHÔNG có gì khác đậm lên".

    engine/.venv/bin/python engine/tests/test_mascara.py
    engine/.venv/bin/python engine/tests/test_mascara.py --only batbien    (không cần model)

VÌ SAO CÓ FILE NÀY
══════════════════════════════════════════════════════════════════════════════════════════════
`retouch/mascara.py` đứng trên một model (EyelashNet) mà bản thân model CHUỐT CẢ LÔNG MÀY —
trên crop 2×eye_w với trimap "toàn chưa biết", tự đo được tới 27.2% khối alpha là mày
(demo_train_7, mắt phải). Tức lỗi đặc trưng của tầng này không phải "mi xấu" mà là "lông mày
bỗng đen thêm", và đó là loại lỗi người dùng phát hiện trước cái test.

Nên phép đo trung tâm ở đây không đo mi. Nó đo NHỮNG CHỖ KHÔNG ĐƯỢC PHÉP ĐỔI.

NGƯỠNG — ĐẶT BẰNG SỐ ĐO, KHÔNG ĐOÁN
══════════════════════════════════════════════════════════════════════════════════════════════
Đo trên 6 ảnh demo (khổ 1400 px, cả bốn slider = 100, tức ca nặng nhất có thể):

  phép đo                                        min      trung vị    MAX     ngưỡng đặt
  Δ trong dải LÔNG MÀY (nở 0.10×IPD)            0.000000  0.000000  0.000000   == 0 tuyệt đối
  khoảng cách xa nhất của pixel ĐỔI, tới vòng mí  0.238     0.294     0.299 ew   ≤ 0.32 ew
  % px "đậm mạnh" mà GỐC vốn SÁNG hơn trung vị       0%      ~1%       6.19%     ≤ 12%
  thành phần liên thông lớn nhất của vùng đậm    0.022     0.037     0.127 ew²  ≤ 0.30 ew²
  chỗ mi bị LÀM SÁNG (không được có)             0.037     0.082     0.110 L*   ≤ 0.5 L*

`Δ MÀY == 0` không phải may mắn mà là HÌNH HỌC: cổng ép alpha ngoài 0.28×eye_w về 0, còn khe
mày→vòng mí nhỏ nhất đo được trên CẢ 108 mắt của "Demo" / "Ảnh Raw demo" là 0.370 eye_w. Hai con số
không giao nhau, nên ngưỡng đúng là 0, không phải "một chút cũng được".

THƯỚC PHẢI BIẾT TRƯỢT
══════════════════════════════════════════════════════════════════════════════════════════════
Luật của repo: "một phép thử không thể trượt thì tệ hơn không có phép thử". `test_thuoc_do_co_rang`
nới cổng lên 0.45 rồi bắt CHÍNH phép đo trên phải đỏ. Nó đã cứu một lỗi thật ngay trong phiên
dựng module: bản đầu để `_k()` đọc `PENDING_KNOBS[name][0]` — một tuple dựng lúc import — nên
hằng số `GATE` ở đầu module là MÃ CHẾT, sửa nó không đổi một pixel nào. Đọc code không thấy;
phép phá hoại thấy ngay: nới cổng lên 0.80 mà Δ trong vùng mày vẫn đúng 0.0000.

MÁY KHÔNG CHẠY ĐƯỢC MODEL
══════════════════════════════════════════════════════════════════════════════════════════════
Thiếu `models/eyelash_matting_768.onnx` (100 MB, không nằm trong repo) hoặc onnxruntime hỏng
thì các nhóm cần model BỎ QUA ÊM và in rõ lý do — KHÔNG đỏ giả. Nhóm `batbien` và `vang` vẫn
chạy vì chúng đo đúng cái hành vi lúc vắng model.
"""
from __future__ import annotations

import argparse
import pathlib
import sys
import time

import cv2
import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from retouch import core, landmarks, mascara, tuning          # noqa: E402
from retouch.keyframe import SKELETON                          # noqa: E402

DEMO_DIR = pathlib.Path(__file__).resolve().parent.parent.parent / "Demo" / "Ảnh Raw demo"

#: Khổ làm việc của fixture. 1400 px là khổ preview thật của app, và quan trọng hơn: đủ nhỏ để
#: cả bộ test chạy trong ~1 phút mà mi vẫn còn là sợi chứ chưa nhoè thành vệt.
MAX_SIDE = 1400

#: Ảnh: hai ca mắt mở (mi dày / mi thưa), một ca MẮT NHẮM, một ca thường.
IMG_MO = "demo_train_7.JPG"
IMG_THUA = "demo_train_42.jpg.jpg"
IMG_NHAM = "demo_train_14.JPG"
IMG_THUONG = "demo_train_22.JPG"
ALL_IMG = (IMG_MO, IMG_THUA, IMG_NHAM, IMG_THUONG)

# ── Ngưỡng, xem bảng trong docstring ────────────────────────────────────────────────────
BROW_MAX_DELTA = 0.0            # tuyệt đối — hình học bảo đảm, không phải dung sai
FAR_MAX_EW = 0.32               # đo được 0.299
SKIN_STRONG_PCT = 12.0          # đo được 6.20
CC_MAX_EW2 = 0.30               # đo được 0.174
LIGHTEN_MAX_L = 0.5             # đo được 0.110 — đây là nhiễu roundtrip Lab, không phải hiệu ứng
MEMO_SPEEDUP = 20.0             # đo được ~270×
GATE_SABOTAGE = 0.45            # nới tới đây thì mày PHẢI rò

TESTS: list[tuple[str, str, object]] = []
_FIXTURES: dict[str, tuple] = {}
_SKIP: list[str] = []


def test(group: str):
    def wrap(fn):
        TESTS.append((group, fn.__name__, fn))
        return fn
    return wrap


# Tên `test` làm pytest tưởng decorator ĐĂNG KÝ này là một phép thử: nó đòi fixture theo tên
# tham số và nổ «fixture 'group' not found» ở bước setup (5 files had this bug at once).
# Cờ này bảo pytest bỏ qua nó. `TESTS` và khuôn `main()` phía dưới không hề đọc `__test__`, nên
# đường chạy standalone `python test_mascara.py` không đổi một ly. Canh bởi check:pytest-gom.
test.__test__ = False


# ══════════════════════════════════════════════════════════════════════════════════════════════
# FIXTURE + PHÉP ĐO
# ══════════════════════════════════════════════════════════════════════════════════════════════

def _scene(name: str):
    """bgr float32 @1400px + Face — cùng công thức fixture với các test khác trong repo."""
    if name not in _FIXTURES:
        src = core.imread(str(DEMO_DIR / name))
        assert src is not None, f"không đọc được ảnh: {name}"
        h, w = src.shape[:2]
        k = min(1.0, MAX_SIDE / max(h, w))
        bgr = core.to_float(cv2.resize(src, (max(1, round(w * k)), max(1, round(h * k))),
                                       interpolation=cv2.INTER_AREA))
        faces = landmarks.detect(bgr, oval_points=tuning.EngineTuning().oval_points)
        assert faces, f"không dò được mặt: {name}"
        _FIXTURES[name] = (bgr, faces[0], {})
    return _FIXTURES[name]


def _full(name: str):
    """Ảnh đã chuốt mascara HẾT CỠ cả bốn slider — ca nặng nhất, nên cũng là ca đáng đo nhất."""
    key = "out:" + name
    if key not in _FIXTURES:
        bgr, face, cache = _scene(name)
        out = mascara.apply(bgr, [face], amount_l=100.0, amount_r=100.0,
                            lower_l=100.0, lower_r=100.0, matte_cache=cache)
        _FIXTURES[key] = out
    return _FIXTURES[key]


def _brow_band(shape, face, k: float = 0.10) -> np.ndarray:
    """
    Dải LÔNG MÀY, nở `k`×IPD quanh đường skeleton của `keyframe`.

    Cố ý nở RỘNG (0.10×IPD ≈ nửa bề dày một hàng mày) để phép đo khắt khe hơn thực tế: nếu
    matte chỉ liếm vào RÌA mày thôi thì cũng phải bị bắt, chứ không đợi tới lúc nó tô giữa mày.
    """
    m = np.zeros(shape[:2], np.uint8)
    th = max(3, int(round(face.ipd * k)))
    for side in ("brow_left", "brow_right"):
        for ids, _closed in SKELETON[side]:
            cv2.polylines(m, [face.pts[list(ids)].astype(np.int32)], False, 255, th)
    return m > 0


def _ring_dist(shape, face) -> np.ndarray:
    """Khoảng cách tới VÒNG MÍ gần nhất, chuẩn hoá theo eye_w CỦA CHÍNH BÊN ĐÓ.

    Chuẩn hoá theo eye_w chứ không theo px: đó là đúng đơn vị mà `mascara.GATE` sống trong,
    nên ngưỡng ở đây đọc thẳng được ra cổng, và không phụ thuộc khổ ảnh (bất biến (e) của hệ).
    """
    best = np.full(shape[:2], np.inf, np.float32)
    for side in ("l", "r"):
        ring = SKELETON["eye_left" if side == "l" else "eye_right"][0][0]
        _c, ew = mascara.eye_geometry(face, side)
        m = np.zeros(shape[:2], np.uint8)
        cv2.polylines(m, [face.pts[list(ring)].astype(np.int32)], True, 255, 1)
        best = np.minimum(best, cv2.distanceTransform(255 - m, cv2.DIST_L2, 3) / max(ew, 1e-6))
    return best


def _do(name: str) -> dict:
    """Bộ chỉ số đầy đủ cho một ảnh — dựng một lần, mọi test đọc lại."""
    key = "do:" + name
    if key in _FIXTURES:
        return _FIXTURES[key]
    bgr, face, _cache = _scene(name)
    out = _full(name)
    d = np.abs(out - bgr).max(axis=2)
    changed = d > 1e-6
    lab0, lab1 = core.to_lab(bgr), core.to_lab(out)
    dL = lab0[:, :, 0] - lab1[:, :, 0]            # dương = bị LÀM TỐI
    strong = dL >= 5.0                            # "đậm mạnh": đủ để mắt người thấy
    bm = _brow_band(bgr.shape, face)
    rd = _ring_dist(bgr.shape, face)
    _c, ew = mascara.eye_geometry(face, "r")

    # Vùng "đậm mạnh" mà GỐC vốn sáng hơn trung vị hộp mắt = ứng viên VỆT LẠ trên da.
    box = mascara.eye_box(face, "r")
    sub = lab0[max(0, box[1]):box[3], max(0, box[0]):box[2], 0]
    med = float(np.median(sub)) if sub.size else 50.0

    n, _lb, st, _ct = cv2.connectedComponentsWithStats(strong.astype(np.uint8), 8)
    cc = int(st[1:, cv2.CC_STAT_AREA].max()) if n > 1 else 0

    r = dict(
        px_doi=int(changed.sum()),
        brow_delta=float(d[bm].max()) if bm.any() else 0.0,
        brow_px=int((d[bm] > 1e-6).sum()) if bm.any() else 0,
        far_ew=float(rd[changed].max()) if changed.any() else 0.0,
        strong=int(strong.sum()),
        strong_skin=int((strong & (lab0[:, :, 0] > med)).sum()),
        cc_ew2=cc / max(ew * ew, 1e-6),
        lighten=float(np.maximum(lab1[:, :, 0] - lab0[:, :, 0], 0.0).max()),
        ew=ew,
    )
    _FIXTURES[key] = r
    return r


def _co_model() -> bool:
    """Máy này chạy được model không — hỏi MỘT LẦN, và hỏi bằng cách chạy thật."""
    if "co_model" not in _FIXTURES:
        ok = False
        why = ""
        if not mascara.MODEL.exists():
            why = f"thiếu {mascara.MODEL.name} (100 MB, không nằm trong repo)"
        elif not mascara.available():
            why = "mascara.available() = False"
        else:
            try:
                bgr, face, cache = _scene(IMG_MO)
                m = mascara.lash_matte(bgr, face, side="r", matte_cache=cache)
                ok = m is not None
                why = "" if ok else "lash_matte trả None (onnxruntime không chạy được graph)"
            except Exception as exc:                      # noqa: BLE001
                why = f"{type(exc).__name__}: {exc}"
        _FIXTURES["co_model"] = ok
        if not ok:
            _SKIP.append(why)
    return _FIXTURES["co_model"]


def _need_model():
    if not _co_model():
        raise _BoQua(_SKIP[-1] if _SKIP else "không chạy được model")


class _BoQua(Exception):
    """Bỏ qua ÊM — không phải hỏng. Runner in riêng để không ai đọc nhầm thành đỏ."""


# ══════════════════════════════════════════════════════════════════════════════════════════════
# NHÓM `batbien` — không cần model
# ══════════════════════════════════════════════════════════════════════════════════════════════

@test("batbien")
def test_amount_0_tra_ve_dung_mang_vao():
    """
    Preset rỗng KHÔNG được đổi một bit nào — và mạnh hơn: phải trả về CHÍNH object vào.

    Đo `max|Δ| == 0` thôi thì chưa đủ chặt: một bản trả về `bgr.copy()` vẫn qua, rồi ngày nào
    đó có người chèn một roundtrip Lab vào giữa và `max|Δ|` mới nhích lên 1e-4. Chốt bằng
    `is` là chốt luôn cả ý định.
    """
    bgr, face, cache = _scene(IMG_MO)
    for kw in ({}, dict(amount_l=0, amount_r=0, lower_l=0, lower_r=0),
               dict(amount_l=float("nan"), amount_r=-5.0)):
        out = mascara.apply(bgr, [face], matte_cache=cache, **kw)
        assert out is bgr, f"amount rỗng {kw} mà không trả đúng mảng vào"
        assert float(np.abs(out - bgr).max()) == 0.0, f"max|Δ| != 0 với {kw}"


@test("batbien")
def test_khong_co_mat_thi_khong_lam_gi():
    """Ảnh không có mặt (hoặc danh sách rỗng) ⇒ trả nguyên mảng vào, không ném."""
    bgr, _face, _c = _scene(IMG_MO)
    for faces in ([], None):
        out = mascara.apply(bgr, faces, amount_l=100.0, amount_r=100.0)
        assert out is bgr, f"faces={faces!r} mà vẫn đụng vào ảnh"


@test("batbien")
def test_hop_mat_luon_VUONG_va_theo_ipd():
    """
    Hộp crop phải VUÔNG ở mọi khuôn mặt — đã trả giá đúng lỗi này.

    Bản đầu làm tròn riêng hai mép (`round(cx+half)` và `round(cx-half)`) nên bề rộng phụ
    thuộc phần lẻ của tâm mắt: ra hộp 161×162 và vỡ ở phép gán mask (mọi trường bên trong đều
    dựng vuông n×n). Một khuôn mặt lệch nửa pixel là đủ để nổ.
    """
    for nm in ALL_IMG:
        _bgr, face, _c = _scene(nm)
        for side in ("l", "r"):
            x0, y0, x1, y1 = mascara.eye_box(face, side)
            assert (x1 - x0) == (y1 - y0), f"{nm} {side}: hộp {x1-x0}×{y1-y0} KHÔNG vuông"
            _c2, ew = mascara.eye_geometry(face, side)
            # Cạnh = 2×CROP_HALF×eye_w, sai lệch chỉ do làm tròn một lần (≤ 1 px).
            assert abs((x1 - x0) - 2 * mascara.CROP_HALF * ew) <= 1.0, \
                f"{nm} {side}: cạnh {x1-x0} không bám eye_w {ew:.1f}"


@test("batbien")
def test_cung_tren_duoi_chia_dung_theo_the_dau():
    """
    Cung "mi trên" phải thật sự nằm PHÍA TRÊN — kiểm bằng thế đầu, không bằng niềm tin.

    `_arcs` cắt vòng mí tại hai góc mắt rồi tuyên bố cung góc-ngoài→góc-trong là cung TRÊN.
    Đó là một khẳng định về bảng topology của MediaPipe, mà bảng đó nằm ở file khác
    (`keyframe.SKELETON`) và có thể đổi. Hướng "lên" lấy từ `face.roll` chứ không lấy là
    (0,-1): ảnh nghiêng đầu 30° thì trục y của ảnh không còn là trục đứng của khuôn mặt.
    """
    for nm in ALL_IMG:
        _bgr, face, _c = _scene(nm)
        up = np.array([np.sin(face.roll), -np.cos(face.roll)])   # trục ĐỨNG của khuôn mặt
        for side in ("l", "r"):
            u, lo = mascara._arcs(side)
            cu = face.pts[list(u)].astype(np.float64).mean(0)
            cl = face.pts[list(lo)].astype(np.float64).mean(0)
            _c2, ew = mascara.eye_geometry(face, side)
            gap = float((cu - cl) @ up) / ew
            assert gap > 0.02, (f"{nm} {side}: cung 'trên' KHÔNG nằm trên cung 'dưới' "
                                f"(chênh {gap:+.3f} eye_w theo trục đứng của mặt)")


@test("batbien")
def test_pending_knobs_khop_hang_so_module():
    """
    Bảng mô tả núm và hằng số đang chạy phải nói CÙNG một con số.

    Đây là cái chốt cho lỗi đã bắt được lúc dựng module: `PENDING_KNOBS` là tuple dựng lúc
    import, còn đường chạy thật đi qua `_KNOB_CONST` → `globals()`. Hai nguồn sự thật cho một
    con số thì sớm muộn cũng lệch, và lệch ở đây nghĩa là Control Center hiển thị một giá trị
    còn ảnh chạy bằng giá trị khác.
    """
    for name, const in mascara._KNOB_CONST.items():
        assert name in mascara.PENDING_KNOBS, f"núm `{name}` chạy được mà không được mô tả"
        assert mascara.PENDING_KNOBS[name][0] == getattr(mascara, const), \
            (f"`{name}`: PENDING_KNOBS ghi {mascara.PENDING_KNOBS[name][0]} nhưng hằng số "
             f"`{const}` đang là {getattr(mascara, const)}")
    for name in mascara.PENDING_KNOBS:
        assert name in mascara._KNOB_CONST, f"núm `{name}` được mô tả mà KHÔNG có đường đọc"


@test("batbien")
def test_gate_nam_duoi_khe_may_thuc_te():
    """
    TIỀN ĐỀ HÌNH HỌC mà cả cái cổng đứng lên: mày phải xa vòng mí hơn `GATE`.

    Nếu một ngày có khuôn mặt mà mày sà xuống trong `GATE × eye_w` thì cổng KHÔNG còn chặn
    được mày nữa, và mọi phép đo "Δ mày = 0" ở dưới trở thành may mắn. Case này nói ra điều
    đó trước khi ảnh nói. Quét trên bộ ảnh test; số của CẢ 108 mắt (min 0.370) nằm trong
    docstring của `mascara.py`.
    """
    for nm in ALL_IMG:
        _bgr, face, _c = _scene(nm)
        for side in ("l", "r"):
            _c2, ew = mascara.eye_geometry(face, side)
            ring = SKELETON["eye_left" if side == "l" else "eye_right"][0][0]
            R = face.pts[list(ring)].astype(np.float64)
            B = np.concatenate([face.pts[list(i)] for i, _cl in
                                SKELETON["brow_left" if side == "l" else "brow_right"]])
            gap = min(float(np.hypot(*(B - r).T).min()) for r in R) / ew
            assert gap > mascara.GATE * 1.15, \
                (f"{nm} {side}: khe mày→mí {gap:.3f} eye_w quá sát cổng {mascara.GATE} "
                 f"— cổng mất dư an toàn")


# ══════════════════════════════════════════════════════════════════════════════════════════════
# NHÓM `vang` — hành vi lúc VẮNG model
# ══════════════════════════════════════════════════════════════════════════════════════════════

@test("vang")
def test_thieu_model_khong_nem_va_khong_doi_anh():
    """
    Thiếu file model ⇒ `available()` False và `apply` trả nguyên ảnh — KHÔNG ném.

    Máy chưa tải 100 MB model vẫn phải mở được app và kéo được mọi slider khác. Đây đúng
    hợp đồng của `inpaint_lama.available`, và nó chỉ có nghĩa nếu được thử — nhánh này theo
    định nghĩa chỉ chạy vào ngày file vắng mặt, tức chưa bao giờ chạy thật.
    """
    bgr, face, _c = _scene(IMG_MO)
    goc_model, goc_sess, goc_fail = mascara.MODEL, mascara._SESSION, mascara._FAILED
    try:
        mascara.MODEL = pathlib.Path("/khong/he/ton/tai/eyelash_KHONG_CO.onnx")
        mascara._SESSION = None
        mascara._FAILED = False
        assert not mascara.available(), "thiếu file mà available() vẫn True"
        out = mascara.apply(bgr, [face], amount_l=100.0, amount_r=100.0, lower_l=100.0)
        assert out is bgr, "thiếu model mà vẫn đụng vào ảnh"
        m = mascara.lash_matte(bgr, face, side="r", matte_cache={})
        assert m is None, "thiếu model mà lash_matte không trả None"
    finally:
        mascara.MODEL, mascara._SESSION, mascara._FAILED = goc_model, goc_sess, goc_fail
    assert mascara.available() == (goc_model.exists() and not goc_fail), \
        "dọn dẹp hỏng — trạng thái module không về như cũ"


@test("vang")
def test_latch_FAILED_khong_thu_lai_mai():
    """
    Nạp hỏng MỘT LẦN thì chốt luôn, không thử lại mỗi khung hình.

    Không có latch thì mỗi lần kéo slider là một lần cố nạp 100 MB rồi lại hỏng — app đứng
    hình vì một thứ đã biết là không chạy được.
    """
    goc_model, goc_sess, goc_fail = mascara.MODEL, mascara._SESSION, mascara._FAILED
    try:
        mascara.MODEL = pathlib.Path(__file__)      # tồn tại nhưng KHÔNG phải ONNX
        mascara._SESSION = None
        mascara._FAILED = False
        assert mascara.available(), "file có thật thì available() phải True TRƯỚC khi thử nạp"
        assert mascara._session() is None, "nạp một file không phải ONNX mà không None"
        assert mascara._FAILED, "nạp hỏng mà latch _FAILED không bật"
        assert not mascara.available(), "latch bật rồi mà available() vẫn True"
    finally:
        mascara.MODEL, mascara._SESSION, mascara._FAILED = goc_model, goc_sess, goc_fail


# ══════════════════════════════════════════════════════════════════════════════════════════════
# NHÓM `cong` — cần model
# ══════════════════════════════════════════════════════════════════════════════════════════════

@test("cong")
def test_khoi_delta_trong_LONG_MAY_bang_0():
    """LỖI ĐẶC TRƯNG CỦA MODEL NÀY. Ngưỡng là 0 tuyệt đối, vì hình học cho phép đòi đúng 0."""
    _need_model()
    for nm in ALL_IMG:
        r = _do(nm)
        assert r["brow_delta"] <= BROW_MAX_DELTA, \
            (f"{nm}: mascara chạm vào LÔNG MÀY — max|Δ| = {r['brow_delta']:.6f} trên "
             f"{r['brow_px']} px")


@test("cong")
def test_delta_chi_nam_trong_vanh_mat_theo_ipd():
    """Mọi pixel ĐỔI phải nằm trong `GATE + dư` tính từ vòng mí, đo theo eye_w."""
    _need_model()
    for nm in ALL_IMG:
        r = _do(nm)
        assert r["px_doi"] > 0, f"{nm}: mascara 100 mà không đổi một pixel nào"
        assert r["far_ew"] <= FAR_MAX_EW, \
            (f"{nm}: có pixel đổi cách vòng mí {r['far_ew']:.3f} eye_w, quá "
             f"{FAR_MAX_EW} (cổng {mascara.GATE} + phần nở dày)")


@test("cong")
def test_khong_bao_gio_lam_SANG_soi_mi():
    """
    Mascara chỉ được LÀM TỐI. Sợi nào vốn tối hơn màu mascara thì để yên.

    Không chặn thì kéo về màu son sẽ LÀM SÁNG chính những sợi đen nhất — mi hoá xám, đúng
    ngược với thứ người dùng vừa bấm. Dư địa còn lại (0.5 L*) là nhiễu roundtrip Lab→BGR,
    không phải hiệu ứng: đo được cao nhất 0.110 L*.
    """
    _need_model()
    for nm in ALL_IMG:
        r = _do(nm)
        assert r["lighten"] <= LIGHTEN_MAX_L, \
            f"{nm}: có chỗ bị LÀM SÁNG {r['lighten']:.3f} L* — vượt nhiễu roundtrip"


@test("cong")
def test_thuoc_do_co_rang():
    """
    CHỐT CHỐNG PHÉP THỬ RỖNG — nới cổng ra thì `test_khoi_delta_trong_LONG_MAY_bang_0` PHẢI đỏ.

    Cổng đúng và cổng-không-làm-gì nhìn giống hệt nhau từ ngoài: cả hai đều cho Δ mày = 0.
    Case này ép cho đỏ một lần rồi trả lại. Nó đã bắt được lỗi `GATE` là mã chết (xem
    docstring đầu file) — không có nó thì module ship với một cổng không nối vào đâu cả.
    """
    _need_model()
    bgr, face, _c = _scene(IMG_MO)
    goc = mascara.GATE
    try:
        mascara.GATE = GATE_SABOTAGE
        out = mascara.apply(bgr, [face], amount_l=100.0, amount_r=100.0, matte_cache={})
        d = np.abs(out - bgr).max(axis=2)
        bm = _brow_band(bgr.shape, face)
        ro = int((d[bm] > 1e-6).sum())
        assert ro > 0, (f"nới cổng lên {GATE_SABOTAGE} mà Δ trong lông mày vẫn = 0 — "
                        f"phép đo KHÔNG đo cổng, hoặc `GATE` không nối vào đường chạy")
    finally:
        mascara.GATE = goc
    assert mascara.GATE == goc, "dọn dẹp hỏng — GATE không về như cũ"


# ══════════════════════════════════════════════════════════════════════════════════════════════
# NHÓM `nham` — MẮT NHẮM, ca đã biết là hiểm
# ══════════════════════════════════════════════════════════════════════════════════════════════

@test("nham")
def test_mat_nham_khong_sinh_vet_la():
    """
    Ảnh mắt nhắm/cụp: matte dễ gộp chân mi thành VỆT ĐẶC rồi tô lem sang da.

    Tiêu chí ĐO ĐƯỢC, ba mặt — vì "trông không lạ" thì không phải là một phép đo:
      1. phần "đậm mạnh" (ΔL ≥ 5) rơi lên pixel vốn SÁNG hơn trung vị hộp mắt ≤ 12%
         — mascara làm đậm thứ VỐN ĐÃ TỐI; tô lên da sáng là định nghĩa của vệt lạ;
      2. mảng liên thông lớn nhất của vùng đậm mạnh ≤ 0.30 × eye_w² — mi thật là sợi THƯA,
         vệt hỏng là một MẢNG;
      3. Δ vẫn nằm trọn trong cổng (mắt nhắm không được làm cổng trượt).
    Đo trên chính demo_train_14: 0.00% · 0.027 ew² — dư hết biên và 11× so với ngưỡng.
    """
    _need_model()
    r = _do(IMG_NHAM)
    assert r["strong"] > 0, "mắt nhắm mà mascara 100 không làm đậm được gì — mi biến mất?"
    pct = 100.0 * r["strong_skin"] / max(r["strong"], 1)
    assert pct <= SKIN_STRONG_PCT, \
        (f"{IMG_NHAM}: {pct:.2f}% vùng đậm mạnh rơi lên chỗ GỐC vốn sáng — vệt lem lên da")
    assert r["cc_ew2"] <= CC_MAX_EW2, \
        (f"{IMG_NHAM}: mảng liên thông lớn nhất {r['cc_ew2']:.3f} eye_w² — đây là VỆT ĐẶC "
         f"chứ không phải sợi mi")
    assert r["far_ew"] <= FAR_MAX_EW, f"{IMG_NHAM}: Δ rò ra {r['far_ew']:.3f} eye_w"


@test("nham")
def test_moi_anh_deu_khong_lem_len_da():
    """Cùng thước với case trên, chạy trên CẢ bốn ảnh — mắt mở cũng không được lem."""
    _need_model()
    for nm in ALL_IMG:
        r = _do(nm)
        pct = 100.0 * r["strong_skin"] / max(r["strong"], 1)
        assert pct <= SKIN_STRONG_PCT, f"{nm}: {pct:.2f}% vùng đậm mạnh lem lên da sáng"
        assert r["cc_ew2"] <= CC_MAX_EW2, f"{nm}: mảng đặc {r['cc_ew2']:.3f} eye_w²"


@test("nham")
def test_mi_duoi_TAT_thi_khong_cham_mi_duoi():
    """
    Mi dưới mặc định TẮT (Đại ca chốt "làm luôn nhưng tắt sẵn") — và tắt phải là TẮT THẬT.

    Phép đo: khối Δ nằm gần cung DƯỚI hơn cung TRÊN, khi `lower_*` = 0, phải nhỏ hơn hẳn so
    với khi `lower_*` = 100. Không đòi bằng 0: chuyển tiếp giữa hai nửa là MỀM (0.02 eye_w)
    nên vài pixel sát khoé mắt luôn dính cả hai — biên cứng mới là thứ sinh vạch trên ảnh.
    """
    _need_model()
    bgr, face, cache = _scene(IMG_MO)
    a_tat = mascara.apply(bgr, [face], amount_l=100.0, amount_r=100.0, matte_cache=cache)
    a_bat = mascara.apply(bgr, [face], amount_l=100.0, amount_r=100.0,
                          lower_l=100.0, lower_r=100.0, matte_cache=cache)
    lo = np.zeros(bgr.shape[:2], np.float32)
    for side in ("l", "r"):
        box = mascara.eye_box(face, side)
        got = cache.get(mascara._cache_key(bgr, face, side))
        assert got is not None, "matte phải nằm sẵn trong cache sau hai lượt apply"
        _a, w_up, _b = got
        mascara._accum_max(lo, (1.0 - w_up).astype(np.float32), box)
    duoi = lo > 0.8                      # rõ ràng thuộc nửa DƯỚI, không phải vùng giao
    k_tat = float(np.abs(a_tat - bgr).max(axis=2)[duoi].sum())
    k_bat = float(np.abs(a_bat - bgr).max(axis=2)[duoi].sum())
    assert k_bat > 0.0, "bật mi dưới mà không có Δ nào ở nửa dưới"
    assert k_tat < 0.10 * k_bat, \
        (f"mi dưới TẮT mà vẫn ăn {100*k_tat/max(k_bat,1e-9):.1f}% khối Δ của lúc BẬT "
         f"— mặc định 0 không còn là 'không làm gì'")


# ══════════════════════════════════════════════════════════════════════════════════════════════
# NHÓM `memo` — khế ước hiệu năng
# ══════════════════════════════════════════════════════════════════════════════════════════════

@test("memo")
def test_matte_memo_lan_hai_nhanh_han_han():
    """
    Matte phụ thuộc ẢNH + MẶT, KHÔNG phụ thuộc slider — nên lần hai phải gần như miễn phí.

    Đây không phải tối ưu vặt: model chạy 1.3–2.2 s MỘT MẮT trên CPU. Không có memo thì mỗi
    lần nhích slider là ~3 s cho một mặt, tức tính năng không dùng được. In số ra để lần sau
    có ai làm chậm đi thì thấy ngay.
    """
    _need_model()
    bgr, face, _c = _scene(IMG_THUONG)
    cache: dict = {}
    t0 = time.perf_counter()
    m1 = mascara.lash_matte(bgr, face, side="r", matte_cache=cache)
    t1 = time.perf_counter() - t0
    t0 = time.perf_counter()
    m2 = mascara.lash_matte(bgr, face, side="r", matte_cache=cache)
    t2 = time.perf_counter() - t0
    assert m1 is not None and m2 is not None
    assert np.array_equal(m1, m2), "memo trả về matte KHÁC lần đầu"
    speed = t1 / max(t2, 1e-9)
    print(f"        · matte lần 1 = {t1*1000:.0f} ms · lần 2 = {t2*1000:.1f} ms "
          f"· nhanh hơn {speed:.0f}×")
    assert speed >= MEMO_SPEEDUP, \
        f"memo chỉ nhanh hơn {speed:.1f}× (đòi ≥ {MEMO_SPEEDUP:.0f}×) — matte không được cache"


@test("memo")
def test_mi_tren_va_mi_duoi_dung_CHUNG_mot_luot_suy_luan():
    """
    Xin mi dưới sau khi đã có mi trên KHÔNG được tốn thêm một lượt model.

    Chạy hai lượt cho hai nửa vừa đắt gấp đôi vừa sinh đường nối giữa hai matte hơi khác nhau.
    """
    _need_model()
    bgr, face, _c = _scene(IMG_THUA)
    cache: dict = {}
    t0 = time.perf_counter()
    mascara.lash_matte(bgr, face, side="l", matte_cache=cache)
    t1 = time.perf_counter() - t0
    t0 = time.perf_counter()
    lo = mascara.lash_matte(bgr, face, side="l", lower=True, matte_cache=cache)
    t2 = time.perf_counter() - t0
    assert lo is not None and float(lo.max()) > 0.0, "mi dưới rỗng"
    assert t2 < t1 / MEMO_SPEEDUP, \
        f"lấy mi dưới tốn {t2*1000:.0f} ms sau khi đã có mi trên ({t1*1000:.0f} ms) — chạy lại model"


@test("memo")
def test_khoa_memo_phan_biet_KHO_ANH():
    """
    Khoá memo phải gồm khổ ảnh + hộp mắt.

    Người gọi (MaskCache) có thể vô tình dùng lại một dict cho preview 900 px và export đầy
    khổ. Khoá trần `"lash:l"` khi đó trả matte của khổ kia — sai lệch lặng lẽ, khó ngờ nhất
    trong họ. Kiểm bằng chính hàm khoá, không cần chạy model.
    """
    bgr, face, _c = _scene(IMG_MO)
    k1 = mascara._cache_key(bgr, face, "r")
    k2 = mascara._cache_key(bgr, face, "l")
    assert k1 != k2, "hai mắt dùng chung một khoá"
    assert k1.startswith("makeup:lash"), f"khoá không nằm trong không gian tên MaskCache: {k1}"
    nho = cv2.resize(bgr, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    assert mascara._cache_key(nho, face.scaled(0.5), "r") != k1, \
        "đổi khổ ảnh mà khoá memo không đổi — sẽ đọc nhầm matte của khổ kia"


# ══════════════════════════════════════════════════════════════════════════════════════════════
# NHÓM `day` — phần "dày", nở vuông góc sợi
# ══════════════════════════════════════════════════════════════════════════════════════════════

@test("day")
def test_no_vuong_goc_khong_keo_DAI_soi():
    """
    Nở vuông góc phải làm sợi TO RA, không làm sợi DÀI RA.

    Đây là ranh giới đã chốt của cả tính năng: "sinh sợi mới" bị loại vì đo được 0% tác dụng,
    nên một phép nở lén kéo dài đầu sợi là lặng lẽ làm đúng việc đã bị loại.

    Bài thử tổng hợp: một sợi NGANG mảnh. Nở vuông góc phải cho chiều CAO tăng còn chiều RỘNG
    đứng yên. Dùng sợi tổng hợp chứ không dùng matte thật vì ở đây cần biết TRƯỚC đáp án —
    trên matte thật thì "sợi dài thêm bao nhiêu" chính là thứ đang phải đo, không thể vừa là
    đề vừa là đáp án.
    """
    a = np.zeros((81, 81), np.float32)
    a[40, 20:61] = 1.0                            # sợi ngang, dày 1 px, dài 41 px
    for r, cao_doi in ((1, 3), (2, 5), (3, 7)):
        out = mascara.thicken(a, r)
        assert out.max() <= 1.0 and out.min() >= 0.0, f"r={r}: nở làm alpha ra ngoài [0,1]"
        # (a) DÀY: bề dày vuông góc phải đúng 2r+1.
        ys, _xs = np.nonzero(out > 0.05)
        cao = ys.max() - ys.min() + 1
        assert cao >= cao_doi, f"r={r}: bề dày {cao} px, chờ ≥ {cao_doi} — không dày lên"
        # (b) KHÔNG DÀI: đo trên CHÍNH TRỤC của sợi (hàng 40), phải đúng 0 ngoài hai đầu.
        #     Đây mới là phép đo đúng, và bản trước đo SAI: nó đo bề rộng hộp bao, mà hộp
        #     bao rộng ra 4 px không phải vì sợi dài thêm — trục sợi vẫn đúng 41 px — mà vì
        #     ĐẦU SỢI được bo tròn khi dày lên (alpha ~0.1 ở hai góc chéo). Sợi to ra thì
        #     đầu sợi tròn theo là ĐÚNG; bắt hộp bao đứng yên là bắt sai một hiện tượng thật.
        truc = out[40]
        assert float(truc[61:].max()) == 0.0 and float(truc[:20].max()) == 0.0, \
            (f"r={r}: sợi DÀI thêm dọc trục — alpha ngoài đầu sợi "
             f"{max(float(truc[61:].max()), float(truc[:20].max())):.3f}")
        # (c) phần bo đầu sợi phải MỜ, không được thành một đoạn mi mới.
        _ys2, xs2 = np.nonzero(out > 0.20)
        assert xs2.max() - xs2.min() + 1 == 41, \
            f"r={r}: có alpha ≥ 0.20 ngoài chiều dài gốc — đó là mi mọc thêm, không phải bo đầu"
    # (d) ĐẲNG HƯỚNG: mi mọc theo mọi hướng, nên nở phải mạnh như nhau ở ngang · dọc · chéo.
    #     Bản trước lệch 41% (chéo 2.89× so với ngang 4.92×) vì nhân đoạn thẳng chuẩn hoá
    #     theo Euclid — xem `_dir_kernels`. Dư địa 5% là giới hạn lưới vuông, đo được 0.1–1.5%.
    d = np.zeros((81, 81), np.float32)
    d[np.arange(25, 55), np.arange(25, 55)] = 1.0
    v = np.zeros((81, 81), np.float32)
    v[20:61, 40] = 1.0
    for r in (1, 2, 3):
        ty = {k: float(mascara.thicken(m, r).sum()) / float(m.sum())
              for k, m in (("ngang", a), ("dọc", v), ("chéo", d))}
        lech = (max(ty.values()) - min(ty.values())) / max(ty.values())
        assert lech < 0.05, f"r={r}: nở lệch theo hướng {100*lech:.1f}% — {ty}"


@test("day")
def test_no_khong_dung_toi_matte_rong():
    """Matte rỗng nở ra vẫn phải rỗng, và bán kính < 1 là phép đồng nhất."""
    a = np.zeros((32, 32), np.float32)
    assert mascara.thicken(a, 3) is a or not np.any(mascara.thicken(a, 3)), "matte rỗng mà nở ra gì đó"
    b = np.random.RandomState(0).rand(32, 32).astype(np.float32)
    assert mascara.thicken(b, 0) is b, "bán kính 0 phải trả đúng mảng vào"


# ══════════════════════════════════════════════════════════════════════════════════════════════
# RUNNER
# ══════════════════════════════════════════════════════════════════════════════════════════════

def run(selected: set[str] | None = None) -> bool:
    rows = [row for row in TESTS if not selected or row[0] in selected]
    if not rows:
        print(f"Không có test cho nhóm: {sorted(selected or ())}")
        return False
    ok = True
    n_bo = 0
    for group, name, fn in rows:
        try:
            fn()
            print(f"  ĐẠT  [{group}] {name}")
        except _BoQua as exc:
            n_bo += 1
            print(f"  BỎ   [{group}] {name}: {exc}")
        except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
            ok = False
            print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    print("\n" + "=" * 72)
    if n_bo:
        # BỎ QUA ÊM, KHÔNG ĐỎ GIẢ: máy không có model 100 MB vẫn phải chạy được bộ test.
        print(f"BỎ QUA {n_bo} case cần model — lý do: {_SKIP[0] if _SKIP else 'không rõ'}")
    print(f"{'ĐẠT' if ok else 'HỎNG'} {len(rows) - n_bo} case · "
          f"{len({g for g, _, _ in rows})} nhóm")
    return ok


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="", help="nhóm: batbien, vang, cong, nham, memo, day")
    ns = ap.parse_args()
    selected = {x.strip() for x in ns.only.split(",") if x.strip()} or None
    return 0 if run(selected) else 1


if __name__ == "__main__":
    raise SystemExit(main())
