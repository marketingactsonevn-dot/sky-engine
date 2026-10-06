"""Opt-in iris tools: real pipeline wiring, confined pixels, source detail, old edits unchanged."""
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'engine'))
sys.path.insert(0, str(Path(__file__).parent))
from retouch import makeup, masks, pipeline, core, landmarks
from retouch.params import RetouchParams
from test_makeup_eye import _fx, _T, MO, NHAM, NHEO


def params(**kw):
    return RetouchParams.from_dict({'makeup': {'eye': kw}})


def run(src, faces, **kw):
    return pipeline.apply(src, params(**kw), _T, faces=list(faces))


def test_defaults_and_legacy_recipe_are_identity():
    src, faces, _ = _fx(MO[0])
    assert makeup._iris_tools(src, faces[0], params().makeup, _T, None) is src
    base = run(src, faces)
    assert np.array_equal(base, run(src, faces, catchlight_style='window'))
    old = RetouchParams.from_dict({'makeup': {'eye': {'bright_l': 30}}})
    assert old.makeup.eye.catchlight_l == 0
    assert not makeup.touched(params(catchlight_style='window').makeup)
    assert makeup.touched(params(catchlight_l=20).makeup)


def test_six_reflections_and_detail_are_live_and_confined_in_real_pipeline():
    src, faces, mc = _fx(MO[0])
    base = run(src, faces)
    iris = makeup.iris_mask(mc, 'l') > 1e-5
    right = makeup.iris_mask(mc, 'r') > 1e-5
    results = []
    for style in ('round', 'softbox', 'window', 'ring', 'strip', 'double'):
        out = run(src, faces, catchlight_l=70, catchlight_style=style)
        d = np.abs(out - base).max(axis=2)
        assert d.max() > 0.03, style
        assert d[~iris].max() == 0, style
        assert d[right].max() == 0
        results.append(out)
    for i in range(6):
        for j in range(i):
            assert not np.array_equal(results[i], results[j])
    out = run(src, faces, iris_detail_l=100)
    d = np.abs(out - base).max(axis=2)
    assert 0.001 < d.max() <= 0.0351
    assert d[~iris].max() == 0


def test_red_eye_removes_only_red_pupil_and_preserves_neutral_highlight():
    src, faces, mc = _fx(MO[0])
    c, r = makeup.iris_geom(faces[0], 'l')
    yy, xx = np.mgrid[:src.shape[0], :src.shape[1]]
    pupil = ((xx-c[0])**2 + (yy-c[1])**2 < (r*.38)**2)
    corrupted = src.copy()
    pupil_surround = ((xx-c[0])**2 + (yy-c[1])**2 < (r*.8)**2)
    corrupted[pupil_surround] = [.2, .22, .21]
    corrupted[pupil] = [0.10, 0.10, 0.9]
    highlight = pupil & (xx > c[0]) & (yy < c[1])
    corrupted[highlight] = [0.95, 0.95, 0.95]
    base = run(corrupted, faces)
    out = run(corrupted, faces, red_eye_l=100)
    assert np.median(out[pupil & ~highlight, 2]) < 0.25
    assert np.array_equal(out[highlight], base[highlight])
    assert np.array_equal(out[~pupil], base[~pupil])
    # A colour photograph without red dominance is bit-identical; not a global desaturator.
    neutral = src.copy(); neutral[pupil_surround] = [.2, .22, .21]
    assert np.array_equal(run(neutral, faces), run(neutral, faces, red_eye_l=100))


def test_closed_squinted_and_hair_covered_eyes_are_identity():
    for name in (NHAM, str(NHEO)):
        src, faces, _ = _fx(name)
        base = run(src, faces)
        assert np.array_equal(base, run(src, faces, red_eye_l=100, catchlight_l=100, iris_detail_l=100))
    src, faces, _ = _fx(MO[0])
    mc = masks.MaskCache(src, faces[0], _T)
    # Simulate a fully occluding hair alpha via the exact shared occlusion cache contract.
    mc._cache['makeup:eye_occluder'] = np.zeros(src.shape[:2], np.float32)
    out = makeup.apply(src, faces[0], params(catchlight_l=100).makeup, _T, mc)
    assert np.array_equal(src, out)


def test_per_face_routing_and_roundtrip_do_not_spill_to_other_face():
    src, faces, _ = _fx(MO[0])
    p = RetouchParams.from_dict({'makeup': {'faces': [
        {'index': 0, 'eye': {'catchlight_l': 0}},
        {'index': 1, 'eye': {'catchlight_l': 70, 'catchlight_style': 'ring'}},
    ]}})
    out0 = makeup.apply(src, faces[0], p.makeup, _T, masks.MaskCache(src, faces[0], _T), index=0)
    out1 = makeup.apply(src, faces[0], p.makeup, _T, masks.MaskCache(src, faces[0], _T), index=1)
    assert np.array_equal(src, out0)
    assert np.max(np.abs(out1-src)) > .03
    assert p.makeup.faces[1].eye.catchlight_style == 'ring'


def test_reflection_size_and_strength_remain_stable_across_preview_export_sizes():
    src = core.imread(str(ROOT / 'Demo' / 'Ảnh Raw demo' / MO[0]))
    measures = []
    for edge in (900, 1600):
        scale = edge / max(src.shape[:2])
        image = core.to_float(cv2.resize(src, (round(src.shape[1]*scale), round(src.shape[0]*scale))))
        faces = landmarks.detect(image)
        base = run(image, faces)
        out = run(image, faces, catchlight_l=70, catchlight_style='softbox')
        d = np.abs(out-base).max(axis=2)
        measures.append((float(d.sum())/faces[0].ipd**2, float(d.max())))
    assert abs(measures[0][0]/measures[1][0]-1) < .25
    assert abs(measures[0][1]-measures[1][1]) < .10


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
