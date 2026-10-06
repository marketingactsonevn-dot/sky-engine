"""
Locks the COMPUTE BOX of `wrinkle.reduce` (the "wrinkle on large faces" optimisation).

`reduce` no longer filters the whole working box: every radius-based op (Frangi, dilate, feather,
two Gaussian bands, the depth gate) runs on the bbox of `(wregion > 0) ∪ (wsub > 0)` padded by
EXACTLY that op's radius, and the slice is pasted back; outside the bbox the result reduces to
`clip(sub)` because `k` is exactly 0.0 there — the same argument as `core.poly_mask` and
`reshape._fade_field`.

The invariant is 0 PIXELS DIFFERENT, and a box bug does NOT raise: a margin one pixel short only
leaves one row of pixels reading the replicate border — hard for an eye to find, instant for this
test. So each case compares the optimised version against a REFERENCE that copies the CURRENT
algorithm verbatim in whole-box form (built from the module's own helpers — if a helper changes both
sides change, so the comparison measures only the BOX part). The reference must stay IN SYNC with
`_lop_tan_so` whenever the algorithm gains an op: a stale reference once made the edge case fail
spuriously (0.0568) for two sprints. Edge cases are where boxes die: face against the frame edge
(box clamped to the edge), box overflowing the frame (face pushed out, `_work_box` falls back to the
whole frame), no slider (image returned unchanged). The negative-control case proves the ruler CAN
see a difference — without it every zero above could be the zero of a blind comparison.

SECOND GROUP (cases 6–11): the BAND-LIMITED PATCH branch for deep grooves LaMa leaves behind
(`wrinkle._va_dai`, RT-01). It does not measure the box but four other things: the safety gate must
judge EACH component, weights must not live outside `clamp`, the branch must REACH the case it fixes
(machine without the ONNX payload) and lower the residual, and the "slider ≤ 50 is pure frequency
separation" contract must still hold. Each case has a CONTROL — three of the six failed on the
branch's own first version.

THIRD GROUP (cases 12–15): TIER TWO of the band patch segmentation (`wrinkle._dao_tang_hai`, RT-01
round 2) — it reaches grooves of medium depth just below the LaMa seed (12, red before tier two
existed), only ADDS islands without widening tier-one components and drops whole islands touching
the forbidden area (13, with a positive control); the BOX-OFFSET bug of the ramp numerator when the
eye slider is on (14, red on the old code: level 50 off by 0.127 from the frequency path); and the
HARD DEPENDENCY between the two (15, red on tier two without the box-offset fix — a preset with every
slider at 45 pastes tier-two islands).

Chạy:  engine/.venv/bin/python tests/test_wrinkle_box.py
   hoặc engine/.venv/bin/python -m pytest tests/test_wrinkle_box.py -q
"""
from __future__ import annotations

import dataclasses
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import landmarks, masks, tuning, wrinkle  # noqa: E402
from retouch.core import imread, to_float  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "BCPP_03062026_L3_8.JPG"


def _fixture(long_edge: int = 800):
    src = imread(str(DEMO))
    h, w = src.shape[:2]
    k = long_edge / max(h, w)
    bgr = to_float(cv2.resize(src, (round(w * k), round(h * k)),
                              interpolation=cv2.INTER_AREA))
    t = tuning.EngineTuning()
    faces = landmarks.detect(bgr, oval_points=t.oval_points)
    assert faces, f"fixture không dò được mặt: {DEMO}"
    return bgr, faces[0], t


def _doi_mat(face, dx: float, dy: float):
    """Dời mọi toạ độ khuôn mặt — đúng phép dời của `pipeline._crop`."""
    off = np.array([dx, dy], np.float32)
    return dataclasses.replace(
        face,
        pts=face.pts - off,
        oval=face.oval - off,
        eye_l=face.eye_l - off,
        eye_r=face.eye_r - off,
        regions={k: v - off for k, v in face.regions.items()},
    )


def _params(**vals) -> RetouchParams:
    p = RetouchParams()
    for k, v in vals.items():
        setattr(p.wrinkle, k, v)
    return p


def _reduce_tham_chieu(bgr, face, p, t, mc, editable=None):
    """
    WHOLE-BOX algorithm of the CURRENT version (kept in sync with `_lop_tan_so`): every op copied
    verbatim but computed over the WHOLE working box, without the `_hop`/`_lat` compute box. This
    is the RULER of the test set: every margin/slice bug of the optimised version shows up as
    differing pixels.

    A stale copy once lacked W1b (face-edge exclusion band), W1c (depth gate only where there is
    ink), the p50 background subtraction and the `_CONG_SOFT` cap — the ruler was outdated, the box
    was fine (old ruler vs live code differed even on the FULL FRAME, max|Δ|=0.0531).

    KHÔNG chép nhánh LaMa vào thước: nhánh đó SỐNG từ 08/08 (không còn treo `if False`),
    nhưng luật ③ «amount ≤ 50 THUẦN tần-số» bảo đảm blend LaMa = 0 với mọi tham số của bộ
    kiểm này (toàn ≤ 50) — ĐÃ ĐO 20/08: reduce(lama=True) vs reduce(lama=False) trên chính
    các ca ở đây cho max|Δ| = 0.0, 0 px lệch.

    THỨ TỰ nhân vào `soft0` phải giữ nguyên văn (hair → viền → cổng-mực → chuẩn-hoá →
    `_CONG_SOFT`): phép nhân float không giao hoán tuyệt đối theo bit, đảo thứ tự là lệch
    bit mà nhìn mã vẫn «đủ món».
    """
    out = bgr.astype(np.float32, copy=True)
    w = wrinkle._weights(p, mc, editable)
    if not np.any(w > 1e-3):
        return out
    y0, y1, x0, x1 = wrinkle._work_box(face, out.shape[:2])
    sub = out[y0:y1, x0:x1]
    wsub = w[y0:y1, x0:x1]
    if not np.any(wsub > 1e-3):
        return out

    # `wregion` nguồn `_region_source` — ĐÚNG nguồn của `_lop_tan_so` hiện tại (nó đã gộp
    # `_vung_no` + `body_region` bên trong); lệch nguồn là lệch band/p95.
    active = tuple(sorted(f for f in wrinkle.SLIDER_REGIONS
                          if float(getattr(p, f, 0.0)) > 0.0))
    wregion = np.zeros(mc.shape, np.float32)
    for fld in active:
        for name in wrinkle.SLIDER_REGIONS[fld]:
            np.maximum(wregion, wrinkle._region_source(mc, name), out=wregion)
    wregion = wregion[y0:y1, x0:x1]

    # Ridge → dilate → feather trên NGUYÊN hộp làm việc (bản sống tính trên hộp nới lề).
    ridge = wrinkle._ridge_cached(bgr, face, t, mc, (y0, y1, x0, x1))
    scales = tuple(float(s) for s in t.wrinkle_scales) or (0.008,)
    rad = int(max(1, round(max(scales) * face.ipd * float(t.wrinkle_ridge_grow))))
    f_sig = max(scales) * face.ipd * float(t.wrinkle_ridge_feather)
    grown = cv2.dilate(ridge, cv2.getStructuringElement(
        cv2.MORPH_ELLIPSE, (2 * rad + 1, 2 * rad + 1)))
    soft0 = np.clip(wrinkle._gblur(grown, f_sig), 0.0, 1.0)

    # ── W1b: DẢI CẤM VIỀN MẶT (07/08/2026) — polyline toạ độ khung, trừ gốc hộp làm việc ──
    from retouch import reshape as _rs
    bnd = _rs._face_boundary_polyline(face, mc)
    if bnd is None:
        bnd = np.asarray(face.oval, np.float32)
    if bnd is not None and len(bnd) >= 3:
        th_b = max(3, int(round(0.05 * face.ipd)))
        f_b = max(1.0, 0.02 * face.ipd)
        gb = np.zeros(sub.shape[:2], np.float32)
        poly = np.round(np.asarray(bnd, np.float32)
                        - np.array([x0, y0], np.float32)).astype(np.int32)
        cv2.polylines(gb, [poly], True, 1.0, th_b)
        soft0 = soft0 * (1.0 - np.clip(wrinkle._gblur(gb, f_b), 0.0, 1.0))

    # Hai dải Gaussian — G(σ_lo) tính MỘT lần, dùng chung cho mid lẫn lift (như bản sống).
    sigma_hi = max(max(min(scales), wrinkle._BAND_HI_SIGMA_IPD) * face.ipd,
                   float(t.wrinkle_sigma_min_px))
    sigma_lo = max(scales) * face.ipd * float(t.wrinkle_band_lo)
    gl0 = wrinkle._gblur(sub, sigma_lo)
    mid0 = wrinkle._gblur(sub, sigma_hi) - gl0

    gray_sub = cv2.cvtColor(np.ascontiguousarray(sub), cv2.COLOR_BGR2GRAY)
    depth = cv2.GaussianBlur(gray_sub, (0, 0), wrinkle._DEPTH_SIGMA_K * face.ipd,
                             borderType=cv2.BORDER_REPLICATE) - gray_sub
    dg = np.clip((wrinkle._DEPTH_ZERO - depth)
                 / (wrinkle._DEPTH_ZERO - wrinkle._DEPTH_KEEP), 0.0, 1.0)
    dg = dg * dg * (3.0 - 2.0 * dg)

    # ── W1c: CỔNG ĐỘ SÂU CHỈ CÒN Ở VÙNG CÓ MỰC (07/08/2026) — thay `soft *= dg` cũ ──────
    gz = np.zeros(mc.shape, np.float32)
    for _gname in ("crowsfeet_l", "crowsfeet_r", "nose"):
        np.maximum(gz, wrinkle._vung_no(mc, _gname), out=gz)
    gz = gz[y0:y1, x0:x1]
    gz = np.clip(gz * (1.0 / 0.3), 0.0, 1.0)
    soft0 = soft0 * (1.0 - gz * (1.0 - dg))

    # Chuẩn hoá vùng: trừ nền p50 rồi chia thang p95, xong mũ `_CONG_SOFT` (08/08/2026).
    band = soft0[wregion > 0.5]
    ref = float(np.percentile(band, 95)) if band.size else 0.0
    floor = float(np.percentile(band, 50)) if band.size else 0.0
    if ref >= 0.02:
        soft0 = np.clip((soft0 - floor) / max(ref - floor, 1e-6), 0.0, 1.0)
        soft0 = np.power(soft0, wrinkle._CONG_SOFT, dtype=np.float32)

    lift0 = np.maximum(wrinkle._gblur(sub, sigma_lo * wrinkle._LIFT_SIGMA_K) - gl0, 0.0)

    k = soft0 * wsub * float(t.wrinkle_max_reduce)
    out[y0:y1, x0:x1] = np.clip(sub - mid0 * k[..., None] + lift0 * k[..., None], 0.0, 1.0)
    return out


def _viec_va(ipd: float, hai_manh: bool, den: bool = True,
             clamp_nua: bool = False) -> dict:
    """
    `job` TỔNG HỢP tối thiểu cho `wrinkle._va_dai` — chỉ các khoá nó đọc. Hình học lấy đúng
    ca sinh lỗi: hai mảnh rãnh 2×20 cách nhau 6 px (cụm mảnh vụn khoé miệng/marionette), một
    mảng đen sâu 0.45 nằm GIỮA hai mảnh, cách mảnh trên 2 px.
    """
    h, w = 120, 120
    m = np.zeros((h, w), np.uint8)
    m[40:42, 30:50] = 1                       # mảnh A
    if hai_manh:
        m[48:50, 30:50] = 1                   # mảnh B — nhãn lớn hơn, vành chồng lên A
    _n, lbl, stats, _c = cv2.connectedComponentsWithStats(m, 8)
    depth = np.zeros((h, w), np.float32)
    if den:
        depth[44:47, 36:44] = 0.45            # mảng đen (lỗ mũi/khoang miệng/mực) cạnh A
    sim = np.full((h, w, 3), 0.5, np.float32)
    sim[m > 0] = 0.2
    clamp = np.ones((h, w), np.float32)
    if clamp_nua:
        clamp[:, 45:] = 0.0                   # dải cấm giải phẫu cắt ngang giữa mảnh
    return {"lbl": lbl, "stats": stats, "ipd": float(ipd), "depth": depth,
            "clamp": clamp, "sim": sim, "sigma_hi": 1.6}


def _viec_chay(t, ipd: float = 203.0) -> dict:
    """`job` đủ khoá cho `wrinkle._lama_chay` với HÀNG Ô RỖNG (`comps` = []) — ca «không ô
    LaMa nào, chỉ còn vá dải» mà `_lama_mask` nay trả về thay vì None."""
    j = _viec_va(ipd, True, den=False)
    h, w = j["lbl"].shape
    j.update({
        "base": np.full((h, w, 3), 0.5, np.float32), "comps": [],
        "score_map": np.zeros((h, w), np.float32), "cell_max": int(0.5 * ipd),
        "rg_c": 5, "area_cap": 0.18 * ipd * ipd, "hgt": h, "wdt": w, "t": t,
        "memo": None, "cache": None, "wl_floor": np.full((h, w), 1.0, np.float32),
        "oy": 0, "ox": 0,
    })
    return j


def _anh_ranh(bgr, face, t, bien: float = 0.22, day: int = 2):
    """
    Ảnh fixture + RÃNH SÂU TỔNG HỢP vẽ vào lõi vùng `cheek_l`: 4 mảnh dài 26 px so le, biên
    độ 0.22 (depth ~0.22 — dưới `_VA_DEPTH_VANH` 0.30, tức rãnh DA chứ không phải mảng tối
    giải phẫu) và dày 2 px (dưới trần `_VA_DAY_K`). Người gọi tắt `inpaint_lama.available`
    nên KHÔNG ô LaMa nào chạy: cái đo được chỉ có thể đến từ vá dải.

    Trả (ảnh, zone) — zone là mask rãnh nới 3 px để đo ridge còn lại.
    """
    from retouch import wrinkle as _w
    mc0 = masks.MaskCache(bgr, face, t)
    reg = _w._region_source(mc0, "cheek_l")
    # ĐIỂM TRONG NHẤT của vùng, không phải trung vị toạ độ: vùng lõm nên trung vị rơi ra
    # ngoài mask và rãnh vẽ ở đó nằm trọn trong màng feather (wl < 0.5 ⇒ không có hạt nào).
    dtr = cv2.distanceTransform((reg > 0.9).astype(np.uint8), cv2.DIST_L2, 3)
    cy, cx = (int(v) for v in np.unravel_index(int(dtr.argmax()), dtr.shape))
    canvas = np.zeros(bgr.shape[:2], np.float32)
    for i in range(4):
        y = cy - 12 + i * 8
        x = cx - 13 + (i % 2) * 6
        cv2.line(canvas, (x, y), (x + 26, y), 1.0, day)
    img = np.clip(bgr - cv2.GaussianBlur(canvas, (0, 0), 1.0)[..., None] * bien,
                  0.0, 1.0).astype(np.float32)
    return img, cv2.dilate(canvas, np.ones((7, 7), np.uint8)) > 0


def _ridge_zone(out, face, t, zone) -> float:
    g = cv2.cvtColor(np.ascontiguousarray(out), cv2.COLOR_BGR2GRAY)
    return float(wrinkle.ridge_map(g, face.ipd, t)[zone].sum())


def _khong_model(fn):
    """Chạy `fn()` với `inpaint_lama.available()` = False — máy KHÔNG có payload ONNX."""
    from retouch import inpaint_lama
    goc = inpaint_lama.available
    inpaint_lama.available = lambda: False
    try:
        return fn()
    finally:
        inpaint_lama.available = goc


def _khong_memo(fn):
    """Chạy `fn()` với memo cụm Q module (`wrinkle._LOP_MEMO`) TẮT. Khoá memo là (mặt, tuning,
    thanh bật, lama) — KHÔNG gồm hàm bị vá tạm, nên một lượt «tắt tầng hai» ngay sau lượt thường
    cùng khoá sẽ TRÚNG ô của lượt thường: phép so ra 0 vì thước mù chứ không vì mã đúng (đo
    19/09: đối chứng dương cheek = 100 ra 0 px khi memo bật, 3 588 px khi tắt)."""
    goc = wrinkle._LAYER_OFF
    wrinkle._LAYER_OFF = True
    try:
        return fn()
    finally:
        wrinkle._LAYER_OFF = goc


def _khong_tang_hai(fn):
    """Chạy `fn()` với `wrinkle._dao_tang_hai` → None: bỏ RIÊNG đảo tầng hai, tầng một nguyên."""
    goc = wrinkle._dao_tang_hai
    wrinkle._dao_tang_hai = lambda *a, **k: None
    try:
        return fn()
    finally:
        wrinkle._dao_tang_hai = goc


def _so(ten: str, bgr, face, p, t) -> bool:
    """So bản tối ưu với thước toàn-hộp trên CÙNG đầu vào. ĐẠT ⇔ max|Δ| đúng 0.0."""
    mc = masks.MaskCache(bgr, face, t)
    vao = bgr.copy()
    a = _reduce_tham_chieu(bgr, face, p.wrinkle, t, mc)
    b = wrinkle.reduce(bgr, face, p.wrinkle, t, mc)
    d = float(np.abs(a - b).max())
    n = int((np.abs(a - b) > 0).sum())
    hong_vao = float(np.abs(bgr - vao).max())
    good = d == 0.0 and hong_vao == 0.0 and (b is not bgr)
    print(f"  {'ĐẠT ' if good else 'HỎNG'} {ten:34s} max|Δ|={d}  ({n} px lệch)"
          + ("" if hong_vao == 0.0 else f"  ⚠ ẢNH VÀO BỊ SỬA {hong_vao}")
          + ("" if b is not bgr else "  ⚠ KHÔNG PHẢI MẢNG MỚI"))
    return good


def main() -> int:
    bgr, face, t = _fixture()
    h, w = bgr.shape[:2]
    p4 = _params(forehead=20.0, eye_wrinkles=25.0, smile_line_l=25.0, smile_line_r=25.0)
    ok = True

    print("HỘP CẦN-TÍNH `wrinkle.reduce` — bản tối ưu vs thước toàn-hộp, PHẢI 0 pixel lệch")

    # 1) Mặt SÁT MÉP KHUNG: cắt sát bbox mặt (lề 0.05 IPD) — hộp làm việc lẫn mọi hộp lề đều
    #    kẹp vào cả bốn mép, tức mọi nhánh `max(0, …)/min(…)` của `_hop` đều chạy.
    pad = int(round(0.05 * face.ipd))
    ox0 = max(0, int(face.oval[:, 0].min()) - pad)
    oy0 = max(0, int(face.oval[:, 1].min()) - pad)
    ox1 = min(w, int(face.oval[:, 0].max()) + pad)
    oy1 = min(h, int(face.oval[:, 1].max()) + pad)
    sat = np.ascontiguousarray(bgr[oy0:oy1, ox0:ox1])
    ok &= _so("mặt sát mép khung", sat, _doi_mat(face, ox0, oy0), p4, t)

    # 2) HỘP TRÀN KHUNG: đẩy mặt lên góc trên-trái tới khi nửa hộp làm việc nằm ngoài ảnh —
    #    `_work_box` kẹp mạnh, vùng trán/mắt trái bị cắt cụt, mask vùng chỉ còn một phần.
    tam = face.oval.mean(axis=0)
    tran = _doi_mat(face, float(tam[0]), float(tam[1]))
    ok &= _so("hộp tràn khung (mặt đẩy ra góc)", bgr, tran, p4, t)

    # 3) MẶT NGOÀI KHUNG HẲN: `_work_box` suy biến và rơi về cả khung; `wsub` rỗng → trả
    #    nguyên ảnh (đường thoát sớm phải khớp thước từng bit — kể cả khi cả hai chỉ là copy).
    ngoai = _doi_mat(face, float(w + 3.0 * face.ipd), float(h + 3.0 * face.ipd))
    ok &= _so("mặt ngoài khung hẳn", bgr, ngoai, p4, t)

    # 4) KHÔNG SLIDER NÀO BẬT: hợp đồng «trả nguyên ảnh» — mảng MỚI, giá trị TRÙNG BIT ảnh vào.
    mc0 = masks.MaskCache(bgr, face, t)
    r0 = wrinkle.reduce(bgr, face, RetouchParams().wrinkle, t, mc0)
    d0 = float(np.abs(r0 - bgr).max())
    g0 = d0 == 0.0 and r0 is not bgr
    print(f"  {'ĐẠT ' if g0 else 'HỎNG'} {'không slider → trả nguyên ảnh':34s} max|Δ|={d0}")
    ok &= g0

    # 5) ĐỐI CHỨNG ÂM: đổi tham số PHẢI ra ảnh khác — nếu ca này «bằng nhau» thì phép so của
    #    cả file đang mù và mọi số 0 ở trên vô giá trị.
    mc1 = masks.MaskCache(bgr, face, t)
    am_a = wrinkle.reduce(bgr, face, p4.wrinkle, t, mc1)
    am_b = wrinkle.reduce(bgr, face, _params(forehead=60.0).wrinkle, t, mc1)
    da = float(np.abs(am_a - am_b).max())
    ga = da > 0.0
    print(f"  {'ĐẠT ' if ga else 'HỎNG'} {'đối chứng âm (tham số khác nhau)':34s} "
          f"max|Δ|={da:.6f}  {'← thước CÓ NHẠY' if ga else '← thước MÙ'}")
    ok &= ga

    # ── VÁ DẢI-GIỚI-HẠN cho rãnh sâu LaMa bỏ lại (RT-01, 18/09/2026) ────────────────────
    # Sáu ca dưới đây khoá đúng những điều mà BẢNG SỐ Henry không nói được: cổng an toàn có
    # xét từng mảnh không (6, có đối chứng dương 7), trọng số có nằm trong hàng rào không
    # (8), nhánh có TỚI ĐƯỢC ca cần chữa không và có hạ được residual không (9), mức 50 có
    # còn trùng bit đường tần-số không (10), và preview có bị treo oan không (11). Ba ca 6,
    # 8, 9 ĐỎ trên bản 03:45 của chính nhánh này — đó là lý do chúng tồn tại.
    print("VÁ DẢI cho rãnh sâu (`_va_dai`) — cổng an toàn, tầm với, hợp đồng mức 50")

    # 6) CỔNG «KỀ MẢNG ĐEN» PHẢI XÉT TỪNG COMPONENT. Bản 18/09 đầu tiên nở ẢNH NHÃN bằng
    #    cv2.dilate (lấy MAX) nên nhãn lớn nuốt vành của nhãn nhỏ ở chỗ hai vành chồng nhau:
    #    mảnh nhỏ mất vành và LỌT cổng. Ca này là chính hình học ấy — một mình thì chặn,
    #    thêm hàng xóm thì phải VẪN chặn.
    r1 = wrinkle._va_dai(_viec_va(203.0, False), np.zeros((120, 120), np.float32))
    r2 = wrinkle._va_dai(_viec_va(203.0, True), np.zeros((120, 120), np.float32))
    g6 = r1 is None and r2 is None
    print(f"  {'ĐẠT ' if g6 else 'HỎNG'} {'cổng kề-mảng-đen theo từng mảnh':34s} "
          f"một mình={'chặn' if r1 is None else 'LỌT'} · có hàng xóm="
          f"{'chặn' if r2 is None else 'LỌT ← nhãn lớn cướp vành'}")
    ok &= g6

    # 7) ĐỐI CHỨNG DƯƠNG của ca 6: BỎ mảng đen đi thì chính hình học đó phải QUA cổng và
    #    sinh patch — không có ca này thì hai chữ «chặn» ở trên có thể là hàm luôn trả None.
    r3 = wrinkle._va_dai(_viec_va(203.0, True, den=False), np.zeros((120, 120), np.float32))
    g7 = r3 is not None and float(r3[1].max()) > 0.5
    print(f"  {'ĐẠT ' if g7 else 'HỎNG'} {'đối chứng dương (bỏ mảng đen)':34s} "
          + ("có patch, w max %.2f" % float(r3[1].max()) if r3 is not None else "KHÔNG patch ← cổng mù"))
    ok &= g7

    # 8) TRỌNG SỐ KHÔNG ĐƯỢC SỐNG NGOÀI `clamp`. Ngoài mask vá, patch ≡ `sim` (mức-100 mô
    #    phỏng) từng bit, nên mỗi pixel w > 0 ở đó kéo kết quả về mức-100 — kể cả trên dải
    #    cấm giải phẫu (môi/mũi/mí) mà `clamp` dựng ra để chặn.
    r4 = wrinkle._va_dai(_viec_va(203.0, True, den=False, clamp_nua=True),
                         np.zeros((120, 120), np.float32))
    ro = float(r4[1][:, 45:].max()) if r4 is not None else -1.0
    g8 = r4 is not None and ro == 0.0
    print(f"  {'ĐẠT ' if g8 else 'HỎNG'} {'trọng số tắt ngoài dải cho phép':34s} "
          f"w max ngoài clamp = {ro}")
    ok &= g8

    # 9) TẦM VỚI + HIỆU LỰC, KHÔNG MODEL: rãnh sâu tổng hợp trên má, `available()` = False.
    #    Trước 18/09 nhánh rãnh-sâu đứng SAU cổng «có model» và cổng `_LAMA_MIN_SPAN_K` nên
    #    đúng ca cần chữa (mảnh vụn, máy thiếu payload ONNX) không bao giờ chạy tới. Thước:
    #    ridge CÒN LẠI trong rãnh — đường tần-số kịch trần ở k ≤ 0.95, vá dải phải xuống sâu
    #    hơn hẳn. Đối chứng dương nằm ngay trong ca: tần-số phải thấp hơn gốc.
    img_r, zone_r = _anh_ranh(bgr, face, t)
    p_r = _params(cheek=100.0)
    r_goc = _ridge_zone(img_r, face, t, zone_r)
    r_tan = _ridge_zone(wrinkle.reduce(img_r, face, p_r.wrinkle, t,
                                       masks.MaskCache(img_r, face, t), lama=False),
                        face, t, zone_r)
    r_va = _ridge_zone(_khong_model(
        lambda: wrinkle.reduce(img_r, face, p_r.wrinkle, t,
                               masks.MaskCache(img_r, face, t), lama=True)),
        face, t, zone_r)
    g9 = r_tan < r_goc and r_va <= 0.6 * r_tan
    print(f"  {'ĐẠT ' if g9 else 'HỎNG'} {'rãnh sâu, máy KHÔNG có model':34s} "
          f"ridge gốc {r_goc:.2f} → tần-số {r_tan:.2f} → vá {r_va:.2f} "
          f"(tỉ lệ {r_va / max(r_tan, 1e-6):.3f}, trần 0.600)")
    ok &= g9

    # 10) HỢP ĐỒNG «≤ 50 THUẦN TẦN-SỐ» vẫn đúng sau khi vá dải chen vào cùng bộ (patch, w):
    #     đuôi blend nhân `r` = 0 ở mọi thanh ≤ 50 nên hai đường phải TRÙNG BIT — đo trên
    #     chính ảnh có rãnh sâu của ca 9, cả khi máy không có model.
    p50 = _params(cheek=50.0)
    a50 = wrinkle.reduce(img_r, face, p50.wrinkle, t, masks.MaskCache(img_r, face, t),
                         lama=False)
    b50 = _khong_model(
        lambda: wrinkle.reduce(img_r, face, p50.wrinkle, t,
                               masks.MaskCache(img_r, face, t), lama=True))
    c50 = wrinkle.reduce(img_r, face, p50.wrinkle, t, masks.MaskCache(img_r, face, t),
                         lama=True)
    d50 = max(float(np.abs(a50 - b50).max()), float(np.abs(a50 - c50).max()))
    g10 = d50 == 0.0
    print(f"  {'ĐẠT ' if g10 else 'HỎNG'} {'mức 50 trùng bit đường tần-số':34s} "
          f"max|Δ|={d50}")
    ok &= g10

    # 11) PREVIEW KHÔNG ĐƯỢC TREO vì một lượt KHÔNG chạm model. Từ 18/09 `_lama_mask` còn
    #     trả job khi hàng ô rỗng (máy thiếu ONNX / mọi mảnh dưới `_LAMA_MIN_SPAN_K`), nên
    #     lượt THĂM-DÒ `chi_memo` phải kết luận NGAY (bộ ba, không phải None) — None nghĩa là
    #     «cần luồng nền» và app sẽ poll một khung không bao giờ đổi.
    tham = wrinkle._lama_chay(_viec_chay(t), chi_memo=True)
    g11 = tham is not None and tham[0] is not None
    print(f"  {'ĐẠT ' if g11 else 'HỎNG'} {'thăm-dò kết luận ngay, không treo':34s} "
          + ("có patch trong request" if g11 else
             ("trả None ← treo oan" if tham is None else "bộ ba rỗng")))
    ok &= g11

    # ── TIER TWO of the band patch segmentation (RT-01 round 2) ─────────────────────────────
    # Two cases lock the two promises of `_dao_tang_hai`: it REACHES medium-depth grooves the LaMa
    # tier (seed 0.10) never sees (12), and it ONLY ADDS ISLANDS — it neither widens nor swallows
    # tier-one components (13). Case 12 is RED on the code before tier two (ratio 1.000: patch =
    # frequency path, the branch never reaches it) — that is why it exists.
    print("TẦNG HAI vá dải (`_dao_tang_hai`) — tầm với rãnh vừa, chỉ-thêm-đảo")

    # 12) RÃNH ĐỘ SÂU VỪA, máy KHÔNG model: cùng hình học ca 9 nhưng biên độ 0,10 ⇒ depth max
    #     ~0,093 — DƯỚI hạt giống LaMa 0,10, TRÊN hạt tầng hai 0,06. Thước và trần y hệt ca 9;
    #     đối chứng dương trong ca: tần-số phải thấp hơn gốc.
    img_v, zone_v = _anh_ranh(bgr, face, t, bien=0.10)
    g_v = cv2.cvtColor(img_v, cv2.COLOR_BGR2GRAY)
    dmax = float((cv2.GaussianBlur(g_v, (0, 0), 0.06 * face.ipd, borderType=cv2.BORDER_REPLICATE)
                  - g_v)[zone_v].max())
    v_goc = _ridge_zone(img_v, face, t, zone_v)
    v_tan = _ridge_zone(wrinkle.reduce(img_v, face, p_r.wrinkle, t,
                                       masks.MaskCache(img_v, face, t), lama=False),
                        face, t, zone_v)
    v_va = _ridge_zone(_khong_model(
        lambda: wrinkle.reduce(img_v, face, p_r.wrinkle, t,
                               masks.MaskCache(img_v, face, t), lama=True)),
        face, t, zone_v)
    # Hợp đồng mức 50 trên CHÍNH ảnh này: tầng hai làm job tồn tại ở nơi trước đây `_lama_mask`
    # trả None, nên đuôi blend nay chạy với r = 0 — phải TRÙNG BIT đường tần-số như ca 10.
    a50v = wrinkle.reduce(img_v, face, p50.wrinkle, t, masks.MaskCache(img_v, face, t),
                          lama=False)
    b50v = _khong_model(
        lambda: wrinkle.reduce(img_v, face, p50.wrinkle, t,
                               masks.MaskCache(img_v, face, t), lama=True))
    d50v = float(np.abs(a50v - b50v).max())
    g12 = (wrinkle._VA_DEPTH_SEED <= dmax < wrinkle._LAMA_DEPTH_THR
           and v_tan < v_goc and v_va <= 0.6 * v_tan and d50v == 0.0)
    print(f"  {'ĐẠT ' if g12 else 'HỎNG'} {'rãnh VỪA (dưới hạt LaMa), không model':34s} "
          f"depth max {dmax:.3f} · ridge gốc {v_goc:.2f} → tần-số {v_tan:.2f} → vá {v_va:.2f} "
          f"(tỉ lệ {v_va / max(v_tan, 1e-6):.3f}, trần 0.600) · mức 50 max|Δ|={d50v}")
    ok &= g12

    # 13) CHỈ THÊM ĐẢO + MẢNG CẤM ĐẢO. Bốn mảnh 2×21 trên cùng nền: A đảo có hạt 0,08 (PHẢI vào); B y hệt A
    #     nhưng liền đuôi một component tầng một (PHẢI bị bỏ NGUYÊN khối — nới component cũ là
    #     lối đã đo và bác); C chỉ sâu 0,04, không hạt (KHÔNG vào); D có hạt nhưng nằm ngoài
    #     `cho_phep` (KHÔNG vào). Đối chứng dương: bỏ component tầng một thì B phải vào — không
    #     có nó, «B bị bỏ» có thể là hàm luôn bỏ mọi thứ.
    s13 = np.zeros((80, 80), np.float32)
    d13 = np.zeros((80, 80), np.float32)
    cp13 = np.ones((80, 80), bool)
    for yy in (10, 30, 50, 70):
        s13[yy:yy + 2, 10:31] = 1.0
        d13[yy:yy + 2, 10:31] = 0.08 if yy != 50 else 0.04
    s13[30:32, 31:50] = 1.0
    d13[30:32, 31:50] = 0.12                  # đuôi TẦNG MỘT của B
    cp13[68:74, :] = False                    # D ngoài dải cho phép
    grown13 = np.zeros((80, 80), bool)
    grown13[30:32, 31:50] = True
    cand2_13 = (s13 >= wrinkle._LAMA_SOFT_THR) & (d13 >= wrinkle._VA_DEPTH_SEED) & cp13
    dao = wrinkle._dao_tang_hai(s13, d13, cp13, cand2_13, grown13)
    dao0 = wrinkle._dao_tang_hai(s13, d13, cp13, cand2_13, np.zeros((80, 80), bool))
    a_vao = dao is not None and bool(dao[10:12, 10:31].all())
    b_bo = dao is not None and not bool(dao[28:34, :].any())
    c_bo = dao is not None and not bool(dao[48:54, :].any())
    d_bo = dao is not None and not bool(dao[66:76, :].any())
    b_dc = dao0 is not None and bool(dao0[30:32, 10:31].all())
    # Mảng CẤM ĐẢO (`veto` — hành lang chân tóc ∪ vành mắt ở `_lama_mask`): một pixel của nó
    # chạm đuôi A là A phải bị bỏ NGUYÊN khối (không chỉ phần chạm); A ở lượt không veto phía
    # trên chính là đối chứng dương.
    v13 = np.zeros((80, 80), bool)
    v13[11, 30] = True
    dao_v = wrinkle._dao_tang_hai(s13, d13, cp13, cand2_13, grown13, v13)
    e_bo = dao_v is None or not bool(dao_v[8:14, :].any())
    g13 = a_vao and b_bo and c_bo and d_bo and b_dc and e_bo
    print(f"  {'ĐẠT ' if g13 else 'HỎNG'} {'chỉ-thêm-đảo, không nới tầng một':34s} "
          f"A đảo={'vào' if a_vao else 'THIẾU'} · B dính tầng một={'bỏ' if b_bo else 'LỌT ← nới cũ'} · "
          f"C không hạt={'bỏ' if c_bo else 'LỌT'} · D ngoài clamp={'bỏ' if d_bo else 'LỌT'} · "
          f"A chạm veto={'bỏ cả khối' if e_bo else 'LỌT'} · "
          f"đối chứng B={'vào' if b_dc else 'THIẾU ← hàm mù'}")
    ok &= g13

    # 14) WITH THE EYE SLIDER ON, LEVEL 50 MUST NOT OPEN THE TAIL (the BOX-OFFSET bug). With
    #     eye > 0 the ramp numerator is `_weights(..., bo_qua=eye)` — a FULL-FRAME map; the old
    #     code sliced it with WORKING-BOX coordinates, so r read weights from an offset (y0, x0).
    #     Case 10 cannot catch it because it only turns on cheek (eye = 0 ⇒ the numerator is
    #     `wsub`, correct frame). Same geometry as case 10 + eye = 50; the fixture box starts
    #     ≠ (0, 0), so the bug shows (old code: max|Δ| 0.127, 1 074 px).
    #     Positive control: at level 100 with the same combination the tail MUST open (image
    #     differs from the frequency path) — without it, "bit-identical" could mean the tail is
    #     simply off.
    y0b, _y1b, x0b, _x1b = wrinkle._work_box(face, img_r.shape[:2])
    p_e50 = _params(cheek=50.0, eye_wrinkles=50.0)
    e50a = wrinkle.reduce(img_r, face, p_e50.wrinkle, t, masks.MaskCache(img_r, face, t),
                          lama=False)
    e50b = _khong_model(
        lambda: wrinkle.reduce(img_r, face, p_e50.wrinkle, t,
                               masks.MaskCache(img_r, face, t), lama=True))
    d_e50 = float(np.abs(e50a - e50b).max())
    p_e100 = _params(cheek=100.0, eye_wrinkles=50.0)
    e100a = wrinkle.reduce(img_r, face, p_e100.wrinkle, t, masks.MaskCache(img_r, face, t),
                           lama=False)
    e100b = _khong_model(
        lambda: wrinkle.reduce(img_r, face, p_e100.wrinkle, t,
                               masks.MaskCache(img_r, face, t), lama=True))
    d_e100 = float(np.abs(e100a - e100b).max())
    g14 = (y0b, x0b) != (0, 0) and d_e50 == 0.0 and d_e100 > 0.0
    print(f"  {'ĐẠT ' if g14 else 'HỎNG'} {'eye bật: mức 50 vẫn thuần tần-số':34s} "
          f"hộp từ ({y0b},{x0b}) · cheek50+eye50 max|Δ|={d_e50} · đối chứng cheek100+eye50 "
          f"max|Δ|={d_e100:.4f}")
    ok &= g14

    # 15) TIER TWO DEPENDS HARD ON THE BOX-OFFSET FIX. Case 12's "level 50 is bit-identical" is
    #     NOT a property of tier two itself: its islands are harmless at ≤ 50 only because the
    #     blend tail multiplies by r = 0, and r is 0 only when the ramp numerator shares the box
    #     frame with the denominator (case 14). Case 12 measures level 50 with ONE slider (eye = 0
    #     ⇒ numerator is `wsub`, always the right frame) and case 14 with a DEEP groove (tier one,
    #     no islands) — so keeping tier two while dropping the box-offset fix leaves BOTH green.
    #     This case measures exactly the corpus gate combination: EVERY slider at 45 (eye slider
    #     on — as in `_combined_params`) on case 12's MEDIUM-groove image, no model, memo off:
    #       · the ≤ 50 contract: lama=True ≡ lama=False bit for bit;
    #       · tier two's OWN part: lama=True ≡ lama=True with `_dao_tang_hai` → None, bit for bit.
    #     RED on tier two without the box-offset fix, and on this code with exactly the box-slice
    #     line removed — ≤ 50 off by 0.1777 on 1 121 px, tier two alone 138 px. Positive control:
    #     cheek = 100 (eye = 0) without tier two MUST change the image — without it, "tier two
    #     0 px" could be a blind ruler (memo on, or the temporary patch not reaching `_lama_mask`).
    p_g45 = _params(**{k: 45.0 for k in wrinkle.SLIDER_REGIONS})

    def _v(p, lama: bool, tang_hai: bool = True):
        f = lambda: wrinkle.reduce(img_v, face, p.wrinkle, t,  # noqa: E731
                                   masks.MaskCache(img_v, face, t), lama=lama)
        return _khong_memo(lambda: _khong_model(f if tang_hai else (lambda: _khong_tang_hai(f))))

    g45a, g45b, g45c = _v(p_g45, False), _v(p_g45, True), _v(p_g45, True, tang_hai=False)
    d_g45 = float(np.abs(g45a - g45b).max())
    n_g45 = int((np.abs(g45a - g45b).max(-1) > 0).sum())
    d_t2 = float(np.abs(g45b - g45c).max())
    n_t2 = int((np.abs(g45b - g45c).max(-1) > 0).sum())
    dc_b, dc_c = _v(p_r, True), _v(p_r, True, tang_hai=False)
    n_dc = int((np.abs(dc_b - dc_c).max(-1) > 0).sum())
    g15 = d_g45 == 0.0 and d_t2 == 0.0 and n_dc > 0
    print(f"  {'ĐẠT ' if g15 else 'HỎNG'} {'mọi thanh 45 + mắt: đảo t2 không dán':34s} "
          f"≤50 max|Δ|={d_g45:.3e} ({n_g45} px) · riêng tầng hai max|Δ|={d_t2:.3e} ({n_t2} px) · "
          f"đối chứng cheek100 tầng hai đổi {n_dc} px")
    ok &= g15

    print("=" * 64)
    print("ĐẠT HẾT" if ok else "CÓ MỤC HỎNG")
    return 0 if ok else 1


def test_hop_can_tinh_va_va_dai() -> None:
    """
    CỬA PYTEST của file này. File vốn chạy kiểu script (`python tests/test_wrinkle_box.py`,
    đúng khuôn `tests/run_all.py`), nhưng cổng soát làn gọi `pytest tests/<file đổi>` — mà
    pytest không thu được hàm nào thì trả mã 5 («no tests ran») và cổng báo ĐỎ vì một lý do
    chẳng liên quan gì tới mã. Một hàm gọi thẳng `main()` là đủ để hai lối nói cùng một câu.
    """
    assert main() == 0


if __name__ == "__main__":
    raise SystemExit(main())
