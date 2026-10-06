"""16/09: mạng phục hồi chỉ chạy lại khi pixel đầu vào hoặc session đổi."""
import sys
from pathlib import Path
import unittest
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from retouch import face_restore as fr

class FakeSession:
    def __init__(self): self.calls = 0
    def run(self, names, inputs):
        self.calls += 1
        return [inputs['input'].copy()]

class RestoreCacheTest(unittest.TestCase):
    def test_exact_pixels_session_and_bound(self):
        fr.reset()
        s = FakeSession()
        pixels = np.full((512, 512, 3), .3, np.float32)
        a = fr._suy_dien(s, pixels)
        b = fr._suy_dien(s, pixels.copy())
        self.assertEqual(s.calls, 1)
        np.testing.assert_array_equal(a, b)
        self.assertFalse(a.flags.writeable)
        changed = pixels.copy(); changed[0, 0, 0] = .4
        fr._suy_dien(s, changed)
        self.assertEqual(s.calls, 2, 'một pixel đổi cũng phải suy diễn lại')
        other = FakeSession(); fr._suy_dien(other, pixels)
        self.assertEqual(other.calls, 1)
        for i in range(6): fr._suy_dien(other, np.full_like(pixels, i / 10))
        self.assertLessEqual(len(fr._INFER_CACHE), 4)
        fr.reset()
        self.assertEqual(len(fr._INFER_CACHE), 0)

if __name__ == '__main__': unittest.main()
