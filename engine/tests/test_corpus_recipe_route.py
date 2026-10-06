"""Corpus qualification must measure the selected production recipe, not legacy defaults.

One non-holdout studio fixture; no corpus sweep or baseline acceptance. Pure diagnostic
checks cover all failing rows and keep the stage-aware texture floors 0.92/0.85 (TAY-A15).
"""
from pathlib import Path
import sys
import json
from types import SimpleNamespace
import cv2
import numpy as np
import pytest
ROOT = Path(__file__).resolve().parents[1]
for _p in (ROOT / 'bench', ROOT / 'bench/corpus', ROOT):
    sys.path.insert(0, str(_p))
from retouch import core, reshape, tuning
from retouch.params import ReshapeParams, PIPELINE_VERSION_CURRENT
import metrics as X
import baseline as B
import retouch_contact_sheet as C


def test_recipe_conditions_and_stamp():
    five = X.run([], progress=False, recipe_version=5)
    four = X.run([], progress=False, recipe_version=4)
    assert five['recipe_version'] == 5 and four['recipe_version'] == 4
    for doc in (five, four):
        doc['aggregate'] = {'face_size': {'n': 1, 'dead_on_all': False, 'dead_frac': 0., 'amp_ipd_pct_med': 1.}}
    assert B.compare(five, four)['status'] == 'condition_mismatch'
    assert B.compare(four, four)['status'] == 'ok'
    old = dict(four); old.pop('recipe_version')
    assert B.conditions(old)['recipe_version'] == 4
    assert B.compare(four, old)['status'] == 'ok', 'unstamped old corpus used legacy route'
    assert B.compare(five, old)['status'] == 'condition_mismatch'
    current = {**five, "recipe_version": PIPELINE_VERSION_CURRENT}
    if PIPELINE_VERSION_CURRENT > 5:
        assert B.compare(current, five)["status"] == "condition_mismatch"
    with pytest.raises(ValueError): X.run([], progress=False, recipe_version=99)
    named = {'_sets': {'bo104': {**five, 'aggregate': {}}}}
    assert B.conditions(named, 'aggregate_bo104')['recipe_version'] == 5


def test_recipe_stamp_required_for_accept(tmp_path, monkeypatch):
    monkeypatch.setattr(B, 'BASE', tmp_path / 'baseline.json')
    cand = X.run([], progress=False, recipe_version=4); cand.pop('recipe_version')
    path = tmp_path / 'candidate.json'; path.write_text(json.dumps(cand))
    okay, reason = B.accept(path, approved=True, reason='test only')
    assert not okay and 'recipe_version' in reason
    assert not B.BASE.exists()


def test_recipe_mismatch_skips_before_expensive_tier3(tmp_path, monkeypatch):
    import test_reshape_regression as R
    doc = {"metric_version": X.METRIC_VERSION, "recipe_version": 4}
    path = tmp_path / 'baseline.json'; path.write_text(json.dumps(doc))
    monkeypatch.setattr(B, 'BASE', path)
    monkeypatch.setattr(X.M, 'load', lambda: [SimpleNamespace(detect={"ok": True}, split='validation')])
    monkeypatch.setattr(X, 'run', lambda *a, **k: pytest.fail('must not measure mismatched recipe'))
    report = R.Report()
    R.tier3(report)


def test_contact_sheet_explicit_recipe_default_and_legacy():
    assert C._combined_params().pipeline_version == PIPELINE_VERSION_CURRENT
    assert C._combined_params(1).pipeline_version == 1
    assert C._combined_params(4).pipeline_version == 4
    with pytest.raises(ValueError): C._combined_params(99)


def test_all_texture_rows_reported_without_lowering_gate():
    # Hợp đồng theo tầng (TAY-A15): sàn 0,92/0,85 giữ nguyên, đo trước xoá nếp + ngoài mặt nạ + vùng bảo vệ.
    good = dict(default_identity=0.0, finite_range=True, outside_mask=0., protected_leak_p99=0.,
                texture_keep_truoc_nep=.92, neck_texture_keep_truoc_nep=.85, texture_keep_ngoai_mat_na=.92,
                neck_texture_keep_ngoai_mat_na=.85, texture_keep_bao_ve=.92,
                resolution_iou_raw=.85, resolution_iou_1px=.90)
    rows = [dict(good, id=str(i), texture_keep_truoc_nep=.88 if i < 8 else .92) for i in range(24)]
    failures = C.corpus_gate_failures(rows)
    assert len(failures) == 8
    assert {r['id'] for r in failures} == {str(i) for i in range(8)}
    assert all(r['metric'] == 'texture_keep_truoc_nep' and r['limit'] == .92 for r in failures)
    assert not C.corpus_gate_failures([dict(good, id='passes')])
    rows[23]['outside_mask'] = .1
    assert len(C.corpus_gate_failures(rows)) == 9, 'later nontexture failures also retained'
    # Vùng đo rỗng là CHƯA ĐO ⇒ đỏ, không phải đạt.
    assert [f['metric'] for f in C.corpus_gate_failures([dict(good, id='rong', texture_keep_bao_ve=None)])] \
        == ['texture_keep_bao_ve']


def test_actual_recipe_five_route_and_preview_export_conditions(monkeypatch):
    path = ROOT.parent / 'Demo/Ảnh Raw demo/BCPP_03062026_L3_8.JPG'
    assert path.exists(), f'Missing non-holdout fixture: {path}'
    cv2.setNumThreads(1)
    ctx = X.build_ctx('studio-route', core.imread(str(path)), tuning.EngineTuning())
    assert ctx is not None
    shape = ctx.bgr.shape[:2]; p = ReshapeParams(face_size=100)
    ix, iy = X._ident(shape)
    real = reshape._grouped_protected_displacement
    expected_x, expected_y, _ = real(shape, ctx.face, p, ctx.t, ctx.mc, face_size_local=True)
    expected_x, expected_y, _ = reshape.finalize_displacement(expected_x, expected_y, ctx.face, p)
    new_x, new_y = X.field_of(shape, ctx.face, p, ctx.t, ctx.mc, recipe_version=5)
    old_x, old_y = X.field_of(shape, ctx.face, p, ctx.t, ctx.mc, recipe_version=4)
    assert np.array_equal(new_x, expected_x - ix) and np.array_equal(new_y, expected_y - iy)
    assert np.max(np.hypot(new_x - old_x, new_y - old_y)) > 1, 'negative control: legacy route is different'
    for version in (1, 2, 3):
        x, y = X.field_of(shape, ctx.face, p, ctx.t, ctx.mc, recipe_version=version)
        assert np.array_equal(x, old_x) and np.array_equal(y, old_y)
    seen = []
    def observe(*args, **kwargs):
        seen.append((args[0], kwargs['face_size_local'], kwargs['headpose_canonical']))
        return real(*args, **kwargs)
    monkeypatch.setattr(reshape, '_grouped_protected_displacement', observe)
    # Force distinct raster sizes to exercise both arms, rather than the 1024→1024 shortcut.
    monkeypatch.setattr(X, 'PREVIEW_LONG', 512)
    finalized = []
    real_finalize = reshape.finalize_displacement
    def observe_finalize(*args, **kwargs):
        finalized.append(kwargs.get("headpose_canonical", False))
        return real_finalize(*args, **kwargs)
    monkeypatch.setattr(reshape, "finalize_displacement", observe_finalize)
    for version in (4, 5, 6):
        seen.clear(); finalized.clear()
        row = X.measure_preview_export(ctx, ReshapeParams(head_pitch=-100), recipe_version=version)
        assert row['recipe_version'] == version
        assert len(seen) == 2 and seen[0][0] != seen[1][0]
        assert all(local == (version >= 5) and canonical == (version >= 6) for _, local, canonical in seen)
        assert finalized and all(canonical == (version >= 6) for canonical in finalized)
    seen.clear()
    X.measure_image(ctx, sliders=['face_size'], do_preview=False, recipe_version=5)
    assert seen and all(local and not canonical for _, local, canonical in seen), 'slider measurement also forwards current recipe'


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
