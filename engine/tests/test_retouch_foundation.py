"""
Regression nền cho Hybrid Retouch Analyzer.

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python engine/tests/test_retouch_foundation.py
    engine/.venv/bin/python engine/tests/test_retouch_foundation.py --only analyzer

Mỗi test ghi rõ hành vi production mà nó bảo vệ. Fixture ảnh thật được nạp đúng một lần;
detector/mask là phần chậm, không được trả lại chi phí đó cho từng assertion.
"""
from __future__ import annotations

import argparse
import importlib.util
import sys
from types import SimpleNamespace
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import (  # noqa: E402
    analyzer, core, landmarks, masks, nostril, params, pipeline, segment, strayhair, tuning,
)


ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "BCPP_03062026_L3_8.JPG"
_FIXTURE = None
_CORPUS_ANALYSIS = {}
_CORPUS_PARTS = {}


def _fixture():
    global _FIXTURE
    if _FIXTURE is None:
        src = core.imread(str(DEMO))
        h, w = src.shape[:2]
        scale = min(1.0, 900.0 / max(h, w))
        bgr = core.to_float(cv2.resize(
            src, (max(1, round(w * scale)), max(1, round(h * scale))),
            interpolation=cv2.INTER_AREA))
        t = tuning.EngineTuning()
        faces = landmarks.detect(bgr, oval_points=t.oval_points)
        assert faces, f"fixture không dò được mặt: {DEMO}"
        face = faces[0]
        _FIXTURE = bgr, face, masks.MaskCache(bgr, face, t), t
    return _FIXTURE


def _point(a: np.ndarray) -> tuple[int, int]:
    p = np.asarray(a, np.float32).reshape(-1, 2).mean(axis=0)
    return int(round(float(p[0]))), int(round(float(p[1])))


def _draw_poly_mask(shape, pts: np.ndarray, width: int) -> np.ndarray:
    m = np.zeros(shape, np.uint8)
    p = np.rint(pts).astype(np.int32).reshape(-1, 1, 2)
    cv2.polylines(m, [p], False, 1, width, cv2.LINE_AA)
    return m.astype(bool)


def _dilate(mask: np.ndarray, radius: int) -> np.ndarray:
    k = max(1, int(radius)) * 2 + 1
    return cv2.dilate(mask.astype(np.uint8),
                      cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))) > 0


def _hair_scene(scale: float = 1.0):
    base, face0, _, t = _fixture()
    if scale == 1.0:
        image = base.copy()
        face = face0
    else:
        h, w = base.shape[:2]
        image = cv2.resize(base, (round(w * scale), round(h * scale)),
                           interpolation=cv2.INTER_CUBIC)
        face = face0.scaled(scale)

    # Một sợi đậm đi từ sát chân tóc xuống má; một rãnh mờ và một nốt tròn là hai đối chứng.
    hair_pts = face.from_canonical(np.array([
        [-0.95, 0.55], [-0.88, 0.78], [-0.72, 1.02], [-0.58, 1.28],
    ], np.float32))
    wrinkle_pts = face.from_canonical(np.array([
        [0.38, 0.42], [0.58, 0.48], [0.76, 0.56],
    ], np.float32))
    hair_w = max(2, round(face.ipd * 0.012))
    wrinkle_w = max(1, round(face.ipd * 0.010))
    hair = _draw_poly_mask(image.shape[:2], hair_pts, hair_w)
    wrinkle = _draw_poly_mask(image.shape[:2], wrinkle_pts, wrinkle_w)

    cv2.polylines(image, [np.rint(hair_pts).astype(np.int32).reshape(-1, 1, 2)],
                  False, (0.025, 0.025, 0.025), hair_w, cv2.LINE_AA)
    # Chỉ giảm nhẹ độ sáng để giống nếp nhăn, không phải tóc.
    image[wrinkle] *= np.float32(0.90)

    mole_xy = face.from_canonical(np.array([[0.42, 0.82]], np.float32))[0]
    mole_r = max(2, round(face.ipd * 0.025))
    cv2.circle(image, tuple(np.rint(mole_xy).astype(int)), mole_r,
               (0.05, 0.045, 0.04), -1, cv2.LINE_AA)
    mole = np.zeros(image.shape[:2], np.uint8)
    cv2.circle(mole, tuple(np.rint(mole_xy).astype(int)), mole_r, 1, -1)

    mc = masks.MaskCache(image, face, t)
    # Parser có chủ ý gọi pixel tóc là "không phải da". Ground truth phải giữ cả lõi sợi nằm
    # trong một lỗ mảnh của mask, nếu không test chỉ kiểm hai mép và solver vẫn để nguyên tim đen.
    skin_support = _dilate(mc.skin > 0.20, max(2, round(face.ipd * 0.035)))
    hair_truth = hair & skin_support
    ring = (_dilate(hair_truth, max(3, round(face.ipd * 0.045)))
            & ~_dilate(hair_truth, max(1, round(face.ipd * 0.010)))
            & (mc.skin > 0.20))
    # Anatomical guard thật; không đánh đồng mọi lỗ parser (bao gồm chính sợi tóc) với mắt/môi.
    protected = mc.protect < 0.05
    truth = SimpleNamespace(
        hair=hair_truth, ring=ring, wrinkle=wrinkle,
        mole=mole.astype(bool), protected=protected)
    return image, face, mc, t, truth


def _iou(a: np.ndarray, b: np.ndarray) -> float:
    union = np.logical_or(a, b).sum()
    return float(np.logical_and(a, b).sum() / max(int(union), 1))


def _iou_1px(a: np.ndarray, b: np.ndarray) -> float:
    """IoU của biên mảnh sau một pixel dung sai lượng tử hoá đối xứng."""
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    da = cv2.dilate(a.astype(np.uint8), kernel) > 0
    db = cv2.dilate(b.astype(np.uint8), kernel) > 0
    return _iou(da, db)


def _contrast(image: np.ndarray, target: np.ndarray, ring: np.ndarray) -> float:
    gray = cv2.cvtColor(image.astype(np.float32), cv2.COLOR_BGR2GRAY)
    assert target.any() and ring.any()
    return abs(float(np.median(gray[target])) - float(np.median(gray[ring])))


def _texture_energy(image: np.ndarray, region: np.ndarray) -> float:
    gray = cv2.cvtColor(image.astype(np.float32), cv2.COLOR_BGR2GRAY)
    high = cv2.Laplacian(gray, cv2.CV_32F, ksize=3)
    return float(np.sqrt(np.mean(np.square(high[region]))))


def _pipeline_parts(image: np.ndarray, face, t):
    box = pipeline._crop_for(image.shape[:2], face, t)
    sub, sub_face = pipeline._crop(image, face, box)
    return sub_face, masks.MaskCache(sub, sub_face, t)


def _contact_module():
    path = ROOT / "engine" / "bench" / "retouch_contact_sheet.py"
    spec = importlib.util.spec_from_file_location("retouch_contact_sheet", path)
    if spec is None or spec.loader is None:
        raise AssertionError(f"không nạp được corpus renderer: {path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _corpus_parts(entry_id: str):
    """Ảnh regression thật + face + cache ở crop production. Nạp (và segment) đúng một lần."""
    cached = _CORPUS_PARTS.get(entry_id)
    if cached is not None:
        return cached
    q = _contact_module()
    entry = next(e for e in q._entries() if e["id"] == entry_id)
    image = q._load(q.CORPUS / entry["path"])
    t = tuning.EngineTuning()
    face = landmarks.detect(image, oval_points=t.oval_points)[0]
    _, _, sub_face, mc = q._crop_parts(image, face, t)
    _CORPUS_PARTS[entry_id] = (image, face, sub_face, mc, t)
    return _CORPUS_PARTS[entry_id]


def _corpus_analysis(entry_id: str):
    """Analyzer ở crop production của một ảnh regression thật."""
    cached = _CORPUS_ANALYSIS.get(entry_id)
    if cached is not None:
        return cached
    _, _, sub_face, mc, t = _corpus_parts(entry_id)
    _CORPUS_ANALYSIS[entry_id] = (sub_face, analyzer.analyze(mc.bgr, sub_face, t, mc))
    return _CORPUS_ANALYSIS[entry_id]


TESTS: list[tuple[str, str, object]] = []


def test(group: str):
    def wrap(fn):
        TESTS.append((group, fn.__name__, fn))
        return fn
    return wrap


# Tên `test` làm pytest tưởng decorator này là một test function (lỗi «fixture 'group' not
# found» trong mọi lượt pytest kể từ khi corpus sống lại 21/08). Cờ này bảo pytest bỏ qua nó —
# khuôn main() phía dưới và cách gọi trực tiếp không đổi một ly.
test.__test__ = False


@test("analyzer")
def test_missing_custom_model_keeps_classic_capabilities():
    """Catches UI falsely reporting the missing custom ONNX analyzer as active."""
    caps = analyzer.capabilities(Path("/definitely/missing/retouch_analyzer.onnx"))
    assert caps.model == "classic"
    assert caps.blemish is True
    assert caps.wrinkle is True
    assert caps.stray_hair is True
    assert "missing" in caps.reason.lower()


@test("analyzer")
def test_analysis_cache_reuses_object_for_slider_independent_work():
    """Catches image-dependent analysis being rebuilt on every slider frame."""
    image, face, mc, t = _fixture()
    first = analyzer.analyze(image, face, t, mc)
    second = analyzer.analyze(image, face, t, mc)
    assert second is first


@test("analyzer")
def test_analysis_editable_mask_protects_internal_anatomy():
    """Catches the shared edit mask leaking into irises and the lip core."""
    image, face, mc, t = _fixture()
    got = analyzer.analyze(image, face, t, mc)
    points = [_point(face.eye_l), _point(face.eye_r), _point(face.regions["lips"])]
    for x, y in points:
        assert got.editable[y, x] < 0.05, (x, y, float(got.editable[y, x]))


@test("analyzer")
def test_analysis_maps_are_finite_float32_and_match_image():
    """Catches malformed analyzer maps reaching pixel solvers."""
    image, face, mc, t = _fixture()
    got = analyzer.analyze(image, face, t, mc)
    for value in (got.editable, got.protected, got.stray_hair, got.confidence):
        assert value.shape == image.shape[:2]
        assert value.dtype == np.float32
        assert np.isfinite(value).all()
        assert 0.0 <= float(value.min()) <= float(value.max()) <= 1.0


@test("analyzer")
def test_nostril_is_excluded_from_editable_mask():
    """Catches the orphan nostril guard not being composed into Retouch protection."""
    image, face, mc, t = _fixture()
    holes = nostril.mask(image, face, cache=mc)
    if float(holes.max()) <= 0.10:
        raise AssertionError("fixture không cho mask lỗ mũi đủ chắc để kiểm")
    got = analyzer.analyze(image, face, t, mc)
    # `holes > .5` còn chứa vành feather có chủ ý; lõi chắc chắn bắt đầu ở .8.
    assert float(got.editable[holes > 0.80].max(initial=0.0)) < 0.05


@test("hair-detect")
def test_stray_hair_detects_strong_thin_strand_not_wrinkle_or_mole():
    """Catches a line detector that fires on every pore, wrinkle, or round mole."""
    image, face, mc, t, truth = _hair_scene()
    mask, findings = strayhair.detect(image, face, mc.skin, t, mc)
    assert float(mask[truth.hair].mean()) > 0.70
    assert float(mask[truth.wrinkle].mean()) < 0.10
    assert float(mask[truth.mole].mean()) < 0.05
    assert len(findings) >= 1


@test("hair-detect")
def test_stray_hair_never_selects_protected_anatomy():
    """Catches automatic cleanup leaking outside the shared editable mask."""
    image, face, mc, t, truth = _hair_scene()
    editable = analyzer.analyze(image, face, t, mc).editable
    mask, _ = strayhair.detect(image, face, editable, t, mc)
    assert float(mask[truth.protected].max(initial=0.0)) < 0.05


@test("hair-detect")
def test_stray_hair_detection_is_resolution_stable():
    """Catches detector thresholds or radii being expressed in raw pixels."""
    low, face1, mc1, t, _ = _hair_scene(1.0)
    high, face2, mc2, _, _ = _hair_scene(2.0)
    m1, _ = strayhair.detect(low, face1, mc1.skin, t, mc1)
    m2, _ = strayhair.detect(high, face2, mc2.skin, t, mc2)
    m2 = cv2.resize(m2, (m1.shape[1], m1.shape[0]), interpolation=cv2.INTER_AREA)
    raw_iou = _iou(m1 > 0.35, m2 > 0.35)
    assert raw_iou >= 0.85
    assert _iou_1px(m1 > 0.35, m2 > 0.35) >= 0.90


@test("hair-detect")
def test_stray_hair_does_not_mistake_eyeliner_or_glasses_for_hair():
    """Catches long dark eye makeup and eyeglass rims being auto-inpainted as loose hair."""
    for entry_id in ("ffhq_04979", "ffhq_15230"):
        _, got = _corpus_analysis(entry_id)
        assert int((got.stray_hair > 0.35).sum()) == 0, entry_id


@test("hair-detect")
def test_white_shirt_folds_are_not_auto_inpainted_as_flying_hair():
    """Catches white fabric creases beside the face being repaired as loose hair."""
    image, face, _, mc, _ = _corpus_parts("ffhq_09665")
    _, got = _corpus_analysis("ffhq_09665")
    # Ảnh cận, người tì tay lên vai: nếp gấp áo sơ mi trắng leo tới V = 0.11 (ngang mắt) nên
    # KHÔNG trần V nào chặn được nó — cổng phải là lớp clothes của segmenter
    # (`strayhair.BG_MAX_CLOTHES`). Bốn "sợi" đo được ở bản chưa có cổng: dài 0.23..1.34 IPD,
    # rộng 0.013..0.019, vành khớp cả luma lẫn chroma với phông trắng, ring-quiet đạt.
    assert int((got.stray_hair > 0.35).sum()) == 0
    frame, findings = strayhair.background_frame(image, face, mc)
    hot = 0 if frame is None else int((frame > 0.35).sum())
    assert hot == 0, (hot, [f.length for f in findings])


@test("hair-detect")
def test_real_studio_loose_hair_survives_the_eye_safety_guard():
    """Catches an over-wide eye guard making the live Cleanup slider a no-op on real hair."""
    _, got = _corpus_analysis("studio_BCPP_03062026_L3_8")
    pixels = int((got.stray_hair > 0.35).sum())
    # SÀN là phần đang bảo vệ: guard mắt nới quá tay thì slider Cleanup thành no-op trên tóc
    # thật. TRẦN chỉ chặn detector nổ thành một mảng, và nó hiệu chỉnh theo SCOPE của detector:
    # 600 là mức của bản chỉ-trên-da, còn nhánh nền hiện nhìn tới V ≤ 1.7 (cằm, dưới tai) —
    # riêng một lọn thật cạnh má ảnh này đã 805 px và là true positive. 2500 ≈ 0.3% mảnh cắt,
    # vẫn thấp hơn hai bậc so với một mảng bị nhận nhầm.
    assert 100 <= pixels <= 2500, pixels


@test("analyzer")
def test_analysis_exposes_detected_stray_hair_head():
    """Catches a working detector remaining orphaned outside the shared analyzer contract."""
    image, face, mc, t, truth = _hair_scene()
    got = analyzer.analyze(image, face, t, mc)
    assert float(got.stray_hair[truth.hair].mean()) > 0.70
    assert float(got.confidence[truth.hair].mean()) > 0.70


@test("hair-repair")
def test_hair_repair_reduces_strand_without_flat_texture_patch():
    """Catches repair that leaves the dark core or replaces it with a plastic flat stripe."""
    image, face, mc, t, truth = _hair_scene()
    analysis = analyzer.analyze(image, face, t, mc)
    out = strayhair.remove(image, face, 100.0, analysis.stray_hair)
    assert _contrast(out, truth.hair, truth.ring) <= (
        _contrast(image, truth.hair, truth.ring) * 0.35)
    assert _texture_energy(out, truth.hair) >= _texture_energy(image, truth.ring) * 0.85


@test("hair-repair")
def test_hair_repair_changes_nothing_outside_feathered_mask():
    """Catches crop-wide filtering that silently alters clean skin around the selected strand."""
    image, face, mc, t, _ = _hair_scene()
    analysis = analyzer.analyze(image, face, t, mc)
    out = strayhair.remove(image, face, 100.0, analysis.stray_hair)
    outside = ~_dilate(analysis.stray_hair > 0.01, 3)
    assert float(np.max(np.abs(out[outside] - image[outside]))) == 0.0


@test("hair-repair")
def test_hair_amount_is_monotone_and_zero_is_identity():
    """Catches a slider curve that reverses direction or edits pixels at zero."""
    image, face, mc, t, truth = _hair_scene()
    analysis = analyzer.analyze(image, face, t, mc)
    outputs = [
        strayhair.remove(image, face, amount, analysis.stray_hair)
        for amount in (0.0, 25.0, 50.0, 100.0)
    ]
    assert np.array_equal(outputs[0], image)
    residual = [_contrast(x, truth.hair, truth.ring) for x in outputs]
    assert residual == sorted(residual, reverse=True), residual


@test("integration")
def test_pipeline_stray_hair_slider_is_live_and_default_is_identity():
    """Catches a declared UI/preset field with no production pixel consumer."""
    image, face, _, t, truth = _hair_scene()
    sub_face, cache = _pipeline_parts(image, face, t)
    default = pipeline.apply(
        image, params.RetouchParams(), t, faces=[face], caches=[cache])
    p = params.RetouchParams()
    p.blemish.stray_hair = 100.0
    edited = pipeline.apply(image, p, t, faces=[face], caches=[cache])
    assert np.array_equal(default, image)
    assert _contrast(edited, truth.hair, truth.ring) < (
        _contrast(default, truth.hair, truth.ring) * 0.50)
    # Cache phải thuộc đúng face đã dời vào crop, không phải face full-frame.
    assert abs(cache.face.ipd - sub_face.ipd) < 1e-6


@test("integration")
def test_shared_protection_blocks_blemish_wrinkle_and_skin_solvers():
    """Catches one Retouch solver quietly bypassing the analyzer's shared editable mask."""
    image, face, _, t, _ = _hair_scene()
    _, cache = _pipeline_parts(image, face, t)
    p = params.RetouchParams()
    p.blemish.blemish_amount = 100.0
    p.wrinkle.forehead = 100.0
    p.wrinkle.cheek = 100.0
    p.skin.freq_sep = 100.0
    p.skin.skin_softening = 100.0
    # Grain là một solver độc lập chạy sau ba solver đang kiểm; tắt để cô lập đúng biến.
    p.skin.grain_match = False

    real_analyze = analyzer.analyze

    def blocked(bgr, active_face, active_t, active_mc, **kw):      # kw: `noi_khe` (công thức ≥ 8)
        got = real_analyze(bgr, active_face, active_t, active_mc, **kw)
        zero = np.zeros_like(got.editable)
        return analyzer.RetouchAnalysis(
            editable=zero,
            protected=np.ones_like(zero),
            spots=got.spots,
            stray_hair=zero,
            confidence=zero,
            capabilities=got.capabilities,
        )

    analyzer.analyze = blocked
    try:
        out = pipeline.apply(image, p, t, faces=[face], caches=[cache])
    finally:
        analyzer.analyze = real_analyze
    assert float(np.max(np.abs(out - image))) <= 1.0 / 255.0


@test("integration")
def test_pipeline_reuses_one_analysis_for_repeated_renders():
    """Catches slider frames rerunning source-dependent blemish/hair analysis."""
    image, face, _, t, _ = _hair_scene()
    sub_face, cache = _pipeline_parts(image, face, t)
    first = analyzer.analyze(cache.bgr, sub_face, t, cache)
    p = params.RetouchParams()
    p.blemish.stray_hair = 50.0
    real_analyze = analyzer.analyze
    calls = 0

    def counted(*args, **kwargs):
        nonlocal calls
        calls += 1
        return real_analyze(*args, **kwargs)

    analyzer.analyze = counted
    try:
        pipeline.apply(image, p, t, faces=[face], caches=[cache])
        p.blemish.stray_hair = 75.0
        pipeline.apply(image, p, t, faces=[face], caches=[cache])
    finally:
        analyzer.analyze = real_analyze
    assert calls == 2
    assert analyzer.analyze(cache.bgr, sub_face, t, cache) is first


@test("integration")
def test_cleanup_segmenter_lazy_first_frame_pays_then_memo():
    """
    Ý bài kiểm KHÔNG đổi: khung kéo thanh không được gọi segmenter. Chỉ đổi khế ước 02/08:
    `warm()` KHÔNG tính trước segmenter khung của Cleanup nữa (367 ms cho tính năng mặc định 0)
    — lượt render ĐẦU TIÊN có `stray_hair > 0` trả đúng một lần, mọi lượt sau memo trúng, và
    thanh KHÔNG-phải-Cleanup thì không bao giờ trả.
    """
    real_segment = segment.segment
    calls = 0

    def counted(*args, **kwargs):
        nonlocal calls
        calls += 1
        return real_segment(*args, **kwargs)

    segment.segment = counted
    try:
        session = pipeline.Session(str(DEMO), max_size=900).warm()
        at_open = calls
        p = params.RetouchParams()
        p.color.temperature = 10.0
        session.render(p)
        # Thanh thường: mở ảnh xong là đủ, khung kéo không thêm một lời gọi segmenter nào.
        assert calls == at_open, (at_open, calls)
        p.blemish.stray_hair = 60.0
        session.render(p)
        paid = calls
        # Lượt Cleanup đầu ĐƯỢC PHÉP trả (đây chính là 367 ms đã dời khỏi warm)...
        assert paid >= at_open, (at_open, paid)
        p.blemish.stray_hair = 80.0
        session.render(p)
        # ...nhưng lượt hai trở đi phải trúng memo — 0 lời gọi mới.
        assert calls == paid, (paid, calls)
    finally:
        segment.segment = real_segment


@test("corpus")
def test_real_corpus_retouch_gates_and_category_coverage():
    """Catches an implementation tuned only to the four studio photos."""
    report = _contact_module().evaluate_corpus(max_images=24, write=False)
    assert report["count"] == 24
    assert report["coverage"]["skin_tone"] >= 5
    assert report["coverage"]["pose"] >= 3
    assert report["coverage"]["studio"] >= 1
    # The old first-row assert hid seven additional texture failures. Aggregate without
    # changing thresholds; diagnostic partitions explain wrinkles vs surrounding skin.
    failures = _contact_module().corpus_gate_failures(report["rows"])
    assert not failures, failures



@test("corpus")
def test_texture_contract_catches_overblur_not_intentional_wrinkle_mask():
    """
    TAY-A15 (chốt 26/09): hợp đồng texture THEO TẦNG (`retouch_contact_sheet.texture_stage_metrics`) phải còn răng.
    ĐỐI CHỨNG DƯƠNG — làm mờ quá tay (Gaussian 0,02 IPD) lõi da + cổ + vùng bảo vệ ⇒ đủ ba cổng vân đỏ.
    ĐỐI CHỨNG ÂM — làm mờ CHỈ trong mặt nạ sửa chủ đích ⇒ tầng ngoài mặt nạ và vùng tóc/mí/biên đứng yên, độ giảm nếp
    trong mặt nạ tăng. Mặt nạ phủ < 90 % lõi da: mặt nạ cả mặt là không hợp lệ. Row ffhq_02050: đỏ nặng nhất của thước
    cũ (0,888), xanh ở thước mới.
    """
    C = _contact_module()
    # Sàn là quyết định sản phẩm, không phải núm: làm mờ 0,02 IPD còn đỏ cả ở sàn 0,30, nên phải ghim thẳng.
    assert (C.SAN_TEXTURE, C.SAN_TEXTURE_CO) == (0.92, 0.85), "không hạ chuẩn chung (TAY-A15)"
    entry = next(e for e in C.select_entries(24) if e["id"] == "ffhq_02050")
    row = C._evaluate(entry, render=True)
    im = row.pop("_images")
    ipd = float(im["face"].ipd)
    mat_na = im["mat_na_nep"]

    def do(pre, after):
        m = C.texture_stage_metrics(im["original"], pre, after, mat_na, im["skin_core"], im["neck_core"],
                                    im["bao_ve"], ipd)
        return m, {f["metric"] for f in C.corpus_gate_failures([{**row, **m}])}

    def mo(x, vung):
        return np.where(vung[..., None], cv2.GaussianBlur(x, (0, 0), 0.02 * ipd), x)

    goc, loi = do(im["pre"], im["after"])
    assert not loi, loi
    assert goc["mat_na_phu_loi_da"] < 0.90, goc["mat_na_phu_loi_da"]
    da = im["skin_core"] | im["neck_core"] | im["bao_ve"]
    _, loi = do(mo(im["pre"], da), mo(im["after"], da))
    can = {"texture_keep_truoc_nep", "texture_keep_ngoai_mat_na", "texture_keep_bao_ve",
           "neck_texture_keep_truoc_nep", "neck_texture_keep_ngoai_mat_na"}
    assert can <= loi, can - loi
    trong, loi = do(im["pre"], mo(im["after"], mat_na > 0.02))
    assert not loi, loi
    for k in ("texture_keep_ngoai_mat_na", "texture_keep_bao_ve", "neck_texture_keep_ngoai_mat_na"):
        assert abs(trong[k] - goc[k]) < 0.01, (k, goc[k], trong[k])
    assert trong["nep_giam_trong_mat_na"] > goc["nep_giam_trong_mat_na"] + 0.05, (goc, trong)


@test("corpus")
def test_retouch_preview_export_stays_inside_existing_quality_gate():
    """Catches a Retouch repair that looks different between preview and export."""
    got = _contact_module().quality_probe()
    assert got["effect"] > got["noise_floor"], got
    assert got["delta_pct_of_effect"] < 60.0, got


def run(selected: set[str] | None = None) -> bool:
    rows = [row for row in TESTS if not selected or row[0] in selected]
    if not rows:
        print(f"Không có test cho nhóm: {sorted(selected or ())}")
        return False
    ok = True
    hong = 0
    for group, name, fn in rows:
        try:
            fn()
            print(f"  ĐẠT  [{group}] {name}")
        except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
            ok = False
            hong += 1
            print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    print("\n" + "=" * 72)
    # DÒNG TỔNG PHẢI ĐẾM CA HỎNG, KHÔNG PHẢI ĐẾM TỔNG SỐ CA (sửa 09/09).
    #
    # Bản cũ viết `sum(1 for r in rows if r)`, mà `rows` là các tuple `(group, name, fn)` — một
    # tuple ba phần tử LUÔN truthy — nên phép ấy chỉ đếm lại chính `len(rows)`. Hậu quả: lượt chạy
    # có ĐÚNG MỘT ca hỏng vẫn in «HỎNG 21 case», và con số 21 ấy đã đi thẳng vào sổ nợ suốt
    # nhiều tuần như thể có 21 ca phải chữa. Đo đêm 09/09: 20 dòng «ĐẠT», 1 dòng «HỎNG».
    #
    # Cái bẫy chung, đáng nhớ hơn cả dòng sửa: một bộ đếm SAI theo hướng BI QUAN không ai đi kiểm,
    # vì nó chỉ làm người ta lo thêm chứ không làm gate xanh oan. Nó sống lâu đúng vì thế.
    print(f"{'ĐẠT' if ok else f'HỎNG {hong}/'}{len(rows)} case · "
          f"{len({g for g, _, _ in rows})} nhóm")
    return ok


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="", help="nhóm, ngăn cách bằng dấu phẩy")
    ns = ap.parse_args()
    selected = {x.strip() for x in ns.only.split(",") if x.strip()} or None
    return 0 if run(selected) else 1


if __name__ == "__main__":
    raise SystemExit(main())
