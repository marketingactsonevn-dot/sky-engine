"""Feedback 19: đệm đoạn da phải giữ pixel, vô hiệu đúng đầu vào và nhả theo phiên."""
import copy
import sys
from pathlib import Path
from unittest.mock import patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from retouch import pipeline
from retouch.params import RetouchParams
from retouch.preview_memo import MemoAnh


def test_exact_input_pending_bound_and_release():
    m = MemoAnh(max_bytes=1000)
    a = np.zeros((4, 4, 3), np.float32)
    b = a + .3
    m.put(a, b, ('tone', 1), pending=True)
    value, pending = m.get(a.copy(), ('tone', 1))
    np.testing.assert_array_equal(value, b)
    assert pending and not value.flags.writeable
    a[1, 1, 0] = .00001
    assert m.get(a, ('tone', 1)) is None
    assert m.get(np.zeros_like(a), ('tone', 2)) is None
    assert m.nbytes() == a.nbytes + b.nbytes
    m.clear()
    m.put(a, b, ('late render after owner eviction',))
    assert m.nbytes() == 0
    m.activate()
    m.put(a, b, ('new owner',))
    assert m.get(a, ('new owner',)) is not None
    large = np.zeros((50, 50, 3), np.float32)
    m.put(large, large, ('large',))
    assert m.nbytes() == 0


def test_real_pipeline_matches_without_new_memos():
    path = Path(__file__).resolve().parents[2] / 'Demo/Ảnh Raw demo/BCPP_03062026_L3_8.JPG'
    s = pipeline.Session(path, 640).warm()
    assert s.faces, 'ảnh kiểm phải có mặt'
    p = RetouchParams.from_dict({'color': {'temperature': 12},
        'blemish': {'dark_circles': 50, 'nostril_cleanup': 35},
        'skin': {'textured_smoothing': 35}, 'makeup': {'lips': {'amount': 25}}})
    try:
        for group, value in [('skin', 40), ('makeup', 35), ('makeup', 48), ('color', 19)]:
            q = copy.deepcopy(p)
            if group == 'skin': q.skin.textured_smoothing = value
            elif group == 'makeup': q.makeup.lips.amount = value
            else: q.color.temperature = value
            s._geom.clear(); s._portrait.clear()
            actual = s.render(q)
            s._geom.clear(); s._portrait.clear()
            with patch.object(s._omemo.da_som, 'get', return_value=None), \
                 patch.object(s._omemo.da_muon, 'get', return_value=None):
                reference = s.render(q)
            np.testing.assert_array_equal(actual, reference, err_msg=group)
            assert s._omemo.da_som.nbytes() + s._omemo.da_muon.nbytes() <= 128 * 1024 * 1024
        s._omemo.clear()
        assert s._omemo.da_som.nbytes() == s._omemo.da_muon.nbytes() == 0
    finally:
        s.release()


def test_downstream_edit_reuses_work_but_new_lama_result_invalidates():
    path = Path(__file__).resolve().parents[2] / 'Demo/Ảnh Raw demo/BCPP_03062026_L3_8.JPG'
    s = pipeline.Session(path, 640).warm()
    p = RetouchParams.from_dict({'blemish': {'nostril_cleanup': 35},
                                'skin': {'textured_smoothing': 35}})
    try:
        with patch.object(pipeline.wrinkle, 'lama_moc', return_value=100) as epoch, \
             patch.object(pipeline.nostril, 'cleanup', wraps=pipeline.nostril.cleanup) as clean:
            s.render(p)
            assert clean.call_count > 0
            assert s._omemo.da_som.nbytes() > 0
            clean.reset_mock()
            p.skin.textured_smoothing = 50
            s._geom.clear(); s._portrait.clear()
            s.render(p)
            assert clean.call_count == 0, 'kéo Skin không được chạy lại làm sạch cánh mũi'
            epoch.return_value = 101
            s._geom.clear(); s._portrait.clear()
            s.render(p)
            assert clean.call_count > 0, 'kết quả LaMa mới phải bỏ checkpoint cũ'
    finally:
        s.release()


if __name__ == '__main__':
    import pytest
    raise SystemExit(pytest.main([__file__, '-q']))
