#!/usr/bin/env python3
"""
Vân tay pixel của một bản mã — dụng cụ chuẩn cho bất biến "tối ưu không được đổi ảnh".

    engine/.venv/bin/python bench/px_capture.py capture <nhãn>        # render ca chuẩn, lưu sha256 + .npy
    engine/.venv/bin/python bench/px_capture.py capture <nhãn> --full # thêm ca KHỔ ĐẦY 45 MP (~1 phút)
    engine/.venv/bin/python bench/px_capture.py diff <nhãn1> <nhãn2>  # so hai lần chụp

Cách dùng khi tối ưu: capture TRƯỚC khi sửa → sửa → capture SAU → diff phải ra «0 pixel
lệch». Đã dùng 02/08 để nghiệm thu một đợt tối ưu render (17 ca, kể cả 45 MP) lẫn mẻ pmap.

Chứng đối chiếu nằm ngay trong capture: ca `realistic` và `reshape_manh` PHẢI khác nhau
(in max|Δ| ra); nếu chúng bằng nhau thì phép so đang mù và mọi số 0 khác đều vô giá trị.

Kết quả rơi vào `bench/pxcap/<nhãn>/` (mỗi ca một .npy ~20 MB) — KHÔNG commit thư mục đó;
đặt biến môi trường `PXCAP_DIR` nếu muốn trút ra chỗ khác.
"""
import os
import sys
import json
import hashlib
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "bench"))

import numpy as np                                    # noqa: E402
from retouch import pipeline                          # noqa: E402
from retouch.params import RetouchParams            # noqa: E402
from profile_drag import realistic, PHOTOS_DIR        # noqa: E402

OUT_ROOT = Path(os.environ.get("PXCAP_DIR") or (Path(__file__).resolve().parent / "pxcap"))

PHOTOS = [
    "BCPP_03062026_L3_8.JPG",       # mặt LỚN (74% khung) — hộp hàng rào gần cả khung
    "BCPP_09072026_L1_12.JPG",      # mặt nhỏ (27%) — hộp cắt được nhiều nhất
    "BCPP_16062026_L1_11.JPG",
    "BCPP_24062026_L1 - 22.JPG",
]


def _presets() -> dict:
    """Các ca render. Mỗi ca đụng một đường mã render khác nhau."""
    p_manh = realistic(reshape_on=True)
    # Kéo mạnh tay để đụng: rigidify iris (đường hộp mới), occlusion, protect box.
    p_manh.reshape.eye_size_l = 40.0
    p_manh.reshape.eye_size_r = 40.0
    p_manh.reshape.v_shape_l = 40.0
    p_manh.reshape.v_shape_r = 40.0
    p_manh.reshape.face_l = -30.0
    p_manh.reshape.face_r = -30.0
    p_manh.reshape.nose_width = -30.0
    p_manh.reshape.jaw = 40.0

    return {
        "identity": RetouchParams(),                    # thoát sớm — bắt hỏng thô
        "realistic": realistic(reshape_on=True),        # chuỗi đầy đủ, biên độ thật
        "reshape_manh": p_manh,                         # đường iris/occlusion/protect hộp
        "mau_only": realistic(reshape_on=False),        # chỉ màu — đường memo trúng
    }


def capture(label: str, with_full: bool) -> None:
    out = OUT_ROOT / label
    out.mkdir(parents=True, exist_ok=True)
    manifest = {}
    presets = _presets()

    for name in PHOTOS:
        path = PHOTOS_DIR / name
        if not path.exists():
            print(f"  BỎ QUA {name} — không có file")
            continue
        s = pipeline.Session(path, 1600).warm()
        short = name.split("_")[1] if "_" in name else name
        for pn, params in presets.items():
            img = s.render(params)
            key = f"{short}.{pn}"
            h = hashlib.sha256(np.ascontiguousarray(img).tobytes()).hexdigest()
            np.save(out / f"{key}.npy", img)
            manifest[key] = {"sha": h, "shape": list(img.shape)}
            print(f"  {key:28s} {img.shape[1]}x{img.shape[0]}  {h[:16]}")
        # CHỨNG ĐỐI CHIẾU: hai preset khác nhau phải ra ảnh khác nhau.
        a = np.load(out / f"{short}.realistic.npy")
        b = np.load(out / f"{short}.reshape_manh.npy")
        d = float(np.abs(a - b).max())
        manifest[f"{short}.__doi_chieu__"] = d
        print(f"  {short}: đối chiếu realistic vs manh  max|Δ| = {d:.4f}"
              f"  {'← CÓ NHẠY' if d > 0 else '← MÙ, KHÔNG TIN ĐƯỢC'}")
        del s

    if with_full:
        # Khổ ĐẦY ĐỦ, một ảnh, preset realistic — hộp/kernel ở thang 45 MP khác hẳn 1600px.
        path = PHOTOS_DIR / PHOTOS[0]
        s = pipeline.Session(path, None).warm()
        img = s.render(presets["realistic"])
        h = hashlib.sha256(np.ascontiguousarray(img).tobytes()).hexdigest()
        # 45 MP float32 = ~540 MB — chỉ lưu sha và bản thu gọn uint16 để chẩn đoán thô.
        np.save(out / "full.realistic.small.npy", img[::8, ::8].copy())
        manifest["full.realistic"] = {"sha": h, "shape": list(img.shape)}
        print(f"  full.realistic              {img.shape[1]}x{img.shape[0]}  {h[:16]}")
        del s, img

    (out / "manifest.json").write_text(json.dumps(manifest, indent=1))
    print(f"ĐÃ LƯU {label} → {out}")


def diff(a: str, b: str) -> int:
    ma = json.loads((OUT_ROOT / a / "manifest.json").read_text())
    mb = json.loads((OUT_ROOT / b / "manifest.json").read_text())
    bad = 0
    for key in sorted(set(ma) & set(mb)):
        if key.endswith("__doi_chieu__"):
            continue
        ha, hb = ma[key]["sha"], mb[key]["sha"]
        if ha == hb:
            print(f"  KHỚP  {key}")
            continue
        bad += 1
        fa, fb = OUT_ROOT / a / f"{key}.npy", OUT_ROOT / b / f"{key}.npy"
        if fa.exists() and fb.exists():
            xa, xb = np.load(fa), np.load(fb)
            if xa.shape != xb.shape:
                print(f"  LỆCH  {key}: KHÁC KHỔ {xa.shape} vs {xb.shape}")
            else:
                d = np.abs(xa - xb)
                print(f"  LỆCH  {key}: {int((d > 0).sum())} px, max|Δ|={float(d.max()):.6f}")
        else:
            print(f"  LỆCH  {key}: sha khác (không có .npy để đo)")
    print("KẾT LUẬN:", "0 pixel lệch — ĐẠT" if bad == 0 else f"{bad} ca lệch — KHÔNG ĐẠT")
    return bad


if __name__ == "__main__":
    if sys.argv[1] == "capture":
        capture(sys.argv[2], "--full" in sys.argv)
    else:
        sys.exit(diff(sys.argv[2], sys.argv[3]))
