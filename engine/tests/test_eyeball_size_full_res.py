"""
Hợp đồng của đường KHỔ ĐẦY ĐỦ cho Eyeball Size (`reshape._eyeball_field`).

`test_reshape_regression` canh biên độ (tầng 2, ≥ 1,0 %IPD) và mống mắt (§1.5, rọ
`protect.IRIS_SCALES`). File này ghim những điều bộ kiểm lớn KHÔNG nhìn tới vì preset của nó không
có thanh này:

  1. ĐỐI XỨNG GƯƠNG CHÍNH XÁC — `eyeball_size_r` trên khuôn mặt soi gương phải là ảnh gương của
     `eyeball_size_l` trên mặt gốc, tới sai số float. Không phải «hai bên xấp xỉ nhau».
  2. BỜ MI VÀ MỌI THỨ NGOÀI KHE MẮT ĐỨNG YÊN — trường bằng ĐÚNG 0.0 ngoài vòng mi (dựng bằng
     hình học, không bằng mặt nạ), và mắt kia 0.0 tuyệt đối.
  3. XEM TRƯỚC ↔ XUẤT — cùng trường ở 1600 và 3200 (mặt dò một lần rồi co, như app thật), chuẩn
     hoá IPD, cùng ngưỡng với `test_reshape_all._resolution_invariance` — một mình và trong tổ hợp.
  4. KHÔNG GẤP ở ±100 và khi chồng với thanh mắt khác (Eye Size / Eye Distance / Eye Height).
  5. ĐƯỜNG ĐI — nhóm riêng `eyeball_l/_r`, hàng lưới mang cờ `None`, không qua `keep_for`, không
     qua chốt rigid, không dựng đuôi khuếch tán khi chỉ mình nó bật; metadata khai đúng đường.
  6. BỜ MI ĐỨNG YÊN CẢ KHI CHỒNG LÊN THANH DỜI MẮT (Face Size, Tư thế đầu, Feature Spacing, Eye
     Position/Distance) — phép HỢP Δ = E∘G_r sau hàng rào (`reshape._eyeball_on_rest`), có đối
     chứng dương là chính phép CỘNG cũ dựng lại tay.

Chạy:  engine/.venv/bin/python engine/tests/test_eyeball_size_full_res.py
"""
from __future__ import annotations

import dataclasses
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from retouch import anatomy, core, landmarks, masks, protect, reshape, tuning  # noqa: E402
from retouch.params import ReshapeParams                                      # noqa: E402

STUDIO = ROOT.parent / "Demo" / "Ảnh Raw demo"
WORK = 1024
KEYS = ("eyeball_size_l", "eyeball_size_r")

_CACHE: dict = {}


def _studio(n: int = 4):
    """Bốn ảnh studio @1024 — cùng bộ, cùng khổ với `test_reshape_regression`."""
    if "data" in _CACHE:
        return _CACHE["data"]
    t = tuning.EngineTuning()
    out = []
    for f in sorted(STUDIO.glob("BCPP_*.JPG"))[:n]:
        bgr = core.imread(str(f))
        if bgr is None:
            continue
        h, w = bgr.shape[:2]
        k = WORK / max(h, w)
        bgr = cv2.resize(bgr, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
        faces = landmarks.detect(bgr, int(t.oval_points))
        if faces:
            out.append((f.stem, bgr, faces[0], masks.MaskCache(bgr, faces[0], t)))
    assert out, "KHÔNG có ảnh studio dò được mặt — hợp đồng này không được phép bỏ qua"
    _CACHE["data"] = (out, t)
    return out, t


def _clear() -> None:
    for m in (reshape._DISP_MEMO, reshape._GROUP_GRID_MEMO, reshape._GROUP_ONE_MEMO,
              reshape._EYEBALL_MEMO, reshape._EYEBALL_LID_MEMO):
        m.clear()


def _raw(shape, face, key, value) -> tuple[np.ndarray, np.ndarray]:
    """Trường THÔ của nhóm (chưa hàng rào/vật cầm/tô-pô), trải ra cả khung."""
    dx = np.zeros(shape, np.float32)
    dy = np.zeros(shape, np.float32)
    eb = reshape._eyeball_field(shape, face, ReshapeParams(**{key: value}))
    if eb is not None:
        for (y0, y1, x0, x1), wx, wy in eb["windows"]:
            dx[y0:y1, x0:x1] = wx
            dy[y0:y1, x0:x1] = wy
    return dx, dy


def _final(shape, face, p, t, mc):
    mx, my, details = reshape._grouped_protected_displacement(shape, face, p, t, mc)
    gx, gy, meta = reshape.finalize_displacement(mx, my, face, p)
    ix = np.arange(shape[1], dtype=np.float32)[None, :]
    iy = np.arange(shape[0], dtype=np.float32)[:, None]
    return gx - ix, gy - iy, meta, details


def _mirror_face(face, width: int):
    """Khuôn mặt soi gương qua trục dọc của khung: landmark i ← ảnh gương của MIRROR[i]."""
    mir = np.asarray(anatomy.MIRROR, np.int64)

    def fx(a):
        a = np.array(a, np.float32, copy=True)
        a[..., 0] = (width - 1) - a[..., 0]
        return a

    pts = fx(face.pts[mir])
    pts3 = fx(face.pts3[mir])
    eye_l, eye_r = pts[landmarks.IRIS_L_CENTER], pts[landmarks.IRIS_R_CENTER]
    d = eye_l - eye_r
    return dataclasses.replace(
        face, pts=pts, pts3=pts3, oval=fx(face.oval)[::-1].copy(),
        eye_l=eye_l.copy(), eye_r=eye_r.copy(), roll=float(np.arctan2(d[1], d[0])),
        yaw=-float(face.yaw), pose=None,
        regions={k: fx(v) for k, v in face.regions.items()},
    )


def test_doi_xung_guong_chinh_xac():
    data, _t = _studio()
    worst = 0.0
    live = 0.0
    for name, bgr, face, _mc in data:
        h, w = bgr.shape[:2]
        fm = _mirror_face(face, w)
        for key, twin in (("eyeball_size_l", "eyeball_size_r"),
                          ("eyeball_size_r", "eyeball_size_l")):
            for v in (100.0, -100.0):
                _clear()
                ax, ay = _raw((h, w), face, key, v)
                bx, by = _raw((h, w), fm, twin, v)
                # ảnh gương của (ax, ay): lật cột, đổi dấu thành phần x
                gx = -ax[:, ::-1]
                gy = ay[:, ::-1]
                err = float(np.hypot(bx - gx, by - gy).max())
                worst = max(worst, err)
                live = max(live, float(np.hypot(ax, ay).max()))
    # đối chứng dương: trường phải SỐNG (không thì «đối xứng» là 0 == 0)
    assert live > 1.0, f"trường Eyeball Size gần như bằng 0 ({live:.3f} px) — phép so vô nghĩa"
    assert worst <= 2e-3, f"lệch đối xứng gương {worst:.2e} px (> 2e-3)"


def test_bo_mi_va_ngoai_khe_mat_dung_yen():
    data, _t = _studio()
    for name, bgr, face, _mc in data:
        h, w = bgr.shape[:2]
        for key in KEYS:
            side = key[-1]
            ring = anatomy.EYE_RING_L if side == "l" else anatomy.EYE_RING_R
            other = anatomy.EYE_RING_R if side == "l" else anatomy.EYE_RING_L
            lid = face.pts[list(ring)].astype(np.float64)
            inner, e, nv, us, top, bot = reshape._eyeball_lid_profile(lid)
            loop = np.vstack([inner + us[:, None] * e + top[:, None] * nv,
                              (inner + us[::-1, None] * e + bot[::-1, None] * nv)[1:-1]])
            inside = np.zeros((h, w), np.uint8)
            cv2.fillPoly(inside, [np.round(loop).astype(np.int32)], 1)
            inside = cv2.dilate(inside, np.ones((3, 3), np.uint8)).astype(bool)
            twin = np.zeros((h, w), np.uint8)
            cv2.fillPoly(twin, [np.round(face.pts[list(other)]).astype(np.int32)], 1)
            for v in (100.0, -100.0):
                _clear()
                dx, dy = _raw((h, w), face, key, v)
                d = np.hypot(dx, dy)
                assert float(d.max()) > 0.5, (name, key, v, float(d.max()))
                out = float(d[~inside].max())
                assert out == 0.0, f"{name} {key}={v:+.0f}: ngoài vòng mi dịch {out:.3e} px"
                assert float(d[twin.astype(bool)].max()) == 0.0, (name, key, v)


def test_xem_truoc_khop_xuat():
    """Cùng landmark chuẩn 1600 như app thật: 1600↔3200 phải trùng sau chuẩn hoá IPD."""
    src = core.imread(str(sorted(STUDIO.glob("BCPP_*.JPG"))[1]))
    assert src is not None

    def at(edge):
        h, w = src.shape[:2]
        s = edge / max(h, w)
        return core.to_float(cv2.resize(src, (round(w * s), round(h * s)),
                                        interpolation=cv2.INTER_AREA))

    t = tuning.EngineTuning()
    lo, hi = at(1600), at(3200)
    face_lo = landmarks.detect(lo, oval_points=int(t.oval_points))[0]
    face_hi = face_lo.scaled(max(hi.shape[:2]) / max(lo.shape[:2]))
    for key in KEYS:
        for v in (100.0, -100.0):
            p = ReshapeParams(**{key: v})
            got = []
            for img, f in ((lo, face_lo), (hi, face_hi)):
                _clear()
                protect.reset()
                mc = masks.MaskCache(img, f, t)
                dx, dy, meta, _ = _final(img.shape[:2], f, p, t, mc)
                assert not meta["blocked"], meta
                got.append((dx, dy, meta))
            (lx, ly, lm), (hx, hy, hm) = got
            assert lm["topology_method"] == hm["topology_method"], (lm, hm)
            scale = float(face_lo.ipd) / float(face_hi.ipd)
            hdx = cv2.resize(hx, (lo.shape[1], lo.shape[0]), interpolation=cv2.INTER_AREA) * scale
            hdy = cv2.resize(hy, (lo.shape[1], lo.shape[0]), interpolation=cv2.INTER_AREA) * scale
            delta = np.hypot(hdx - lx, hdy - ly) / float(face_lo.ipd)
            peak = float(np.hypot(lx, ly).max()) / float(face_lo.ipd)
            assert peak > 0.01, (key, v, peak)          # đối chứng dương: trường sống ≥ 1 %IPD
            assert float(delta.mean()) < 1e-4, (key, v, float(delta.mean()))
            assert float(delta.max()) < 0.01, (key, v, float(delta.max()))


def test_xem_truoc_khop_xuat_khi_chong():
    """Cùng hợp đồng 1600↔3200, trên TỔ HỢP: Eyeball hợp sau rào của phần còn lại phải bất biến
    khổ như chính phần còn lại — kể cả khi rào đi đường flow (Head Pitch +100). Đo 19/09 ảnh #1:
    face_size+100 có/không Eyeball: trung bình 4,74e-5 / 4,72e-5 IPD, max 0,0033 cả hai; head_pitch
    +100 có/không: 1,33e-5 / 1,31e-5, max 0,0055 cả hai (`…/combo-fix/xem-truoc-xuat-combo.txt`)."""
    src = core.imread(str(sorted(STUDIO.glob("BCPP_*.JPG"))[1]))
    assert src is not None

    def at(edge):
        h, w = src.shape[:2]
        s = edge / max(h, w)
        return core.to_float(cv2.resize(src, (round(w * s), round(h * s)),
                                        interpolation=cv2.INTER_AREA))

    t = tuning.EngineTuning()
    lo, hi = at(1600), at(3200)
    face_lo = landmarks.detect(lo, oval_points=int(t.oval_points))[0]
    face_hi = face_lo.scaled(max(hi.shape[:2]) / max(lo.shape[:2]))
    for kw in ({"face_size": 100.0, "eyeball_size_l": 100.0},
               {"head_pitch": 100.0, "eyeball_size_l": -100.0}):
        p = ReshapeParams(**kw)
        got = []
        for img, f in ((lo, face_lo), (hi, face_hi)):
            _clear()
            protect.reset()
            mc = masks.MaskCache(img, f, t)
            dx, dy, meta, _ = _final(img.shape[:2], f, p, t, mc)
            assert not meta["blocked"], meta
            assert meta.get("eyeball_after_guard") is True, (kw, meta)
            got.append((dx, dy, meta))
        (lx, ly, lm), (hx, hy, hm) = got
        assert lm["topology_method"] == hm["topology_method"], (lm, hm)
        scale = float(face_lo.ipd) / float(face_hi.ipd)
        hdx = cv2.resize(hx, (lo.shape[1], lo.shape[0]), interpolation=cv2.INTER_AREA) * scale
        hdy = cv2.resize(hy, (lo.shape[1], lo.shape[0]), interpolation=cv2.INTER_AREA) * scale
        delta = np.hypot(hdx - lx, hdy - ly) / float(face_lo.ipd)
        assert float(delta.mean()) < 1e-4, (kw, float(delta.mean()))
        assert float(delta.max()) < 0.01, (kw, float(delta.max()))


def test_khong_gap_ca_khi_chong_thanh_mat_khac():
    data, t = _studio()
    presets = []
    for side in ("l", "r"):
        for v in (100.0, -100.0):
            presets.append({f"eyeball_size_{side}": v})
            presets.append({f"eyeball_size_{side}": v, f"eye_size_{side}": 100.0})
            presets.append({f"eyeball_size_{side}": v, f"eye_size_{side}": -100.0})
            presets.append({f"eyeball_size_{side}": v, f"eye_height_{side}": 100.0,
                            f"eye_distance_{side}": -100.0})
    for name, bgr, face, mc in data:
        shape = bgr.shape[:2]
        for kw in presets:
            _clear()
            p = ReshapeParams(**kw)
            dx, dy, meta, _ = _final(shape, face, p, t, mc)
            gx = dx + np.arange(shape[1], dtype=np.float32)[None, :]
            gy = dy + np.arange(shape[0], dtype=np.float32)[:, None]
            det = protect.jacobian_det(gx.astype(np.float32), gy.astype(np.float32))
            quad = protect.quad_flips(gx.astype(np.float32), gy.astype(np.float32))["count"]
            assert int((det <= 0).sum()) == 0, (name, kw, int((det <= 0).sum()))
            assert quad == 0, (name, kw, quad)
            assert not meta["blocked"], (name, kw, meta)
            assert float(meta["reshape_clamp_factor"]) > 0.0, (name, kw, meta)


def test_duong_di_rieng():
    data, t = _studio(1)
    name, bgr, face, mc = data[0]
    shape = bgr.shape[:2]
    assert protect.IRIS_SCALES == frozenset(KEYS)
    assert protect.IRIS_SCALES <= protect.IRIS_MASK_RELEASED
    assert not (protect.IRIS_SCALES & (protect.IRIS_MOVES | protect.IRIS_CURVE_PINNED))

    groups = reshape._group_params(ReshapeParams(eyeball_size_l=40.0, eye_size_l=30.0,
                                                 eyeball_size_r=-20.0))
    names = [g[0] for g in groups]
    assert "eyeball_l" in names and "eyeball_r" in names and "eyes_l" in names, names
    eyes_l = next(gp for n, gp, _ in groups if n == "eyes_l")
    assert eyes_l.eyeball_size_l == 0.0, "Eyeball Size lọt vào xô MLS của mắt"
    assert not (reshape.EYEBALL_GROUPS & reshape._CURVE_GROUPS)

    _clear()
    rows = reshape._group_grid_fields(shape, face, ReshapeParams(eyeball_size_l=60.0), t)
    assert [(r[0], r[2], r[3]) for r in rows] == [("eyeball_l", None, None)], rows

    # Không qua `keep_for`, không qua chốt rigid, không dựng đuôi khi chỉ mình nó bật.
    called = {"weights": 0, "rigid": 0, "tail": 0}
    orig = (reshape._protect_weights, reshape._rigidify_iris_field, reshape._tail_extension)

    def spy(k, fn):
        def inner(*a, **kw):
            called[k] += 1
            return fn(*a, **kw)
        return inner

    reshape._protect_weights = spy("weights", orig[0])
    reshape._rigidify_iris_field = spy("rigid", orig[1])
    reshape._tail_extension = spy("tail", orig[2])
    try:
        _clear()
        _dx, _dy, meta, details = _final(shape, face, ReshapeParams(eyeball_size_l=60.0), t, mc)
    finally:
        (reshape._protect_weights, reshape._rigidify_iris_field,
         reshape._tail_extension) = orig
    assert called == {"weights": 0, "rigid": 0, "tail": 0}, called
    assert details and details[0]["solver"] == reshape.EYEBALL_SOLVER, details
    assert "iris_rigid_transport" not in meta, meta

    # Đối chứng dương cho cái gián điệp: một thanh MLS mắt THẬT SỰ đi qua cả ba.
    reshape._protect_weights = spy("weights", orig[0])
    reshape._rigidify_iris_field = spy("rigid", orig[1])
    reshape._tail_extension = spy("tail", orig[2])
    try:
        _clear()
        _final(shape, face, ReshapeParams(eye_size_l=60.0), t, mc)
    finally:
        (reshape._protect_weights, reshape._rigidify_iris_field,
         reshape._tail_extension) = orig
    assert called["weights"] >= 1 and called["rigid"] >= 1 and called["tail"] >= 1, called


# ── 6. HỢP, KHÔNG CỘNG ─────────────────────────────────────────────────────────────────────────
#: Ceiling on the displacement of the 16 lid landmarks (target, IPD) when Eyeball Size ±100 is ADDED
#: to a preset that already moves the eye. Measured on both sides, 4 studio photos @1024, 13
#: companion sliders × ±100 (104 cases):
#:      fixed code (Δ = E∘G_r, every companion slider, incl. two flow-path cases)   ≤ 0.00067
#:      Eyeball alone (no companion — the counter-argument's control)               0.00015 … 0.00042
#:      old ADDITION, Face Size ±100                                                ≥ 0.00803
#:      old ADDITION, Head Pitch +100 (flow path)                                   ≥ 0.00561
#: The 0.002 ceiling is 3× above the fixed code and 2.8× below the weakest control used here. The
#: slider's own amplitude is 0.0122 IPD, so 0.002 is 16 % of it.
LID_CEIL_IPD = 0.002
#: Trần độ lệch của TÂM phóng (trọng tâm vòng mống mắt — `E(c)` = 0 đúng) khi thêm Eyeball.
#: Cây sửa ≤ 1e-7 IPD (sai số nội suy của phép dò điểm đích); phép cộng cũ, Face Size ±100
#: ≥ 0,00476 IPD, Head Pitch +100 ≥ 0,00150.
CENTRE_CEIL_IPD = 1e-4
#: Thanh đi kèm: mọi thanh dời CẢ con mắt, cộng hai ca Tư thế đầu mà hàng rào tô-pô đi đường
#: tích phân flow ở cả 4 ảnh (yaw −100, pitch +100).
_COMPANIONS = ({"face_size": 100.0}, {"face_size": -100.0}, {"head_yaw": 100.0},
               {"head_yaw": -100.0}, {"head_pitch": 100.0}, {"head_roll": 100.0},
               {"feature_spacing": 100.0}, {"eye_position_l": 100.0}, {"eye_distance_l": 100.0})
#: Đối chứng dương: phép CỘNG cũ PHẢI đỏ trên cả hai ca này, mọi ảnh, cả hai dấu.
_CONTROLS = ({"face_size": 100.0}, {"head_pitch": 100.0})


def _land(dx, dy, pts):
    """Điểm ĐÍCH y với y + d(y) = pts (điểm bất động, nội suy song tuyến) — nơi landmark nguồn
    hiện ra trên ảnh kết quả."""
    def samp(a, q):
        return cv2.remap(a, q[:, 0].astype(np.float32).reshape(-1, 1),
                         q[:, 1].astype(np.float32).reshape(-1, 1), cv2.INTER_LINEAR,
                         borderMode=cv2.BORDER_REPLICATE).reshape(-1)
    y = pts.astype(np.float64).copy()
    for _ in range(60):
        y = pts - np.stack([samp(dx, y), samp(dy, y)], 1)
    return y


def test_bo_mi_dung_yen_khi_chong_thanh_doi_mat():
    """
    Thêm Eyeball Size vào một preset đã dời con mắt thì bờ mi phải ở NGUYÊN chỗ preset đặt nó,
    tâm phóng phải đi theo con mắt, và mọi pixel ngoài khe mi phải TRÙNG BIT với preset không có
    thanh này. Phản biện 19/09 đo phép CỘNG cũ dời bờ mi tới 0,012 IPD (66–98 % biên độ của chính
    thanh) mà không gấp một pixel nào — nên `test_khong_gap_…` ở trên không thấy.
    """
    data, t = _studio()
    worst_lid = worst_centre = 0.0
    live_min = np.inf
    ctrl_lid_min = ctrl_centre_min = np.inf
    for name, bgr, face, mc in data:
        shape = bgr.shape[:2]
        h, w = shape
        ipd = float(face.ipd)
        ring = anatomy.EYE_RING_L
        L = face.pts[list(ring)].astype(np.float64)
        c = face.pts[list(anatomy.IRIS_RING_L)].astype(np.float64).mean(0, keepdims=True)
        inner, e, nv, us, top, bot = reshape._eyeball_lid_profile(L)
        loop = np.vstack([inner + us[:, None] * e + top[:, None] * nv,
                          (inner + us[::-1, None] * e + bot[::-1, None] * nv)[1:-1]])
        inside_src = np.zeros((h, w), np.uint8)
        cv2.fillPoly(inside_src, [np.round(loop).astype(np.int32)], 1)
        inside_src = cv2.dilate(inside_src, np.ones((5, 5), np.uint8))
        ix = np.arange(w, dtype=np.float32)[None, :]
        iy = np.arange(h, dtype=np.float32)[:, None]
        for ev in (100.0, -100.0):
            _clear()
            ex, ey = _raw(shape, face, "eyeball_size_l", ev)
            peak_e = float(np.hypot(ex, ey).max())
            for comp in _COMPANIONS:
                _clear()
                ax, ay, am, _ = _final(shape, face, ReshapeParams(**comp), t, mc)
                _clear()
                pe = ReshapeParams(**comp, eyeball_size_l=ev)
                bx, by, bm, _ = _final(shape, face, pe, t, mc)
                tag = (name, comp, ev)
                # (a) bờ mi và tâm phóng
                lid_move = float(np.hypot(*(_land(bx, by, L) - _land(ax, ay, L)).T).max()) / ipd
                centre = float(np.hypot(*(_land(bx, by, c) - _land(ax, ay, c)).T).max()) / ipd
                worst_lid, worst_centre = max(worst_lid, lid_move), max(worst_centre, centre)
                assert lid_move <= LID_CEIL_IPD, (tag, lid_move)
                assert centre <= CENTRE_CEIL_IPD, (tag, centre)
                # (b) thanh vẫn SỐNG trong tổ hợp — không thì «bờ mi đứng yên» là 0 == 0
                diff = np.hypot(bx - ax, by - ay)
                live = float(diff.max()) / peak_e
                live_min = min(live_min, live)
                assert live >= 0.95, (tag, live)
                # (c) ngoài ảnh ngược của khe mi: TRÙNG BIT với preset không có thanh này
                src_x = np.clip(np.rint(ax + ix), 0, w - 1).astype(np.int32)
                src_y = np.clip(np.rint(ay + iy), 0, h - 1).astype(np.int32)
                pulled = cv2.dilate(inside_src[src_y, src_x], np.ones((3, 3), np.uint8)).astype(bool)
                assert int(((bx != ax) | (by != ay))[~pulled].sum()) == 0, tag
                # (d) không gấp, không rào lần hai: cùng đường tô-pô với preset không có thanh này
                det = protect.jacobian_det((bx + ix).astype(np.float32), (by + iy).astype(np.float32))
                assert int((det <= 0).sum()) == 0, tag
                assert bm["topology_method"] == am["topology_method"], (tag, am, bm)
                assert bm.get("eyeball_after_guard") is True, (tag, bm)
                if comp in _CONTROLS:
                    # ĐỐI CHỨNG DƯƠNG — dựng lại tay phép CỘNG cũ (ánh xạ phần còn lại TRƯỚC hàng
                    # rào + trường NGUỒN của Eyeball, rồi rào cả khối): cổng này PHẢI bắt được nó.
                    _clear()
                    rx, ry, _ = reshape._grouped_protected_displacement(
                        shape, face, ReshapeParams(**comp), t, mc)
                    cx, cy, _cm = reshape.finalize_displacement(rx + ex, ry + ey, face, pe)
                    cx, cy = cx - ix, cy - iy
                    ctrl_lid = float(np.hypot(*(_land(cx, cy, L) - _land(ax, ay, L)).T).max()) / ipd
                    ctrl_c = float(np.hypot(*(_land(cx, cy, c) - _land(ax, ay, c)).T).max()) / ipd
                    ctrl_lid_min = min(ctrl_lid_min, ctrl_lid)
                    ctrl_centre_min = min(ctrl_centre_min, ctrl_c)
                    assert ctrl_lid > LID_CEIL_IPD, ("đối chứng dương không đỏ", tag, ctrl_lid)
                    assert ctrl_c > CENTRE_CEIL_IPD, ("đối chứng dương không đỏ", tag, ctrl_c)
    print(f"bờ mi ≤ {worst_lid:.5f} IPD (trần {LID_CEIL_IPD}) · tâm ≤ {worst_centre:.2e} IPD · "
          f"sống ≥ {live_min:.4f} · đối chứng CỘNG: bờ mi ≥ {ctrl_lid_min:.5f}, "
          f"tâm ≥ {ctrl_centre_min:.5f} IPD")


def test_ban_giao_da_rao_chi_cho_dung_cap_mang():
    """`finalize_displacement` chỉ miễn rào cho ĐÚNG cặp mảng vừa ra khỏi
    `_grouped_protected_displacement`; một bản sao (cùng giá trị) phải đi đường rào thường."""
    data, t = _studio(1)
    _name, bgr, face, mc = data[0]
    shape = bgr.shape[:2]
    p = ReshapeParams(head_pitch=100.0, eyeball_size_l=100.0)
    _clear()
    mx, my, _ = reshape._grouped_protected_displacement(shape, face, p, t, mc)
    cx, cy = mx.copy(), my.copy()
    _gx, _gy, meta_copy = reshape.finalize_displacement(cx, cy, face, p)
    gx, gy, meta = reshape.finalize_displacement(mx, my, face, p)
    assert meta.get("eyeball_after_guard") is True and gx is mx and gy is my, meta
    assert "eyeball_after_guard" not in meta_copy, meta_copy
    # Lượt thứ hai trên cùng cặp: bàn giao đã dùng một lần — rào như thường.
    _g2x, _g2y, meta2 = reshape.finalize_displacement(mx, my, face, p)
    assert "eyeball_after_guard" not in meta2, meta2


def test_rao_chan_phan_con_lai_thi_chan_ca_eyeball():
    """Hàng rào trả `blocked` cho phần còn lại ⇒ ánh xạ ĐỒNG NHẤT, meta vẫn `blocked` (không bị
    rào lại thành «identity_guarded»), và `finalize_displacement` không rào lần hai. Đối chứng
    dương: cùng preset không ép chặn thì Eyeball SỐNG."""
    data, t = _studio(1)
    _name, bgr, face, mc = data[0]
    shape = bgr.shape[:2]
    h, w = shape
    p = ReshapeParams(face_size=100.0, eyeball_size_l=100.0)
    ix = np.arange(w, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    _clear()
    dx, dy, meta, _ = _final(shape, face, p, t, mc)
    assert float(np.hypot(dx, dy).max()) > 1.0 and not meta["blocked"], meta   # đối chứng dương
    orig = reshape.topology_guard
    calls = {"n": 0}

    def ep_chan(mx, my, ipd, *a, **kw):
        calls["n"] += 1
        return reshape._blocked(ix, iy, h, w, {}, "ép chặn trong test")

    reshape.topology_guard = ep_chan
    try:
        _clear()
        dx, dy, meta, details = _final(shape, face, p, t, mc)
    finally:
        reshape.topology_guard = orig
    assert calls["n"] == 1, calls
    assert meta["blocked"] is True and meta["topology_method"] == "blocked_identity", meta
    assert float(np.abs(dx).max()) == 0.0 and float(np.abs(dy).max()) == 0.0
    row = next(r for r in details if r["name"] == "eyeball_l")
    assert row.get("blocked") is True and row["requested_amplitude"] == 0.0, row


def test_mat_nham_thi_dung_yen():
    """Tâm mống mắt ngoài khe mi (mắt nhắm / nhìn gắt lên) ⇒ thanh không làm gì, không đoán."""
    data, _t = _studio(1)
    name, bgr, face, _mc = data[0]
    pts = np.array(face.pts, np.float32, copy=True)
    ring = list(anatomy.EYE_RING_L)
    lid = pts[ring]
    mid = lid[[0, 8]].mean(0)
    # ép bờ mi trên xuống sát bờ mi dưới: khe mi còn 0,2 px quanh trục khoé-khoé
    pts[ring] = mid + (lid - mid) * np.array([1.0, 0.01], np.float32)
    shut = dataclasses.replace(face, pts=pts)
    _clear()
    assert reshape._eyeball_field(bgr.shape[:2], shut, ReshapeParams(eyeball_size_l=100.0)) is None


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
