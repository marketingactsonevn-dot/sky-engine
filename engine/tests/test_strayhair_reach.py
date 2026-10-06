"""
Regression cho phần MỞ RỘNG của stray-hair detector: tóc con trên TRÁN và tóc bay trên NỀN.

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python engine/tests/test_strayhair_reach.py

Năm lời hứa được khoá ở đây:
  1. Sợi tối mảnh trên nền phẳng cạnh đầu ĐƯỢC bắt và xoá được (nhánh nền).
  2. Sợi ngắn trên trán — nơi parser gọi nhầm là background — ĐƯỢC bắt (nhánh trán).
  3. Eyeliner và vành kính tổng hợp quanh mắt vẫn cho mask = 0 (guard không bị nhánh mới xuyên).
  4. Slider 0 trả ảnh bit-identical, kể cả khi mask mở rộng có nội dung.
  5. Tóc bay NGOÀI mảnh cắt 0.55 IPD được PIPELINE vá — nhánh nền có tầm với thật, không chỉ
     đúng trên giấy.

Nền có texture phải làm nhánh nền IM LẶNG — van một chiều cho ảnh ngoài studio.

VAN SỢI SÁNG (24/08) và phán quyết bác tỉa vành frizz (25/08) khoá thêm ba lời hứa:
  6. Sợi SÁNG trên phông tối được bắt và xoá (top-hat) — và biến mất khi tắt cờ.
  7. Đường sáng có vành KHÔNG phải phông (dây chuyền trên người, glint vắt qua mép tóc) cho
     mask = 0; demo_train_34 (hộp phấn BBIA) là đối chứng thật, bắt buộc sạch.
  8. Quầng frizz tổng hợp trên phông phẳng và chùm tơ đỉnh đầu demo_train_49 KHÔNG bị chạm.
"""
from __future__ import annotations

import sys
import threading
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import (  # noqa: E402
    analyzer, core, landmarks, masks, params, pipeline, strayhair, tuning,
)


ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "BCPP_03062026_L3_8.JPG"
#: Ảnh thật có tóc bay NGOÀI mảnh cắt 0.55 IPD của pipeline. Không dùng `DEMO` cho case đó
#: được: ở fixture kia đầu nằm sát mép trên khung nên hộp cắt đã ăn gần hết phần trên, không
#: còn chỗ nào "ngoài mảnh" để kiểm. Ảnh này có hai sợi bay cạnh đuôi tóc, cách trục mặt tới
#: 2.6 IPD — nằm hẳn ngoài mảnh, và mảnh cắt của nó KHÔNG có sợi nào để `detect` bắt, nên case
#: wiring phân biệt được rõ "ai đã vá".
DEMO_FLYING = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_8.jpg.jpg"
_FIXTURE = None
_FLYING = None


def _load(path: Path, long_edge: float = 900.0):
    src = core.imread(str(path))
    assert src is not None, f"không đọc được: {path}"
    h, w = src.shape[:2]
    scale = min(1.0, long_edge / max(h, w))
    bgr = core.to_float(cv2.resize(
        src, (max(1, round(w * scale)), max(1, round(h * scale))),
        interpolation=cv2.INTER_AREA))
    t = tuning.EngineTuning()
    faces = landmarks.detect(bgr, oval_points=t.oval_points)
    assert faces, f"fixture không dò được mặt: {path}"
    return bgr, faces[0], t


def _fixture():
    """Ảnh studio thật 900px + face, nạp một lần cho mọi case."""
    global _FIXTURE
    if _FIXTURE is None:
        _FIXTURE = _load(DEMO)
    return _FIXTURE


def _flying_fixture():
    """
    Ảnh thật có tóc bay ngoài mảnh cắt — nạp một lần, ở ĐÚNG khổ preview production.

    1600 chứ không 900 như các case tổng hợp: sợi bay thật chỉ nhô khỏi phông vài phần trăm
    tương phản, và ở 900px thì chính nó gần như tan vào phông (đo được chênh lệch luma sợi/vành
    chỉ 0.005, tức dưới ngưỡng đo được của case). Bậc 1600 là bậc người dùng duyệt và là bậc mà
    `strayhair.FRAME_DETECT_PX` chuẩn hoá về, nên nó cũng là bậc đáng khoá.
    """
    global _FLYING
    if _FLYING is None:
        _FLYING = _load(DEMO_FLYING, float(pipeline.PREVIEW_MAX))
    return _FLYING


def _contrast(image: np.ndarray, target: np.ndarray, ring: np.ndarray) -> float:
    """Chênh lệch luma giữa vùng sợi và vành quanh nó — thước đo "sợi còn hay hết"."""
    gray = cv2.cvtColor(image.astype(np.float32), cv2.COLOR_BGR2GRAY)
    assert target.any() and ring.any()
    return abs(float(np.median(gray[target])) - float(np.median(gray[ring])))


def _draw_strand(image: np.ndarray, face, uv_points, width_ipd: float = 0.008,
                 value: float = 0.35) -> np.ndarray:
    """
    Vẽ một sợi tối theo toạ độ mặt-chuẩn; trả mask bool của chính nét vẽ.

    Bề rộng và tương phản lấy theo SỐ ĐO tóc thật (w 0.007..0.017 IPD, black-hat p75
    0.09..0.47): vẽ đen kịt nét dày là tạo một sợi giả béo hơn tóc thật do viền anti-alias,
    và nó trượt đúng bộ lọc bề rộng đang bảo vệ production khỏi lọn tóc dày.
    """
    pts = face.from_canonical(np.asarray(uv_points, np.float32))
    ipts = np.rint(pts).astype(np.int32).reshape(-1, 1, 2)
    w = max(1, round(face.ipd * width_ipd))
    cv2.polylines(image, [ipts], False, (value, value, value), w, cv2.LINE_AA)
    m = np.zeros(image.shape[:2], np.uint8)
    cv2.polylines(m, [ipts], False, 1, w, cv2.LINE_AA)
    return m.astype(bool)


def _flat_bg_anchor(bgr: np.ndarray, face) -> float:
    """
    Chọn phía (dấu của u) có nền phẳng sáng cạnh đầu để cắm sợi tổng hợp.

    Fixture có tóc xoã một bên; test không được chết chỉ vì người mẫu quay đầu. Đo độ lệch
    chuẩn cục bộ quanh hai ứng viên và lấy phía phẳng hơn.
    """
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    best, best_std = 1.0, 1e9
    for sign in (+1.0, -1.0):
        pts = face.from_canonical(np.array([[sign * 1.38, -0.35]], np.float32))[0]
        x, y = int(round(pts[0])), int(round(pts[1]))
        r = max(6, int(round(face.ipd * 0.25)))
        x0, x1 = max(0, x - r), min(gray.shape[1], x + r)
        y0, y1 = max(0, y - r), min(gray.shape[0], y + r)
        if x1 <= x0 or y1 <= y0:
            continue
        s = float(gray[y0:y1, x0:x1].std())
        if s < best_std:
            best, best_std = sign, s
    return best


def _mc(bgr: np.ndarray, face, t):
    return masks.MaskCache(bgr, face, t)


TESTS = []


def test(fn):
    TESTS.append(fn)
    return fn


# Tên `test` làm pytest tưởng decorator ĐĂNG KÝ này là một phép thử: nó đòi fixture theo tên
# tham số và nổ «fixture 'fn' not found» ở bước setup (5 files had this bug at once).
# Cờ này bảo pytest bỏ qua nó. `TESTS` và khuôn `main()` phía dưới không hề đọc `__test__`, nên
# đường chạy standalone `python test_strayhair_reach.py` không đổi một ly. Canh: check:pytest-gom.
test.__test__ = False


@test
def test_background_strand_on_flat_backdrop_is_detected_and_removed():
    """
    Sợi tối mảnh trên phông phẳng cạnh đầu phải được bắt (region=background) và xoá sạch.

    Gọi `background_frame` chứ không `detect`: nhánh nền sống ở TẦNG KHUNG (xem ghi chú "VÌ SAO
    KHÔNG CÓ NHÁNH NỀN Ở ĐÂY" trong `detect`). Và vá bằng `backdrop_fill=True` vì đó là phép vá
    mà pipeline dùng cho đúng mask này.
    """
    base, face, t = _fixture()
    image = base.copy()
    side = _flat_bg_anchor(base, face)
    strand = _draw_strand(image, face, [
        [side * 1.28, -0.72], [side * 1.38, -0.42],
        [side * 1.45, -0.08], [side * 1.40, +0.22],
    ])
    mc = _mc(image, face, t)
    mask, findings = strayhair.background_frame(image, face, mc)
    regions = {f.region for f in findings}
    assert mask is not None and "background" in regions, \
        f"nhánh nền không bắt sợi tổng hợp (regions={regions})"
    coverage = float(mask[strand].mean())
    assert coverage > 0.55, f"mask phủ sợi quá mỏng: {coverage:.2f}"

    out = strayhair.remove(image, face, 100.0, mask, backdrop_fill=True)
    gray_b = cv2.cvtColor(image.astype(np.float32), cv2.COLOR_BGR2GRAY)
    gray_a = cv2.cvtColor(out.astype(np.float32), cv2.COLOR_BGR2GRAY)
    ring = (cv2.dilate(strand.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0) & ~strand
    contrast_b = abs(float(np.median(gray_b[strand])) - float(np.median(gray_b[ring])))
    contrast_a = abs(float(np.median(gray_a[strand])) - float(np.median(gray_a[ring])))
    assert contrast_a <= contrast_b * 0.30, (contrast_b, contrast_a)
    # Ngoài mask nới 3px: bất động tuyệt đối.
    outside = ~(cv2.dilate((mask > 0.01).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0)
    assert float(np.max(np.abs(out[outside] - image[outside]))) == 0.0


@test
def test_cached_subject_prior_recovers_low_contrast_background_strand():
    """BiRefNet prior chỉ hạ cổng cục bộ cho sợi mờ; đường cổ điển phải giữ nguyên."""
    base, face, t = _fixture()
    image = base.copy()
    side = _flat_bg_anchor(base, face)
    strand = _draw_strand(image, face, [
        [side * 1.28, -0.72], [side * 1.38, -0.42],
        [side * 1.45, -0.08], [side * 1.40, +0.22],
    ], value=0.90)
    mc = _mc(image, face, t)

    classic, f0 = strayhair.background_frame(image, face, mc)
    coarse = cv2.resize(
        strand.astype(np.float32) * 0.75,
        (1024, 1024),
        interpolation=cv2.INTER_AREA,
    )
    empty, f_empty = strayhair.background_frame(
        image,
        face,
        mc,
        subject_coarse=np.zeros_like(coarse),
    )
    guided, f1 = strayhair.background_frame(
        image,
        face,
        mc,
        subject_coarse=coarse,
    )

    assert not any(x.region == "background" for x in f0), \
        "sợi mờ đã qua cổng cổ điển nên fixture không còn phân biệt được prior"
    assert empty is None and not any(x.region == "background" for x in f_empty), \
        "subject prior rỗng không được tự sinh ra sợi tóc"
    assert guided is not None and any(x.region == "background" for x in f1)
    assert float(guided[strand].mean()) > 0.35


@test
def test_pipeline_strayhair_prior_is_cache_only_and_zero_is_free():
    """Preview không được tự chạy BiRefNet, đặc biệt khi Cleanup đang ở 0."""
    seen = []
    old = pipeline.subject_at
    try:
        pipeline.subject_at = lambda path, *, compute=True: (
            seen.append(compute) or np.ones((8, 8), np.float32)
        )
        assert pipeline._cached_strayhair_subject("x.jpg", 0.0) is None
        got = pipeline._cached_strayhair_subject("x.jpg", 100.0)
        assert got.shape == (8, 8)
        assert seen == [False]
    finally:
        pipeline.subject_at = old


@test
def test_guided_cache_reuses_the_classic_probe():
    """Prior mới chỉ được tính nhánh guided; classic đã memo không được chạy lại."""
    image, face, t = _fixture()
    mc = masks.MaskCache(image, face, t)
    prior = np.full((1024, 1024), 0.5, np.float32)
    calls = []
    old = strayhair._background_probe
    try:
        def counted(*args, **kwargs):
            subject_coarse = (args[4] if len(args) > 4
                              else kwargs.get("subject_coarse"))
            calls.append(subject_coarse is not None)
            return old(*args, **kwargs)

        strayhair._background_probe = counted
        strayhair.background_frame(image, face, mc)
        strayhair.background_frame(image, face, mc, subject_coarse=prior)
        strayhair.background_frame(image, face, mc, subject_coarse=prior)
    finally:
        strayhair._background_probe = old

    assert calls == [False, True], \
        f"classic/guided probe phải mỗi nhánh chạy một lần, nhận {calls}"


@test
def test_precomputed_prior_tag_skips_content_hash_on_guided_lookup():
    """Token từ subject cache phải bỏ phép băm lại prior 4 MiB trên đường frame nóng."""
    image, face, t = _fixture()
    prior = np.full((1024, 1024), 0.5, np.float32)
    calls = []
    old = strayhair._subject_prior_cache_tag
    try:
        def counted(value):
            calls.append(value)
            return old(value)

        strayhair._subject_prior_cache_tag = counted
        strayhair.background_frame(
            image,
            face,
            _mc(image, face, t),
            subject_coarse=prior,
            subject_cache_tag="subject:precomputed",
        )
    finally:
        strayhair._subject_prior_cache_tag = old

    assert calls == [], "guided lookup vẫn băm lại prior dù đã có token"


@test
def test_subject_cache_hashes_prior_once_and_invalidates_tag_with_alpha():
    """Subject cache phải sở hữu cả alpha lẫn digest và dọn chúng cùng một vòng đời."""
    image, _, _ = _fixture()
    prior = np.full((1024, 1024), 0.5, np.float32)
    path = "/virtual/subject-token.jpg"
    calls = []

    old_check = pipeline.check_source
    old_load = pipeline._load
    old_available = pipeline.subject.available
    old_detect = pipeline.subject.detect
    old_tag = strayhair._subject_prior_cache_tag
    try:
        pipeline._SUBJECT.pop(path, None)
        getattr(pipeline, "_SUBJECT_TAG", {}).pop(path, None)
        pipeline.check_source = lambda _path: None
        pipeline._load = lambda _path, _size: (image, {})
        pipeline.subject.available = lambda: True
        pipeline.subject.detect = lambda _bgr: prior

        def counted(value):
            calls.append(value)
            return "subject:once"

        strayhair._subject_prior_cache_tag = counted
        first = pipeline.subject_at(path)
        second = pipeline.subject_at(path)

        assert first is prior and second is prior
        assert not first.flags.writeable, "cached alpha còn writable nên digest có thể stale"
        try:
            first[0, 0] = 1.0
            raise AssertionError("cached alpha vẫn cho sửa tại chỗ")
        except ValueError:
            pass
        assert calls == [prior], f"digest phải tính đúng một lần, nhận {len(calls)}"
        assert pipeline._subject_cache_tag(path, prior) == "subject:once"
        assert pipeline._subject_cache_tag(path, prior.copy()) is None, \
            "token không được cấp cho array khác dù nội dung hiện giống nhau"

        pipeline.invalidate_faces(path)
        assert path not in pipeline._SUBJECT
        assert path not in pipeline._SUBJECT_TAG, "invalidate còn để token mồ côi"
    finally:
        strayhair._subject_prior_cache_tag = old_tag
        pipeline.subject.detect = old_detect
        pipeline.subject.available = old_available
        pipeline._load = old_load
        pipeline.check_source = old_check
        pipeline._SUBJECT.pop(path, None)
        getattr(pipeline, "_SUBJECT_TAG", {}).pop(path, None)


@test
def test_subject_cache_only_lookup_does_not_wait_for_other_inference():
    """Preview cache-only của ảnh B không được xếp sau chín giây inference của ảnh A."""
    image, _, _ = _fixture()
    path_a = "/virtual/subject-inference-a.jpg"
    path_b = "/virtual/subject-cache-only-b.jpg"
    prior = np.zeros((32, 32), np.float32)
    inference_started = threading.Event()
    release_inference = threading.Event()
    lookup_done = threading.Event()
    lookup_result = []

    old_check = pipeline.check_source
    old_load = pipeline._load
    old_available = pipeline.subject.available
    old_detect = pipeline.subject.detect
    worker = lookup = None
    try:
        pipeline.check_source = lambda _path: None
        pipeline._load = lambda _path, _size: (image, {})
        pipeline.subject.available = lambda: True

        def blocked_detect(_bgr):
            inference_started.set()
            assert release_inference.wait(2.0), "test không nhả inference"
            return prior

        pipeline.subject.detect = blocked_detect
        worker = threading.Thread(target=lambda: pipeline.subject_at(path_a))

        def cache_only_lookup():
            lookup_result.append(pipeline.subject_at(path_b, compute=False))
            lookup_done.set()

        lookup = threading.Thread(target=cache_only_lookup)
        worker.start()
        assert inference_started.wait(1.0), "inference không khởi động"
        lookup.start()
        assert lookup_done.wait(0.25), "compute=False bị chặn sau inference của ảnh khác"
        assert lookup_result == [None]
    finally:
        release_inference.set()
        if worker is not None:
            worker.join(2.0)
        if lookup is not None:
            lookup.join(2.0)
        pipeline.subject.detect = old_detect
        pipeline.subject.available = old_available
        pipeline._load = old_load
        pipeline.check_source = old_check
        with pipeline._SUBJECT_LOCK:
            for path in (path_a, path_b):
                pipeline._SUBJECT.pop(path, None)
                pipeline._SUBJECT_TAG.pop(path, None)


@test
def test_subject_invalidation_during_inference_clears_pair_without_resurrection():
    """Invalidation đồng thời phải dọn alpha/token và không cho inference cũ resurrect."""
    image, _, _ = _fixture()
    path = "/virtual/subject-race.jpg"
    prior = np.zeros((32, 32), np.float32)
    inference_started = threading.Event()
    release_inference = threading.Event()
    invalidation_started = threading.Event()
    invalidation_done = threading.Event()

    old_check = pipeline.check_source
    old_load = pipeline._load
    old_available = pipeline.subject.available
    old_detect = pipeline.subject.detect
    worker = cleaner = None
    try:
        pipeline._SUBJECT.pop(path, None)
        pipeline._SUBJECT_TAG.pop(path, None)
        pipeline.check_source = lambda _path: None
        pipeline._load = lambda _path, _size: (image, {})
        pipeline.subject.available = lambda: True

        def blocked_detect(_bgr):
            inference_started.set()
            assert release_inference.wait(2.0), "test không nhả inference"
            return prior

        pipeline.subject.detect = blocked_detect
        worker = threading.Thread(target=lambda: pipeline.subject_at(path))

        def invalidate():
            invalidation_started.set()
            pipeline.invalidate_faces(path)
            invalidation_done.set()

        cleaner = threading.Thread(target=invalidate)
        worker.start()
        assert inference_started.wait(1.0), "inference không khởi động"
        cleaner.start()
        assert invalidation_started.wait(1.0), "invalidation không khởi động"
        assert invalidation_done.wait(0.25), \
            "invalidation bị chặn sau inference thay vì cập nhật generation ngay"

        release_inference.set()
        worker.join(2.0)
        cleaner.join(2.0)
        assert not worker.is_alive() and not cleaner.is_alive(), "race test bị treo"
        assert invalidation_done.is_set()
        assert path not in pipeline._SUBJECT, "inference cũ resurrect alpha sau invalidation"
        assert path not in pipeline._SUBJECT_TAG, "inference cũ resurrect token sau invalidation"
    finally:
        release_inference.set()
        if worker is not None:
            worker.join(2.0)
        if cleaner is not None:
            cleaner.join(2.0)
        pipeline.subject.detect = old_detect
        pipeline.subject.available = old_available
        pipeline._load = old_load
        pipeline.check_source = old_check
        pipeline._SUBJECT.pop(path, None)
        pipeline._SUBJECT_TAG.pop(path, None)


@test
def test_subject_inference_drops_result_when_source_changes_before_publish():
    """Alpha đo trên revision cũ không được publish nếu file đổi trong lúc BiRefNet chạy."""
    image, _, _ = _fixture()
    path = "/virtual/subject-revision-race.jpg"
    prior = np.zeros((32, 32), np.float32)

    old_check = pipeline.check_source
    old_revision = pipeline.source_revision
    old_load = pipeline._load
    old_available = pipeline.subject.available
    old_detect = pipeline.subject.detect
    try:
        pipeline._SUBJECT.pop(path, None)
        pipeline._SUBJECT_TAG.pop(path, None)
        pipeline.check_source = lambda _path: (1, 2, 3, 4)
        pipeline.source_revision = lambda _path: (1, 2, 3, 5)
        pipeline._load = lambda _path, _size: (image, {})
        pipeline.subject.available = lambda: True
        pipeline.subject.detect = lambda _bgr: prior

        got = pipeline.subject_at(path)

        assert got is None, "inference trên revision cũ vẫn được trả cho caller"
        assert path not in pipeline._SUBJECT, "alpha revision cũ vẫn được publish"
        assert path not in pipeline._SUBJECT_TAG, "token revision cũ vẫn được publish"
    finally:
        pipeline.subject.detect = old_detect
        pipeline.subject.available = old_available
        pipeline._load = old_load
        pipeline.source_revision = old_revision
        pipeline.check_source = old_check
        pipeline._SUBJECT.pop(path, None)
        pipeline._SUBJECT_TAG.pop(path, None)


@test
def test_subject_cache_evicts_alpha_and_tag_as_one_entry():
    """Vượt giới hạn LRU thô không được để token của alpha đã bị đuổi nằm lại."""
    image, _, _ = _fixture()
    paths = [f"/virtual/subject-evict-{i}.jpg" for i in range(pipeline._SUBJECT_LIMIT + 1)]
    priors = [np.full((8, 8), i / 10.0, np.float32) for i in range(len(paths))]

    old_check = pipeline.check_source
    old_load = pipeline._load
    old_available = pipeline.subject.available
    old_detect = pipeline.subject.detect
    with pipeline._SUBJECT_LOCK:
        old_subject = dict(pipeline._SUBJECT)
        old_tags = dict(pipeline._SUBJECT_TAG)
        pipeline._SUBJECT.clear()
        pipeline._SUBJECT_TAG.clear()
    try:
        pipeline.check_source = lambda _path: None
        pipeline._load = lambda _path, _size: (image, {})
        pipeline.subject.available = lambda: True
        pending = iter(priors)
        pipeline.subject.detect = lambda _bgr: next(pending)

        for path in paths:
            assert pipeline.subject_at(path) is not None

        with pipeline._SUBJECT_LOCK:
            assert paths[0] not in pipeline._SUBJECT
            assert paths[0] not in pipeline._SUBJECT_TAG, "eviction còn để token mồ côi"
            assert set(pipeline._SUBJECT) == set(paths[1:])
            assert set(pipeline._SUBJECT_TAG) == set(paths[1:])
    finally:
        pipeline.subject.detect = old_detect
        pipeline.subject.available = old_available
        pipeline._load = old_load
        pipeline.check_source = old_check
        with pipeline._SUBJECT_LOCK:
            pipeline._SUBJECT.clear()
            pipeline._SUBJECT.update(old_subject)
            pipeline._SUBJECT_TAG.clear()
            pipeline._SUBJECT_TAG.update(old_tags)


@test
def test_subject_generation_does_not_grow_for_idle_invalidations():
    """Invalidation không có inference đang chạy không được tạo metadata path vô hạn."""
    with pipeline._SUBJECT_LOCK:
        old_generation = dict(pipeline._SUBJECT_GENERATION)
        pipeline._SUBJECT_GENERATION.clear()
    try:
        for i in range(1000):
            pipeline.invalidate_faces(f"/virtual/idle-invalidation-{i}.jpg")
        with pipeline._SUBJECT_LOCK:
            assert pipeline._SUBJECT_GENERATION == {}, \
                f"idle invalidation giữ {len(pipeline._SUBJECT_GENERATION)} generation entries"
    finally:
        with pipeline._SUBJECT_LOCK:
            pipeline._SUBJECT_GENERATION.clear()
            pipeline._SUBJECT_GENERATION.update(old_generation)


@test
def test_export_cleanup_passes_birefnet_prior_through_the_real_apply_path():
    """Export chỉ bật Cleanup phải đưa cùng coarse prior tới detector như preview."""
    image, face, t = _fixture()
    p = params.RetouchParams()
    p.blemish.stray_hair = 100.0
    prior = np.linspace(0.0, 1.0, 64, dtype=np.float32).reshape(8, 8)
    prior_tag = "subject:export-warm"
    seen_subject = []
    seen_prior = []
    seen_tag = []
    src = Path("/virtual/export-source.jpg")

    old_check = pipeline.check_source
    old_load = pipeline._load_or_warm
    old_faces = pipeline.faces_at
    old_subject = pipeline.subject_at
    old_background = strayhair.background_frame
    try:
        with pipeline._SUBJECT_LOCK:
            pipeline._SUBJECT[str(src)] = prior
            pipeline._SUBJECT_TAG[str(src)] = prior_tag
        pipeline.check_source = lambda _src: None
        pipeline._load_or_warm = lambda _src, _size: (image, {})
        pipeline.faces_at = lambda _src, _edge, _t, **_k: [face]
        pipeline.subject_at = lambda path, *, compute=True: (
            seen_subject.append((Path(path), compute)) or prior
        )

        # `**_kw` đón mọi tham số mới của `background_frame` (nay có `draft` — cổng im
        # lặng cho khung nháp, 10/08). Hàm giả không nên vỡ mỗi lần API thật mọc thêm cờ
        # mà chính nó không quan tâm.
        def capture_prior(_bgr, _face, _mc, *, expand=True, subject_coarse=None,
                          subject_cache_tag=None, **_kw):
            seen_prior.append(subject_coarse)
            seen_tag.append(subject_cache_tag)
            return None, ()

        strayhair.background_frame = capture_prior
        pipeline._render_full(src, p, t)
    finally:
        strayhair.background_frame = old_background
        pipeline.subject_at = old_subject
        pipeline.faces_at = old_faces
        pipeline._load_or_warm = old_load
        pipeline.check_source = old_check
        with pipeline._SUBJECT_LOCK:
            pipeline._SUBJECT.pop(str(src), None)
            pipeline._SUBJECT_TAG.pop(str(src), None)

    assert seen_subject == [(src, False)], \
        "Cleanup-only export chỉ được đọc prior mà preview đã làm nóng"
    assert len(seen_prior) == 1 and seen_prior[0] is prior, \
        "coarse prior phải đi qua frame_cache tới background_frame"
    assert seen_tag == [prior_tag], "export chưa truyền token subject cache tới detector"


@test
def test_preview_and_export_pixels_match_with_cached_strayhair_prior():
    """Không mock detector: cùng prior ấm phải cho preview/export cùng pixel thật."""
    base, face, t = _fixture()
    image = base.copy()
    side = _flat_bg_anchor(base, face)
    strand = _draw_strand(image, face, [
        [side * 1.28, -0.72], [side * 1.38, -0.42],
        [side * 1.45, -0.08], [side * 1.40, +0.22],
    ], value=0.90)
    prior = cv2.resize(
        strand.astype(np.float32) * 0.75,
        (1024, 1024),
        interpolation=cv2.INTER_AREA,
    )
    p = params.RetouchParams()
    p.blemish.stray_hair = 100.0
    preview = pipeline.apply(
        image,
        p,
        t,
        quality="exact",
        faces=[face],
        frame_cache={pipeline._STRAYHAIR_SUBJECT_KEY: prior},
    )

    src = Path("/virtual/export-pixel-parity.jpg")
    old_check = pipeline.check_source
    old_load = pipeline._load_or_warm
    old_faces = pipeline.faces_at
    old_subject = pipeline.subject_at
    try:
        pipeline.check_source = lambda _src: None
        pipeline._load_or_warm = lambda _src, _size: (image, {})
        pipeline.faces_at = lambda _src, _edge, _t, **_k: [face]
        pipeline.subject_at = lambda _path, *, compute=True: prior
        exported = pipeline._render_full(src, p, t).out
    finally:
        pipeline.subject_at = old_subject
        pipeline.faces_at = old_faces
        pipeline._load_or_warm = old_load
        pipeline.check_source = old_check

    delta = float(np.max(np.abs(preview - exported)))
    assert delta <= 1e-7, f"preview/export lệch pixel với cùng prior: |Δ|max={delta:.3e}"


@test
def test_export_cleanup_falls_back_to_classic_when_birefnet_fails():
    """BiRefNet lỗi không được làm hỏng export; detector classic vẫn phải chạy."""
    image, face, t = _fixture()
    p = params.RetouchParams()
    p.blemish.stray_hair = 100.0
    seen_prior = []

    old_check = pipeline.check_source
    old_load = pipeline._load_or_warm
    old_faces = pipeline.faces_at
    old_subject = pipeline.subject_at
    old_background = strayhair.background_frame
    try:
        pipeline.check_source = lambda _src: None
        pipeline._load_or_warm = lambda _src, _size: (image, {})
        pipeline.faces_at = lambda _src, _edge, _t, **_k: [face]

        def failed_subject(_path, *, compute=True):
            raise RuntimeError("BiRefNet backend failed")

        pipeline.subject_at = failed_subject

        def capture_classic(_bgr, _face, _mc, *, expand=True, subject_coarse=None,
                            subject_cache_tag=None, **_kw):
            del subject_cache_tag
            seen_prior.append(subject_coarse)
            return None, ()

        strayhair.background_frame = capture_classic
        pipeline._render_full(Path("/virtual/export-source.jpg"), p, t)
    finally:
        strayhair.background_frame = old_background
        pipeline.subject_at = old_subject
        pipeline.faces_at = old_faces
        pipeline._load_or_warm = old_load
        pipeline.check_source = old_check

    assert seen_prior == [None], "lỗi prior phải rơi về detector classic"


@test
def test_forehead_short_strand_is_detected():
    """Sợi ngắn giữa trán — dưới min_length nhánh chính — phải được nhánh trán bắt."""
    base, face, t = _fixture()
    image = base.copy()
    brows = np.vstack([face.regions[k] for k in ("brow_l", "brow_r")]).astype(np.float32)
    brow_top = float(face.to_canonical(brows)[:, 1].min())
    v0 = brow_top - 0.22
    strand = _draw_strand(image, face, [
        [-0.05, v0], [+0.10, v0 - 0.16], [+0.22, v0 - 0.30],
    ], width_ipd=0.008, value=0.35)
    mc = _mc(image, face, t)
    editable = np.asarray(mc.skin, np.float32) * np.asarray(mc.protect, np.float32)
    mask, findings = strayhair.detect(image, face, editable, t, mc)
    regions = {f.region for f in findings}
    assert "forehead" in regions, f"nhánh trán không bắt sợi tổng hợp (regions={regions})"
    coverage = float(mask[strand].mean())
    assert coverage > 0.55, f"mask phủ sợi trán quá mỏng: {coverage:.2f}"


@test
def test_synthetic_eyeliner_and_glasses_rim_stay_zero_near_eyes():
    """Eyeliner đậm và vành kính quanh mắt không được thành 'tóc' — kể cả với nhánh mới."""
    base, face, t = _fixture()
    image = base.copy()
    h, w = image.shape[:2]
    near_eyes = np.zeros((h, w), np.uint8)
    for center, region in ((face.eye_l, "eye_l"), (face.eye_r, "eye_r")):
        cx, cy = np.asarray(center, np.float32).reshape(-1)[:2]
        # Eyeliner: vệt cong đậm ôm mí trên.
        eye_pts = face.to_canonical(np.array([[cx, cy]], np.float32))[0]
        liner = np.array([
            [eye_pts[0] - 0.22, eye_pts[1] - 0.06],
            [eye_pts[0], eye_pts[1] - 0.10],
            [eye_pts[0] + 0.24, eye_pts[1] - 0.04],
        ], np.float32)
        _draw_strand(image, face, liner, width_ipd=0.014, value=0.05)
        # Vành kính: cung tròn quanh hốc mắt.
        rim = cv2.ellipse2Poly(
            (int(round(cx)), int(round(cy))),
            (int(round(face.ipd * 0.30)), int(round(face.ipd * 0.24))),
            0, 0, 360, 12).astype(np.float32)
        _draw_strand(image, face, face.to_canonical(rim), width_ipd=0.012, value=0.08)
        cv2.circle(near_eyes, (int(round(cx)), int(round(cy))),
                   int(round(face.ipd * 0.52)), 1, -1)
    mc = _mc(image, face, t)
    editable = np.asarray(mc.skin, np.float32) * np.asarray(mc.protect, np.float32)
    mask, _ = strayhair.detect(image, face, editable, t, mc)
    hot = int(((mask > 0.35) & (near_eyes > 0)).sum())
    assert hot == 0, f"{hot} px 'tóc' trong vùng mắt/kính"


@test
def test_background_branch_stays_silent_on_textured_backdrop():
    """Nền có texture (không phải studio phẳng) phải làm nhánh nền im lặng toàn phần."""
    base, face, t = _fixture()
    rng = np.random.default_rng(7)
    image = np.clip(base + rng.normal(0.0, 0.035, base.shape).astype(np.float32), 0, 1)
    side = _flat_bg_anchor(base, face)
    _draw_strand(image, face, [
        [side * 1.28, -0.72], [side * 1.38, -0.42],
        [side * 1.45, -0.08], [side * 1.40, +0.22],
    ])
    mc = _mc(image, face, t)
    _, findings = strayhair.background_frame(image, face, mc)
    bg = [f for f in findings if f.region == "background"]
    assert not bg, f"nhánh nền vẫn nhận {len(bg)} sợi trên nền nhiễu"


@test
def test_zero_amount_is_bit_identical_with_extended_mask():
    """Slider 0 phải trả ảnh nguyên vẹn từng bit dù mask mở rộng có nội dung."""
    base, face, t = _fixture()
    image = base.copy()
    side = _flat_bg_anchor(base, face)
    _draw_strand(image, face, [
        [side * 1.28, -0.72], [side * 1.38, -0.42], [side * 1.45, -0.08],
    ])
    mc = _mc(image, face, t)
    mask, findings = strayhair.background_frame(image, face, mc)
    assert findings, "fixture không cho detection nào để kiểm identity"
    for fill in (False, True):
        out = strayhair.remove(image, face, 0.0, mask, backdrop_fill=fill)
        assert np.array_equal(out, image), f"backdrop_fill={fill} đổi ảnh ở slider 0"


@test
def test_pipeline_repairs_flying_hair_outside_the_face_crop():
    """
    Tóc bay NGOÀI mảnh cắt 0.55 IPD phải được `pipeline.apply` vá thật.

    Đây là case duy nhất khoá phần WIRING. Nhánh nền có thể hoàn hảo trong `strayhair.py` mà vẫn
    vô dụng: pipeline cắt mảnh 0.55 IPD quanh bbox mặt TRƯỚC khi analyzer chạy, nên tóc bay phía
    trên đầu không bao giờ tới detector. Bỏ lời gọi `background_frame` trong `pipeline` là mọi
    case khác trong hai bộ kiểm vẫn ĐẠT — đúng kiểu lỗi "khai báo nhưng không ai đọc" mà
    `pipeline.py` đã dặn ba lần.
    """
    bgr, face, t = _flying_fixture()
    box = pipeline._crop_for(bgr.shape[:2], face, t)
    sub, sub_face = pipeline._crop(bgr, face, box)
    mc = masks.MaskCache(sub, sub_face, t)

    # 1. Ở đúng mảnh cắt production, analyzer KHÔNG thấy gì. Đây là lý do nhánh khung tồn tại;
    #    nếu ngày nào đó nó thấy thì case này mất ý nghĩa và phải chọn fixture khác.
    analysis = analyzer.analyze(mc.bgr, sub_face, t, mc)
    assert int((analysis.stray_hair > 0.35).sum()) == 0, "mảnh cắt đã thấy tóc — fixture sai"

    # 2. Nhánh khung thấy, và thấy ở NGOÀI hộp cắt.
    frame_mask, findings = strayhair.background_frame(bgr, face, mc)
    assert frame_mask is not None and findings, "nhánh khung không bắt được sợi nào"
    outside = np.ones(bgr.shape[:2], bool)
    outside[box] = False
    hot = frame_mask > 0.35
    target = hot & outside
    assert int(target.sum()) > 50, f"mask ngoài mảnh cắt quá nhỏ: {int(target.sum())} px"

    # 3. Pipeline vá thật: mặc định bit-identical, slider 100 làm sợi biến mất.
    default = pipeline.apply(bgr, params.RetouchParams(), t, faces=[face], caches=[mc])
    assert np.array_equal(default, bgr), "preset rỗng đã đổi ảnh"
    p = params.RetouchParams()
    p.blemish.stray_hair = 100.0
    edited = pipeline.apply(bgr, p, t, faces=[face], caches=[mc])

    # Đo bằng CHÍNH thước của detector — black-hat ở lưới 0.055 IPD — chứ không bằng chênh lệch
    # luma giữa mask và vành. Thước luma vô nghĩa ở đây: mask rộng hơn sợi nên trung vị của nó
    # ĐÃ là màu phông ngay từ trước khi vá (đo được chênh 0.002, tức dưới mức đo nổi), nên mọi
    # tỉ lệ "giảm bao nhiêu phần trăm" đều là chia cho số không. Câu hỏi thật là: sau khi vá,
    # detector còn thấy đường nào ở đó nữa không.
    ksize = max(3, int(round(face.ipd * 0.055)) | 1)
    se = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ksize, ksize))

    def line_response(image: np.ndarray) -> np.ndarray:
        gray = cv2.cvtColor(image.astype(np.float32), cv2.COLOR_BGR2GRAY)
        return cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, se,
                                borderType=cv2.BORDER_REPLICATE)

    before_resp, after_resp = line_response(bgr), line_response(edited)
    core_line = target & (before_resp >= np.percentile(before_resp[target], 80))
    assert int(core_line.sum()) >= 20, "không đủ pixel lõi sợi để đo"
    b = float(np.percentile(before_resp[core_line], 95))
    a = float(np.percentile(after_resp[core_line], 95))
    assert b > strayhair.BG_FLOOR, f"lõi sợi trước khi vá đã dưới sàn dò: {b:.3f}"
    assert a < strayhair.BG_FLOOR, f"sau khi vá detector VẪN thấy sợi: {b:.3f} → {a:.3f}"
    # Và vùng vá phải khớp mức phông chung quanh, không để lại vệt sáng/tối.
    ring = (cv2.dilate(target.astype(np.uint8), np.ones((21, 21), np.uint8)) > 0) & ~hot
    lab_b = cv2.cvtColor(bgr.astype(np.float32), cv2.COLOR_BGR2Lab)[..., 0]
    lab_a = cv2.cvtColor(edited.astype(np.float32), cv2.COLOR_BGR2Lab)[..., 0]
    level = float(np.median(lab_b[ring]))
    drift = float(abs(np.median(lab_a[target]) - level))
    assert drift <= 4.0, f"vùng vá lệch mức phông {drift:.1f} L"


@test
def test_frame_branch_gives_preview_and_export_the_same_mask():
    """
    Cùng một FILE đọc ở hai khổ phải cho cùng mask tóc bay — bất biến preview↔export.

    Nhánh nền dò trên khung, và tương phản của sợi bay chỉ nhô khỏi sàn tuyệt đối một chút rồi
    NHẠT DẦN về phía đuôi, nên nó cực nhạy với phép lấy mẫu lại: để nó chạy ở khổ người gọi đưa
    thì đo được IoU-1px 0.34 (demo_train_49) giữa hai khổ của cùng một ảnh. `FRAME_DETECT_PX`
    chữa bằng cách dò ở một khổ CỐ ĐỊNH rồi thu phóng mask. Case này khoá chính điều đó: đổi
    hằng số ấy thành "khổ của người gọi" là ảnh xuất ra xoá khác ảnh người dùng đã duyệt.
    """
    t = tuning.EngineTuning()

    def mask_at(long_edge: int | None):
        # ĐÚNG hai bậc production: `long_edge=PREVIEW_MAX` là ảnh người dùng duyệt, `None` là
        # khổ gốc 44.8 MP mà `render_file` xuất. Không kiểm khổ trung gian: chúng không tồn tại
        # trên đường đi thật, và một phép thu hai bước tới khổ chuẩn hoá lệch nhẹ so với một
        # bước — đủ để một sợi mờ nhất đổi bên ngưỡng mà không nói gì về bất biến đang kiểm.
        img, _ = pipeline._load(DEMO_FLYING, long_edge)
        # Dò mặt một lần rồi thu phóng, đúng như production — xem `pipeline.faces_at`.
        face = pipeline.faces_at(DEMO_FLYING, max(img.shape[:2]), t)[0]
        # `MaskCache` dựng trên KHUNG chứ không trên mảnh cắt: nhánh nền chỉ đọc `mc` như kho
        # memo và nguồn segmenter, còn `_crop` ở khổ gốc là một bản sao ~400 MB không ai dùng.
        return strayhair.background_frame(img, face, masks.MaskCache(img, face, t))

    m1, f1 = mask_at(pipeline.PREVIEW_MAX)
    m2, f2 = mask_at(None)
    assert m1 is not None and m2 is not None, "một bậc không cho mask nào"
    assert f1 and f2, (len(f1), len(f2))
    h, w = m1.shape
    m2s = cv2.resize(m2, (w, h), interpolation=cv2.INTER_AREA)
    a, b = m1 > 0.35, m2s > 0.35
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    da = cv2.dilate(a.astype(np.uint8), kernel) > 0
    db = cv2.dilate(b.astype(np.uint8), kernel) > 0
    union = int(np.logical_or(da, db).sum())
    assert union > 0, "không có mask để so"
    iou = float(np.logical_and(da, db).sum() / union)
    assert iou >= 0.90, f"IoU 1px preview↔export: {iou:.3f}"


@test
def test_subject_prior_never_suppresses_a_classic_real_strand():
    """Prior đặc chỉ được vô hiệu; nó không được xoá kết quả classic đã chắc chắn."""
    image, _ = pipeline._load(DEMO_FLYING, pipeline.PREVIEW_MAX)
    t = tuning.EngineTuning()
    face = pipeline.faces_at(DEMO_FLYING, max(image.shape[:2]), t)[0]
    classic, f0 = strayhair.background_frame(
        image, face, masks.MaskCache(image, face, t))
    guided, f1 = strayhair.background_frame(
        image,
        face,
        masks.MaskCache(image, face, t),
        subject_coarse=np.full((1024, 1024), 0.5, np.float32),
    )

    assert classic is not None and any(x.region == "background" for x in f0)
    assert guided is not None and any(x.region == "background" for x in f1), \
        "prior đặc đã làm mất sợi thật mà classic bắt được"
    lost = float(np.max(classic - guided))
    assert lost <= 1e-7, f"prior làm giảm soft mask classic tới {lost:.3e}"


@test
def test_background_detection_is_resolution_stable():
    """
    Cùng sợi nền ở hai khổ phải cho cùng mask — bắt ngưỡng/bán kính bị viết bằng pixel thô.

    Fixture ở 1600px (không phải 900px như các case khác) vì `FRAME_DETECT_PX` chuẩn hoá phép dò
    về 1600: so 900 với 1800 là so hai tấm ảnh có lượng chi tiết KHÁC nhau (một tấm dưới khổ
    chuẩn hoá, một tấm trên), tức đo lẫn hai thứ. Ở đây cả hai khổ đều ≥ khổ chuẩn hoá, nên phần
    còn lại đo đúng cái cần đo: mọi bán kính và ngưỡng có theo IPD hay không.
    """
    base, face, t = _load(DEMO, float(pipeline.PREVIEW_MAX))
    image = base.copy()
    side = _flat_bg_anchor(base, face)
    uv = [[side * 1.28, -0.72], [side * 1.38, -0.42],
          [side * 1.45, -0.08], [side * 1.40, +0.22]]
    _draw_strand(image, face, uv)
    h, w = image.shape[:2]
    big = cv2.resize(image, (w * 2, h * 2), interpolation=cv2.INTER_CUBIC)
    face2 = face.scaled(2.0)

    m1, f1 = strayhair.background_frame(image, face, _mc(image, face, t))
    m2, f2 = strayhair.background_frame(big, face2, _mc(big, face2, t))
    assert m1 is not None and m2 is not None, "một khổ không cho mask nào"
    assert any(x.region == "background" for x in f1), "khổ 1x không bắt sợi nền"
    assert any(x.region == "background" for x in f2), "khổ 2x không bắt sợi nền" 
    m2 = cv2.resize(m2, (w, h), interpolation=cv2.INTER_AREA)

    a, b = m1 > 0.35, m2 > 0.35
    union = int(np.logical_or(a, b).sum())
    assert union > 0, "không có mask để so"
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    da = cv2.dilate(a.astype(np.uint8), kernel) > 0
    db = cv2.dilate(b.astype(np.uint8), kernel) > 0
    iou_1px = float(np.logical_and(da, db).sum() / max(int(np.logical_or(da, db).sum()), 1))
    assert iou_1px >= 0.90, f"IoU 1px giữa hai khổ: {iou_1px:.3f}"


@test
def test_guided_background_detection_is_resolution_stable():
    """BiRefNet corridor phải map cùng mask từ preview 1600px sang khổ export 2×."""
    base, face, t = _load(DEMO, float(pipeline.PREVIEW_MAX))
    image = base.copy()
    side = _flat_bg_anchor(base, face)
    strand = _draw_strand(image, face, [
        [side * 1.28, -0.72], [side * 1.38, -0.42],
        [side * 1.45, -0.08], [side * 1.40, +0.22],
    ], value=0.90)
    prior = cv2.resize(
        strand.astype(np.float32) * 0.75,
        (1024, 1024),
        interpolation=cv2.INTER_AREA,
    )
    tag = "subject:resolution-parity"
    h, w = image.shape[:2]
    big = cv2.resize(image, (w * 2, h * 2), interpolation=cv2.INTER_CUBIC)
    face2 = face.scaled(2.0)

    m1, f1 = strayhair.background_frame(
        image,
        face,
        _mc(image, face, t),
        subject_coarse=prior,
        subject_cache_tag=tag,
    )
    m2, f2 = strayhair.background_frame(
        big,
        face2,
        _mc(big, face2, t),
        subject_coarse=prior,
        subject_cache_tag=tag,
    )
    assert m1 is not None and m2 is not None, "guided mask mất ở một trong hai khổ"
    assert any(x.region == "background" for x in f1), "guided preview không bắt sợi"
    assert any(x.region == "background" for x in f2), "guided export 2× không bắt sợi"
    m2 = cv2.resize(m2, (w, h), interpolation=cv2.INTER_AREA)

    a, b = m1 > 0.35, m2 > 0.35
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    da = cv2.dilate(a.astype(np.uint8), kernel) > 0
    db = cv2.dilate(b.astype(np.uint8), kernel) > 0
    union = int(np.logical_or(da, db).sum())
    assert union > 0, "guided không có mask để so"
    iou_1px = float(np.logical_and(da, db).sum() / union)
    assert iou_1px >= 0.90, f"guided IoU 1px giữa 1600px và 2×: {iou_1px:.3f}"


@test
def test_frame_branch_is_silent_below_the_detection_floor():
    """
    Khung NHÁP (dưới `FRAME_MIN_IPD`) phải IM LẶNG, và im lặng MIỄN PHÍ.

    Vì sao phải khoá: dưới sàn thì ROI phải PHÓNG LÊN mới vào được lưới `WORK_IPD`, và mask thu
    được khác hẳn mask của khung nét — đo trên demo_train_7 ánh xạ về hệ toạ độ gốc, IoU giữa
    nháp 600px và preview 1600px chỉ 0.719, trong khi preview↔export đạt 0.982. Một phép xoá
    nháy lên trong lúc kéo rồi ĐỔI CHỖ lúc buông tay còn tệ hơn không xoá.
    """
    base, face, t = _fixture()          # 900px, ipd 186.5 — TRÊN sàn, phải bắt như cũ
    image = base.copy()
    side = _flat_bg_anchor(base, face)
    _draw_strand(image, face, [
        [side * 1.28, -0.72], [side * 1.38, -0.42],
        [side * 1.45, -0.08], [side * 1.40, +0.22],
    ])
    mask, findings = strayhair.background_frame(image, face, _mc(image, face, t))
    assert mask is not None and any(x.region == "background" for x in findings), \
        "khung TRÊN sàn phải giữ nguyên hành vi cũ"

    # Cùng ảnh, cùng sợi, thu về dưới sàn: một nửa IPD là 93 < FRAME_MIN_IPD.
    half = cv2.resize(image, (image.shape[1] // 2, image.shape[0] // 2),
                      interpolation=cv2.INTER_AREA)
    half_face = face.scaled(0.5)
    assert float(half_face.ipd) < strayhair.FRAME_MIN_IPD, half_face.ipd
    mc_half = _mc(half, half_face, t)
    m2, f2 = strayhair.background_frame(half, half_face, mc_half)
    assert m2 is None and f2 == (), f"dưới sàn vẫn trả mask: {None if m2 is None else m2.shape}"
    # …và KHÔNG được trả tiền segmenter/probe: cổng đứng trước mọi phép nặng nên cache trống.
    assert not mc_half._cache, f"dưới sàn mà vẫn tính: {sorted(mc_half._cache)}"
    # `expand=False` (đường `Session.warm`) cũng phải im, không chỉ đường mở rộng.
    assert strayhair.background_frame(half, half_face, mc_half, expand=False) == (None, ())


_DARK = None


def _dark_fixture():
    """
    Fixture PHÔNG TỐI cho van sợi sáng: chính ảnh studio 900px nhân 0.55.

    Vì sao phải chế: phông của mọi ảnh demo đều SÁNG (luma ~0.96) nên một sợi sáng hơn nền
    tối đa chỉ đạt tương phản 0.04 — dưới sàn dò BG_FLOOR 0.06 theo định nghĩa. Nhân toàn
    khung một hệ số giữ nguyên tính phẳng của phông (MAD co theo, vẫn dưới van) và mặt vẫn
    dò được; sợi vẽ ở mức nền + 0.30 là đúng dải «tóc vàng trên phông tối» mà van sợi sáng nhắm.
    """
    global _DARK
    if _DARK is None:
        base, _, t = _fixture()
        dark = np.clip(base * 0.55, 0.0, 1.0)
        faces = landmarks.detect(dark, oval_points=t.oval_points)
        assert faces, "fixture tối không dò được mặt"
        _DARK = (dark, faces[0], t)
    return _DARK


def _backdrop_luma(bgr: np.ndarray, face, side: float) -> float:
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    pts = face.from_canonical(np.array([[side * 1.38, -0.35]], np.float32))[0]
    x, y = int(round(pts[0])), int(round(pts[1]))
    r = max(6, int(round(face.ipd * 0.25)))
    return float(np.median(gray[max(0, y - r):y + r, max(0, x - r):x + r]))


@test
def test_bright_strand_on_dark_flat_backdrop_is_detected_and_removed():
    """
    VAN 1: sợi SÁNG trên phông tối phải được bắt (top-hat) và xoá — kèm đối chứng âm.

    Đối chứng âm nằm ngay trong case: tắt `BG_BRIGHT_ENABLE` thì mask không còn phủ sợi —
    chứng minh phép thử đo đúng cái van, không đo một hiệu ứng phụ nào khác. (MaskCache mới
    cho lượt tắt cờ: memo của probe không mang cờ trong khoá.)
    """
    base, face, t = _dark_fixture()
    image = base.copy()
    side = _flat_bg_anchor(base, face)
    bg_l = _backdrop_luma(base, face, side)
    value = min(1.0, bg_l + 0.30)
    assert value - bg_l >= 0.12, f"phông quá sáng cho sợi sáng: {bg_l:.3f}"
    strand = _draw_strand(image, face, [
        [side * 1.28, -0.72], [side * 1.38, -0.42],
        [side * 1.45, -0.08], [side * 1.40, +0.22],
    ], value=value)
    mask, findings = strayhair.background_frame(image, face, _mc(image, face, t))
    assert mask is not None and any(f.region == "background" for f in findings), \
        "van sáng không bắt sợi tổng hợp"
    coverage = float(mask[strand].mean())
    assert coverage > 0.55, f"mask phủ sợi sáng quá mỏng: {coverage:.2f}"

    out = strayhair.remove(image, face, 100.0, mask, backdrop_fill=True)
    gray_b = cv2.cvtColor(image.astype(np.float32), cv2.COLOR_BGR2GRAY)
    gray_a = cv2.cvtColor(out.astype(np.float32), cv2.COLOR_BGR2GRAY)
    ring = (cv2.dilate(strand.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0) & ~strand
    contrast_b = abs(float(np.median(gray_b[strand])) - float(np.median(gray_b[ring])))
    contrast_a = abs(float(np.median(gray_a[strand])) - float(np.median(gray_a[ring])))
    # 0.30 — cùng mốc «sợi coi như biến mất» với case sợi tối đầu file.
    assert contrast_a <= contrast_b * 0.30, (contrast_b, contrast_a)
    outside = ~(cv2.dilate((mask > 0.01).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0)
    assert float(np.max(np.abs(out[outside] - image[outside]))) == 0.0
    for fill in (False, True):
        o0 = strayhair.remove(image, face, 0.0, mask, backdrop_fill=fill)
        assert np.array_equal(o0, image), f"backdrop_fill={fill} đổi ảnh ở slider 0"

    old = strayhair.BG_BRIGHT_ENABLE
    try:
        strayhair.BG_BRIGHT_ENABLE = False
        m2, _ = strayhair.background_frame(image, face, _mc(image, face, t))
        cover_off = 0.0 if m2 is None else float(m2[strand].mean())
        assert cover_off < 0.05, f"tắt cờ mà mask vẫn phủ sợi sáng: {cover_off:.2f}"
    finally:
        strayhair.BG_BRIGHT_ENABLE = old


@test
def test_bright_line_with_foreign_ring_stays_zero():
    """
    Đường SÁNG có vành không-phải-phông cho mask = 0: dây chuyền trên ngực (person/vải) và
    glint vắt dọc mép khối tóc (vành nửa tóc nửa phông — chết ở backdrop_share).
    """
    base, face, t = _dark_fixture()
    image = base.copy()
    side = _flat_bg_anchor(base, face)
    bg_l = _backdrop_luma(base, face, side)
    value = min(1.0, bg_l + 0.30)
    # «Dây chuyền»: cung sáng vắt ngang ngực, sâu dưới cằm.
    necklace = _draw_strand(image, face, [
        [-0.45, 1.05], [0.0, 1.25], [+0.45, 1.05],
    ], width_ipd=0.010, value=value)
    # «Glint»: đường sáng ngắn chạy DỌC mép khối tóc phía không phẳng.
    glint = _draw_strand(image, face, [
        [-side * 0.95, -0.55], [-side * 1.02, -0.15], [-side * 0.98, +0.25],
    ], value=value)
    mask, _ = strayhair.background_frame(image, face, _mc(image, face, t))
    for name, target in (("dây chuyền", necklace), ("glint mép tóc", glint)):
        cover = 0.0 if mask is None else float(mask[target].mean())
        assert cover < 0.05, f"{name} bị van sáng vá: {cover:.2f}"


@test
def test_dt34_product_shot_is_untouched_by_the_bright_branch():
    """
    Đối chứng THẬT bắt buộc sạch của van sợi sáng (lệnh 24/08): demo_train_34 — hộp phấn BBIA trong
    tay người mẫu, đầy mép sáng và glint nhựa. Nhánh nền phải im lặng TOÀN PHẦN ở khổ preview.
    """
    bgr, face, t = _load(ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_34.JPG",
                         float(pipeline.PREVIEW_MAX))
    mask, findings = strayhair.background_frame(bgr, face, _mc(bgr, face, t))
    bg = [f for f in findings if f.region == "background"]
    assert mask is None and not bg, \
        f"dt34 phải sạch: mask={'None' if mask is None else int((mask > 0.08).sum())}px, {len(bg)} finding"


@test
def test_frizz_halo_and_dt49_crown_stay_untouched():
    """
    Tỉa VÀNH FRIZZ đã bị BÁC 25/08 (vệt trắng dọc silhouette ở mọi cấu hình khoá), nên đường sản
    phẩm phải để yên cả hai: (a) một quầng frizz tổng hợp (64 sợi ngắn, mật độ trên
    BG_EDGE_DENSITY_ZERO) trên phông phẳng — mask sợi lẻ không được tự liếm vào vành; (b) chùm tơ
    xoè trên đỉnh demo_train_49 — hồi quy rìa-tóc-sáng-lên 10..33 L là hồi quy CẤM tái hiện.
    """
    base, face, t = _fixture()
    image = base.copy()
    side = _flat_bg_anchor(base, face)
    halo = np.zeros(image.shape[:2], bool)
    rng = np.random.default_rng(5)
    n, spacing, ln = 64, 0.022, 0.42
    for i in range(n):
        off = (i - n / 2) * spacing
        halo |= _draw_strand(image, face, [
            [side * 1.02, -0.10 + off],
            [side * (1.02 + 0.55 * ln),
             -0.10 + off + 0.25 * ln + float(rng.normal(0, 0.015))],
            [side * (1.02 + ln), -0.10 + off + 0.45 * ln],
        ])
    mask, _ = strayhair.background_frame(image, face, _mc(image, face, t))
    cover = 0.0 if mask is None else float(mask[halo].mean())
    assert cover < 0.05, f"quầng frizz bị chạm: phủ {cover:.2f}"

    bgr, face, t = _load(ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_49.JPG",
                         float(pipeline.PREVIEW_MAX))
    mask, findings = strayhair.background_frame(bgr, face, _mc(bgr, face, t))
    bg = [f for f in findings if f.region == "background"]
    assert mask is None and not bg, f"dt49 bị nhánh nền chạm: {len(bg)} finding"


def main() -> int:
    ok = True
    for fn in TESTS:
        try:
            fn()
            print(f"  ĐẠT  {fn.__name__}")
        except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
            ok = False
            print(f"  HỎNG {fn.__name__}: {type(exc).__name__}: {exc}")
    print("\n" + "=" * 72)
    print(("ĐẠT" if ok else "HỎNG") + f" {len(TESTS)} case · strayhair reach")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
