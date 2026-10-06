#!/usr/bin/env python3
"""
Phép kiểm cho `build_face_glyph_assets.py` — bộ sinh 11 icon mặt của giao diện.

    python3 app/scripts/test_face_glyph_assets.py

KHÔNG NẰM TRONG `check:tatca`, và đó là có lý do vật lý chứ không phải bị quên: phép thứ ba
(`test_build_all_creates_eleven_nonempty_rgba_masks`) chạy bộ sinh THẬT trên TRANH GỐC, mà tranh
gốc chưa bao giờ vào repo — `DOWNLOADS` dưới đây là thư mục Downloads của máy dựng ngày 30/07.
Trên bất kỳ máy nào khác (và trên chính máy này hôm nay) phép đó **báo lỗi vì thiếu file**, không
phải vì mã sai. A gate that goes red because of the environment is worse than no gate
(§P-9 of `docs/BAY-CHUNG.md`).

Hai phép còn lại (`make_alpha_mask`, `fit_mask`) TỰ VẼ ảnh giả nên chạy được ở mọi nơi, mọi lúc.
Ai muốn đưa file này vào cổng tự động thì tách hai phép ấy ra, đừng nới phép thứ ba.
"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

from build_face_glyph_assets import ASSET_NAMES, build_all, fit_mask, make_alpha_mask


DOWNLOADS = Path("/Users/nguyenle/Downloads")


class FaceGlyphAssetTests(unittest.TestCase):
    def test_white_background_clears_and_black_silhouette_stays_opaque(self) -> None:
        source = Image.new("L", (16, 16), 255)
        ImageDraw.Draw(source).rectangle((4, 3, 11, 12), fill=0)

        alpha = make_alpha_mask(source)

        self.assertEqual(alpha.getpixel((0, 0)), 0)
        self.assertEqual(alpha.getpixel((4, 3)), 255)
        self.assertEqual(alpha.getpixel((11, 12)), 255)
        self.assertEqual(alpha.getbbox(), (4, 3, 12, 13))

    def test_fit_mask_outputs_rgba_canvas_with_safe_padding(self) -> None:
        source = Image.new("L", (24, 14), 0)
        ImageDraw.Draw(source).rectangle((2, 2, 21, 11), fill=255)

        result = fit_mask(source, size=128, padding=10)

        self.assertEqual(result.mode, "RGBA")
        self.assertEqual(result.size, (128, 128))
        bbox = result.getchannel("A").getbbox()
        self.assertIsNotNone(bbox)
        assert bbox is not None
        left, top, right, bottom = bbox
        self.assertGreaterEqual(left, 10)
        self.assertGreaterEqual(top, 10)
        self.assertLessEqual(right, 118)
        self.assertLessEqual(bottom, 118)
        self.assertGreater(right - left, bottom - top)

    def test_build_all_creates_eleven_nonempty_rgba_masks(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            outputs = build_all(DOWNLOADS, Path(tmp))

            self.assertEqual({path.name for path in outputs}, set(ASSET_NAMES))
            self.assertEqual(len(outputs), 11)
            for path in outputs:
                with Image.open(path) as image:
                    self.assertEqual(image.mode, "RGBA", path.name)
                    self.assertEqual(image.size, (128, 128), path.name)
                    alpha = image.getchannel("A")
                    self.assertEqual(alpha.getextrema()[0], 0, path.name)
                    self.assertGreater(alpha.getextrema()[1], 240, path.name)
                    bbox = alpha.getbbox()
                    self.assertIsNotNone(bbox, path.name)
                    assert bbox is not None
                    self.assertGreaterEqual(min(bbox[0], bbox[1]), 8, path.name)
                    self.assertLessEqual(max(bbox[2], bbox[3]), 120, path.name)

            with Image.open(Path(tmp) / "reshape-ratio.png") as ratio:
                alpha = ratio.getchannel("A")
                darkest_per_row = [
                    sum(pixel > 32 for pixel in alpha.crop((0, y, 128, y + 1)).getdata())
                    for y in range(128)
                ]
                self.assertLess(
                    max(darkest_per_row),
                    64,
                    "Face Ratio must not retain the screenshot's full-width bottom bar",
                )


if __name__ == "__main__":
    unittest.main(verbosity=2)
