"""
Suite nhanh cho `retouch.faceregions` — bản đồ vùng mặt hợp nhất.

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python engine/tests/test_faceregions.py

Mỗi test ghi rõ hành vi nó bảo vệ. Fixture ảnh thật nạp đúng một lần cho mỗi ảnh; ngưỡng
đối xứng lấy từ SỐ ĐO trên demo_train_26 (trực diện, yaw 1.8°): du max 0.033, dv max 0.008,
tỉ lệ diện tích min 0.926 — ngưỡng test nới ~2.5 lần để không vỡ vì nhiễu detector.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import (  # noqa: E402
    core, faceregions, keyframe, landmarks, masks, tuning,
)

ROOT = Path(__file__).resolve().parents[2]
DEMO_DIR = ROOT / "Demo" / "Ảnh Raw demo"
#: Ảnh TRỰC DIỆN để kiểm gương (yaw đo được 1.8°) + hai ảnh thường cho phép kiểm "không rỗng".
FRONTAL = "demo_train_26.JPG"
THREE = ("demo_train_26.JPG", "demo_train_12.JPG", "demo_train_40.JPG")

_FIXTURES: dict[str, tuple] = {}


def _fixture(name: str):
    """bgr @900px, Face, MaskCache — đúng công thức fixture của test_retouch_foundation."""
    if name not in _FIXTURES:
        src = core.imread(str(DEMO_DIR / name))
        assert src is not None, f"không đọc được ảnh: {name}"
        h, w = src.shape[:2]
        scale = min(1.0, 900.0 / max(h, w))
        bgr = core.to_float(cv2.resize(
            src, (max(1, round(w * scale)), max(1, round(h * scale))),
            interpolation=cv2.INTER_AREA))
        t = tuning.EngineTuning()
        faces = landmarks.detect(bgr, oval_points=t.oval_points)
        assert faces, f"không dò được mặt: {name}"
        _FIXTURES[name] = (bgr, faces[0], masks.MaskCache(bgr, faces[0], t))
    return _FIXTURES[name]


def _canon_centroid(face, mask: np.ndarray, grid) -> tuple[float, float, float]:
    gu, gv = grid
    s = float(mask.sum())
    assert s > 1.0
    return (float((gu * mask).sum() / s), float((gv * mask).sum() / s), s / face.ipd ** 2)


TESTS: list[tuple[str, str, object]] = []


def test(group: str):
    def wrap(fn):
        TESTS.append((group, fn.__name__, fn))
        return fn
    return wrap


# Tên `test` làm pytest tưởng decorator ĐĂNG KÝ này là một phép thử: nó đòi fixture theo tên
# tham số và nổ «fixture 'group' not found» ở bước setup (5 files had this bug at once).
# Cờ này bảo pytest bỏ qua nó. `TESTS` và khuôn `main()` phía dưới không hề đọc `__test__`, nên
# đường chạy standalone `python test_faceregions.py` không đổi một ly. Canh bởi check:pytest-gom.
test.__test__ = False


@test("bang")
def test_table_covers_all_mask_regions_and_mirror_is_involution():
    """Bắt bảng vùng bỏ sót vùng production hoặc khai gương không đảo lại được."""
    names = {r.name for r in faceregions.list_regions()}
    for n in masks.REGION_NAMES:
        assert n in names, f"vùng production thiếu trong bản đồ: {n}"
    for r in faceregions.list_regions():
        assert faceregions.mirror_name(r.mirror) == r.name, r.name
    # Nghiệm thu cứng của bảng phải gọi lại được (import đã chạy, gọi lần nữa phải im lặng).
    faceregions._verify_tables()


@test("bang")
def test_landmark_ids_belong_to_key_frame_layer():
    """Bắt vùng bộ phận trỏ tới id ngoài lớp KHUNG 160 điểm đã duyệt."""
    for r in faceregions.list_regions():
        for i in r.ids:
            assert i in keyframe.KEY_POINTS, (r.name, i)


@test("mask")
def test_every_region_mask_is_finite_correct_shape_and_unit_range():
    """Bắt mask sai shape / NaN / vượt 0..1 lọt vào solver pixel."""
    bgr, face, mc = _fixture(FRONTAL)
    for r in faceregions.list_regions():
        m = faceregions.region_mask(mc, r.name)
        assert m.shape == bgr.shape[:2], r.name
        assert m.dtype == np.float32, (r.name, m.dtype)
        assert np.isfinite(m).all(), r.name
        assert 0.0 <= float(m.min()) and float(m.max()) <= 1.0 + 1e-5, r.name


@test("mask")
def test_masks_reuse_production_sources_not_copies():
    """Bắt bản đồ vùng lặng lẽ dựng mask RIÊNG thay vì đọc đúng nguồn production đã memo."""
    _, _, mc = _fixture(FRONTAL)
    assert faceregions.region_mask(mc, "cheek_l") is mc.skin_region("cheek_l")
    assert faceregions.region_mask(mc, "neck") is mc.region("neck")
    assert faceregions.region_mask(mc, "face_oval") is mc.oval
    # Gọi hai lần phải trả cùng object — mask thuộc MaskCache, không thuộc mỗi lần gọi.
    assert faceregions.region_mask(mc, "eye_l") is faceregions.region_mask(mc, "eye_l")


@test("polygon")
def test_every_region_polygon_is_finite_with_enough_points():
    """Bắt đa giác rỗng/NaN — thứ UI sẽ vẽ thành rác không ai truy được."""
    _, face, _ = _fixture(FRONTAL)
    for r in faceregions.list_regions():
        p = faceregions.region_polygon(face, r.name)
        assert p.ndim == 2 and p.shape[1] == 2, r.name
        assert len(p) >= (4 if r.poly_kind != faceregions.POLY_HULL else 3), (r.name, len(p))
        assert np.isfinite(p).all(), r.name


@test("polygon")
def test_face_oval_projects_onto_measured_boundary():
    """Bắt viền mặt hiển thị quay về vòng oval thô — luật chuẩn hai lớp cấm điều đó."""
    _, face, mc = _fixture(FRONTAL)
    cs = mc.contours
    assert cs is not None, "máy này phải có model contour (faceparse/segment)"
    bnd = np.asarray(cs.face_boundary.points_xy, np.float64)
    proj = faceregions.region_polygon(face, "face_oval", boundary_xy=bnd)
    assert len(proj) == len(keyframe.OUTLINE_IDS)
    # Mọi điểm chiếu phải NẰM TRÊN đường bao. Bản trước đo tới ĐỈNH boundary vì `project_outline`
    # snap theo góc bằng `searchsorted`; nay nó cắt tia THẬT nên điểm rơi vào GIỮA cạnh — đo tới
    # ĐOẠN là hợp đồng đúng, và vẫn bắt đúng thứ cần bắt (rơi về oval thô thì lệch hàng chục px).
    A = bnd
    B = np.roll(bnd, -1, axis=0)
    AB = B - A
    t = np.clip(((proj[:, None, :] - A[None]) * AB[None]).sum(-1)
                / np.maximum((AB * AB).sum(-1)[None], 1e-12), 0.0, 1.0)
    foot = A[None] + t[..., None] * AB[None]
    d = np.linalg.norm(proj[:, None, :] - foot, axis=2).min(axis=1)
    # Ngưỡng 1e-3 px, KHÔNG phải 1e-6: `region_polygon` trả float32, và ở toạ độ vài trăm px thì
    # riêng bước lượng tử của float32 đã là ~3e-5 px (đo được 2.3e-5). Ngưỡng chặt hơn độ phân
    # giải của chính kiểu dữ liệu là một phép thử trượt vì lý do không liên quan tới thứ nó gác.
    # Vẫn thừa sức bắt thứ cần bắt: rơi về oval thô là lệch HÀNG CHỤC px, gấp 1e4 lần ngưỡng.
    assert float(d.max()) < 1e-3, float(d.max())
    # Không truyền boundary thì lùi về face.oval — và phải NÓI THẬT qua số điểm khác nhau.
    fallback = faceregions.region_polygon(face, "face_oval")
    assert len(fallback) == len(face.oval)


@test("guong")
def test_left_right_regions_mirror_on_frontal_image():
    """
    Bắt cặp vùng trái/phải lệch gương trên ảnh TRỰC DIỆN (demo_train_26, yaw 1.8°).

    Hình học đo bằng `mc.region` (ellipse thuần + viền mặt), KHÔNG phải `skin_region`:
    mask da phản ánh tóc che — trên chính ảnh này crowsfeet_l bị tóc phủ còn 5% diện tích
    bên phải, và đó là DỮ LIỆU ĐÚNG chứ không phải lỗi gương. Audit 50 ảnh mới là nơi soi
    độ phủ da từng bên.
    """
    _, face, mc = _fixture(FRONTAL)
    grid = mc.grid
    pairs = [(r.name, r.mirror) for r in faceregions.list_regions()
             if r.group == faceregions.GROUP_SKIN and r.name.endswith("_l")]
    assert len(pairs) == 7, pairs
    for l, r in pairs:
        ul, vl, al = _canon_centroid(face, mc.region(l), grid)
        ur, vr, ar = _canon_centroid(face, mc.region(r), grid)
        assert ul > 0 > ur, (l, ul, ur)                       # _l phải ở u dương (subject_left)
        assert abs(ul + ur) <= 0.08, (l, ul, ur)
        assert abs(vl - vr) <= 0.06, (l, vl, vr)
        assert min(al, ar) / max(al, ar) >= 0.85, (l, al, ar)


@test("guong")
def test_feature_polygons_mirror_through_keyframe_mirror():
    """Bắt đa giác bộ phận _l/_r không phải ảnh gương của nhau qua keyframe.MIRROR."""
    _, face, _ = _fixture(FRONTAL)
    for name in ("eye_l", "brow_l", "iris_l"):
        r = faceregions.get(name)
        # Ảnh gương THEO ID: map từng id qua MIRROR rồi đọc toạ độ — phải trùng TẬP đỉnh
        # của đa giác vùng đối diện (thứ tự có thể lệch pha, xem _is_cyclic_image).
        mirrored = face.pts[[keyframe.MIRROR[i] for i in r.ids]].astype(np.float64)
        other = face.pts[list(faceregions.get(r.mirror).ids)].astype(np.float64)
        d = np.linalg.norm(np.sort(mirrored, axis=0) - np.sort(other, axis=0), axis=1)
        assert float(d.max()) < 1e-6, (name, float(d.max()))
        # Và trên ảnh trực diện, tâm hai bên phải đối nhau qua trục giữa.
        cl = face.to_canonical(face.pts[list(r.ids)].astype(np.float64)).mean(axis=0)
        cr = face.to_canonical(other).mean(axis=0)
        assert abs(cl[0] + cr[0]) <= 0.08, (name, cl[0], cr[0])
        assert abs(cl[1] - cr[1]) <= 0.06, (name, cl[1], cr[1])


@test("ba-anh")
def test_no_region_is_empty_on_three_demo_images():
    """
    Bắt một vùng chết lặng (mask toàn 0) trên ảnh thật — lỗi mà mọi slider của vùng đó
    thành no-op không ai báo. Sàn 0.002 IPD² lấy dưới số đo nhỏ nhất trên demo_train_26
    (mouth_inner 0.0067 — miệng đóng; crowsfeet_l 0.0078 — tóc che) một khoảng 3 lần.
    """
    for img in THREE:
        _, face, mc = _fixture(img)
        for r in faceregions.list_regions():
            m = faceregions.region_mask(mc, r.name)
            area = float(m.sum()) / face.ipd ** 2
            assert area >= 0.002, (img, r.name, area)
            assert float(m.max()) >= 0.2, (img, r.name, float(m.max()))


@test("payload")
def test_payload_is_json_safe_and_normalized_like_landmarks_endpoint():
    """Bắt NaN lọt vào JSON (mất toàn bộ response) và toạ độ sai chuẩn 0..1 của /landmarks."""
    bgr, face, mc = _fixture(FRONTAL)
    cs = mc.contours
    bnd = None if cs is None else np.asarray(cs.face_boundary.points_xy, np.float64)
    pay = faceregions.payload(face, bgr.shape[:2], boundary_xy=bnd)
    json.dumps(pay, ensure_ascii=False, allow_nan=False)      # nổ tại đây nếu có NaN
    assert len(pay["regions"]) == len(faceregions.REGIONS)
    for name, entry in pay["regions"].items():
        arr = np.asarray(entry["polygon"], np.float64)
        assert np.isfinite(arr).all(), name
        # Vùng landmark phải nằm gọn trong khung; ellipse thống kê ĐƯỢC PHÉP tràn mép ảnh
        # (neck/tzone vẽ cả phần ngoài khung) — mask mới là thứ bị cắt, không phải hình vẽ.
        if entry["poly_kind"].startswith("landmark") or entry["poly_kind"] == "outline_projected":
            assert arr.min() >= -0.001 and arr.max() <= 1.001, (name, arr.min(), arr.max())
        else:
            assert abs(arr).max() <= 3.0, name
    assert pay["regions"]["face_oval"]["poly_kind"] == (
        "outline_projected" if bnd is not None else "anatomical_oval_fallback")


def run(selected: set[str] | None = None) -> bool:
    rows = [row for row in TESTS if not selected or row[0] in selected]
    if not rows:
        print(f"Không có test cho nhóm: {sorted(selected or ())}")
        return False
    ok = True
    for group, name, fn in rows:
        try:
            fn()
            print(f"  ĐẠT  [{group}] {name}")
        except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
            ok = False
            print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    print("\n" + "=" * 72)
    print(f"{'ĐẠT' if ok else 'HỎNG'} {len(rows)} case · {len({g for g, _, _ in rows})} nhóm")
    return ok


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="", help="nhóm, ngăn cách bằng dấu phẩy")
    ns = ap.parse_args()
    selected = {x.strip() for x in ns.only.split(",") if x.strip()} or None
    return 0 if run(selected) else 1


if __name__ == "__main__":
    raise SystemExit(main())
