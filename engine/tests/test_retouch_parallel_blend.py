"""Pixel-exact parallel boundary blend and bounded protection-mask history (N73)."""
import sys
from pathlib import Path
from dataclasses import fields
import numpy as np
import pytest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from retouch import core, reshape, protect


def legacy_blend(cu, bgr, plate, band, warped_alpha, alpha, zone, guard):
    # Original serial formula, before the row-parallel extraction. Keep arithmetic order.
    background = bgr * (1.0 - band)
    background += plate * band
    weight = 1.0 - warped_alpha
    if guard:
        weight *= np.clip((0.35 - alpha) / 0.20, 0.0, 1.0)
    merged = cu * (1.0 - weight)
    background *= weight
    merged += background
    result = cu * (1.0 - zone)
    merged *= zone
    result += merged
    return result


@pytest.mark.parametrize('guard', [False, True])
@pytest.mark.parametrize('rows', [1, 97, 1025])
def test_blend_matches_serial_and_keeps_all_inputs(guard, rows, monkeypatch):
    rng = np.random.default_rng(1709)
    # Strided views reproduce the actual rectangular subregions, including uneven band edges.
    args = [rng.random((rows, 382, c), dtype=np.float32)[:, 1::2]
            for c in (3, 3, 3, 1, 1, 1, 1)]
    for a in args:
        a.flags.writeable = False
    monkeypatch.setattr(reshape, 'VIEN_LOP6_CHONG_MA', guard)
    expected = legacy_blend(*args, guard)
    result = core.pmap(reshape._vien_tron_dai, *args)
    np.testing.assert_array_equal(result, expected)
    # Repeated use detects accidental in-place mutation on pmap's probe row.
    np.testing.assert_array_equal(core.pmap(reshape._vien_tron_dai, *args), expected)


def test_parallel_aligned_nested_and_invalid_rows():
    a = np.arange(1025 * 3, dtype=np.float32).reshape(1025, 3)
    b = a + 2
    np.testing.assert_array_equal(core.pmap(lambda x, y: core.pmap(np.add, x, y), a, b), a + b)
    with pytest.raises(ValueError, match='row count'):
        core.pmap(np.add, a, b[:-1])


def test_protection_history_is_bounded_and_recomputes_evicted_masks():
    rng = np.random.default_rng(29)
    kwargs = {f.name: rng.random((32, 32), dtype=np.float32) for f in fields(protect.ProtectField)
              if not f.name.startswith('_')}
    kwargs.update(shape=(32, 32), wh=(32, 32), ipd_w=12.0, scale=1.0,
                  face=None, has_hair=False, has_parts=False, d_occl=None)
    field = protect.ProtectField(**kwargs)
    original = field.keep_for('jaw_l', 0.025).copy()
    for amp in np.linspace(0.03, 0.6, 200):
        field.keep_for('jaw_l', float(amp))
        assert len(field._keep_cache) <= 16
    np.testing.assert_array_equal(field.keep_for('jaw_l', 0.025), original)
    field.keep_for('face_size', 0.025)
    for amp in np.linspace(0.03, 0.6, 30):
        field.keep_for('face_size', float(amp))
    assert len(field._keep_cache) <= 16


def test_smoothing_basis_exact_invalidation_and_bounded_owner():
    from dataclasses import replace
    from retouch import freqsep
    from retouch.params import SkinParams
    from retouch.tuning import EngineTuning
    rng = np.random.default_rng(221)
    src = rng.random((137, 113, 3), dtype=np.float32)
    mask = rng.random(src.shape[:2], dtype=np.float32)
    p = SkinParams(freq_sep=45, textured_smoothing=20)
    t = EngineTuning()
    memo = {}
    bases = []
    for value in (20, 37, 69, 92):
        q = replace(p, textured_smoothing=value)
        expected = freqsep._smooth_core(src, mask, 65., q, t)
        actual = freqsep._smooth_core(src, mask, 65., q, t, memo)
        assert np.array_equal(expected, actual)
        bases.append(memo['freqsep:basis'][1])
    assert all(b is bases[0] for b in bases), 'Distinct amounts must reuse exact input bands'
    for q, image, m, ipd, tuning in (
        (replace(p, high_frequency=80, skin_softening=25), src, mask*.4, 65., t),
        (replace(p, low_frequency=87), src, mask, 65., t),
        (replace(p, freq_sep=0, textured_smoothing=0), src, mask, 65., t),
        (p, src, mask, 71., replace(t, fs_radius=t.fs_radius*1.3)),
    ):
        assert np.array_equal(freqsep._smooth_core(image, m, ipd, q, tuning),
                              freqsep._smooth_core(image, m, ipd, q, tuning, memo))
    # Same object, one changed pixel: sparse hashes/object identity must not permit a hit.
    freqsep._smooth_core(src, mask, 65., p, t, memo)
    old_key = memo['freqsep:basis'][0]
    src[41, 31, 1] += .04
    assert np.array_equal(freqsep._smooth_core(src, mask, 65., p, t),
                          freqsep._smooth_core(src, mask, 65., p, t, memo))
    assert memo['freqsep:basis'][0] != old_key
    assert len(memo) == 1
    bands = memo['freqsep:basis'][1]
    assert all(not x.flags.writeable for x in bands if x is not None)
    assert sum(x.nbytes for x in bands if x is not None) <= 24*1024*1024
    # The existing bounded Session owner sees all retained arrays at its real nesting depth.
    from types import SimpleNamespace
    from retouch import pipeline
    owner = pipeline.Session.__new__(pipeline.Session)
    owner.caches = [SimpleNamespace(_cache=memo)]
    assert owner.nbytes() >= sum(x.nbytes for x in bands if x is not None)
    large = np.zeros((850, 850, 3), np.float32)  # >8 MiB source, export-size retention is forbidden
    freqsep._smoothing_basis(large, 65., replace(p, freq_sep=0, textured_smoothing=0), t, memo)
    assert 'freqsep:basis' not in memo


def test_recipe_schema_metadata_reused_without_sharing_user_values(monkeypatch):
    from retouch import params
    from dataclasses import asdict
    params._build_fields.cache_clear()
    original = params.get_type_hints
    counts = []
    def counted(cls):
        counts.append(cls)
        return original(cls)
    monkeypatch.setattr(params, 'get_type_hints', counted)
    data = asdict(params.RetouchParams())
    data['unknown_future_key'] = {'value': 123}
    a = params.RetouchParams.from_dict(data)
    first_count = len(counts)
    data['reshape']['brow_length_l'] = 31
    data['skin']['textured_smoothing'] = 53
    b = params.RetouchParams.from_dict(data)
    assert len(counts) == first_count > 0
    assert b.reshape.brow_length_l == 31 and b.skin.textured_smoothing == 53
    assert a.reshape.brow_length_l == 0
    assert a is not b and a.skin is not b.skin
    assert params.RetouchParams.from_dict({}).pipeline_version == 1
    assert params._build_fields.cache_info().maxsize == 128


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
