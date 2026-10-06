#!/usr/bin/env python3
"""
Sinh 11 icon mặt đơn sắc từ tranh gốc Đại ca gửi → `app/src/assets/face-glyphs/`.

KHÔNG PHẢI SCRIPT MỒ CÔI, DÙ TRÔNG NHƯ VẬY (rà 26/08/2026). Không npm script nào gọi nó, không
tài liệu nào nhắc tên nó, nên máy quét xếp nó vào diện xoá. Nhưng **11 file PNG nó sinh ra đang
SỐNG trong giao diện**: `app/src/components/panels/FaceGlyphs.tsx` import đủ cả 11 (5 icon nhóm
chủ thể + 6 icon nhóm bóp mặt). Xoá script là xoá cách duy nhất tái tạo chúng — lần sau ai cần
đổi một icon sẽ phải dựng lại từ đầu quy trình «crop + fit + tách nền» đã cân ở đây.

CHẠY MỘT LẦN RỒI THÔI, VÀ ĐÓ LÀ LÝ DO NÓ KHÔNG CÓ NPM SCRIPT: tài sản đã sinh xong 30/07 và được
COMMIT vào repo. Chỉ chạy lại khi có tranh gốc MỚI.

    python3 app/scripts/build_face_glyph_assets.py --source-root <thư mục tranh gốc>

⚠ `--source-root` mặc định là `~/Downloads` — thư mục của máy dựng ngày 30/07, và tranh gốc
(`female.png`, `ChatGPT Image …png`… xem `SOURCE_FILES`) gần như chắc chắn không còn ở đó. Phải
truyền tay đường dẫn tới tranh gốc; chạy trần là `FileNotFoundError`, không phải hỏng gì.

Phép kiểm đi kèm: `python3 app/scripts/test_face_glyph_assets.py` (unittest, không cần tranh gốc
— nó tự vẽ ảnh giả). Cũng không có npm script, cùng một lý do.
"""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Iterable

import numpy as np
from PIL import Image


ASSET_NAMES = (
    "subject-female.png",
    "subject-male.png",
    "subject-child.png",
    "subject-elderly-female.png",
    "subject-elderly-male.png",
    "reshape-face.png",
    "reshape-ratio.png",
    "reshape-brows.png",
    "reshape-eyes.png",
    "reshape-nose.png",
    "reshape-mouth.png",
)

SOURCE_FILES = {
    "subject-female.png": "female.png",
    "subject-male.png": "male.png",
    "subject-child.png": "kid.png",
    "subject-elderly-female.png": "old female.png",
    "subject-elderly-male.png": "old male.png",
    "reshape-brows.png": "ChatGPT Image 14_13_39 30 thg 7, 2026 (1).png",
    "reshape-eyes.png": "71375.png",
    "reshape-nose.png": "ChatGPT Image 14_13_39 30 thg 7, 2026 (2).png",
    "reshape-mouth.png": "ChatGPT Image 14_13_40 30 thg 7, 2026 (4).png",
}


def _flatten_to_gray(source: Image.Image) -> Image.Image:
    rgba = source.convert("RGBA")
    white = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
    white.alpha_composite(rgba)
    return white.convert("L")


def make_alpha_mask(source: Image.Image, cutoff: float = 230.0, feather: float = 40.0) -> Image.Image:
    """Turn dark artwork opaque and its near-white paper background transparent."""
    gray = np.asarray(_flatten_to_gray(source), dtype=np.float32)
    alpha = np.clip((cutoff - gray) * (255.0 / feather), 0, 255).astype(np.uint8)
    return Image.fromarray(alpha)


def fit_mask(alpha: Image.Image, size: int = 128, padding: int = 10) -> Image.Image:
    """Crop and fit an alpha mask into a centered square without changing its proportions."""
    alpha = alpha.convert("L")
    bbox = alpha.getbbox()
    if bbox is None:
        raise ValueError("Source artwork contains no dark silhouette")

    cropped = alpha.crop(bbox)
    available = size - 2 * padding
    scale = min(available / cropped.width, available / cropped.height)
    width = max(1, round(cropped.width * scale))
    height = max(1, round(cropped.height * scale))
    resized = cropped.resize((width, height), Image.Resampling.LANCZOS)

    canvas_alpha = Image.new("L", (size, size), 0)
    left = (size - width) // 2
    top = (size - height) // 2
    canvas_alpha.paste(resized, (left, top))

    result = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    result.putalpha(canvas_alpha)
    return result


def _face_ratio_sources(source_root: Path) -> dict[str, Image.Image]:
    matches = sorted((source_root / "Quick Capture").glob("Screenshot 2026-07-30 at 2.16.44*.png"))
    if not matches:
        raise FileNotFoundError("Missing Face/Face Ratio screenshot in Downloads/Quick Capture")

    sheet = Image.open(matches[0])
    width, height = sheet.size
    split = height // 2
    gray = np.asarray(_flatten_to_gray(sheet))
    bottom = height
    for y in range(split, height):
        if np.count_nonzero(gray[y] < 230) > width * 0.75:
            bottom = y
            break
    return {
        "reshape-face.png": sheet.crop((0, 0, width, split)),
        "reshape-ratio.png": sheet.crop((0, split, width, bottom)),
    }


def _source_images(source_root: Path) -> Iterable[tuple[str, Image.Image]]:
    for output_name, source_name in SOURCE_FILES.items():
        path = source_root / source_name
        if not path.exists():
            raise FileNotFoundError(path)
        yield output_name, Image.open(path)

    yield from _face_ratio_sources(source_root).items()


def build_all(source_root: Path, output_root: Path) -> list[Path]:
    output_root.mkdir(parents=True, exist_ok=True)
    outputs: list[Path] = []

    for output_name, source in _source_images(source_root):
        try:
            asset = fit_mask(make_alpha_mask(source))
        finally:
            source.close()
        output_path = output_root / output_name
        asset.save(output_path, optimize=True)
        outputs.append(output_path)

    if {path.name for path in outputs} != set(ASSET_NAMES):
        raise RuntimeError("Asset mapping did not produce the exact 11 required glyphs")
    return outputs


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-root", type=Path, default=Path("/Users/nguyenle/Downloads"))
    parser.add_argument(
        "--output-root",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "src" / "assets" / "face-glyphs",
    )
    args = parser.parse_args()

    outputs = build_all(args.source_root, args.output_root)
    for output in sorted(outputs):
        print(output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
