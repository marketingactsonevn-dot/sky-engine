#!/usr/bin/env python3
"""
MA TRẬN NGHIỆM THU NÚT «NHANH» — điều kiện để UI được bày nút, Boss duyệt 02/08.

So hai cách ra ảnh khổ vừa (cạnh dài 2560), 4 nhóm × 4 ảnh BCPP 44,8 MP:
  (a) chạy pipeline ở KHỔ GỐC rồi thu INTER_AREA về 2560   ← đường hôm nay
  (b) nạp ảnh Ở 2560 rồi chạy pipeline thẳng               ← đường «Nhanh»

Ngưỡng đạt cho TỪNG Ô: mean ≤ 1,0/255 và p99 ≤ 4/255. Mỗi ô tự kiểm «preset có đổi
ảnh không» trước khi tin con số — bẫy preset câm đã có tiền lệ (from_dict nuốt khoá lạ).

Chạy nối tiếp MỘT tiến trình (BiRefNet cache theo đường dẫn, chạy (a) rồi (b) cùng ảnh
liền nhau thì matte + landmark dùng chung — mọi Δ đo được là của riêng chuỗi pixel).
"""
from __future__ import annotations

import gc
import json
import sys
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))

import cv2                                    # noqa: E402
import numpy as np                            # noqa: E402
from retouch import background, masks, reshape, subject  # noqa: E402
from retouch import pipeline as PL            # noqa: E402
from retouch.params import RetouchParams      # noqa: E402

PHOTOS = [
    "BCPP_09072026_L1_12.JPG",
    "BCPP_16062026_L1_11.JPG",
    "BCPP_24062026_L1 - 22.JPG",
    "BCPP_03062026_L3_8.JPG",     # mặt 74% khung — ô nặng nhất, để cuối
]
DIR = ENGINE.parent / "Demo" / "Ảnh Raw demo"
LONG = 2560

LUTS = sorted((ENGINE.parent / "vendor" / "luts" / "melanin").glob("*.cube"))
LUT = str(LUTS[0]) if LUTS else ""

GROUPS = {
    # LUT: ánh xạ từng-pixel thuần — phải ≈ 0, chạy đầu để hiệu chỉnh thước.
    "lut":        {"color": {"lut_path": LUT, "lut_amount": 100.0}},
    "makeup":     {"makeup": {"lips": {"amount": 70.0, "finish": "tint", "edge_soft": 35.0}}},
    # blur_depth = 0 để cô lập biến số (mặc định 100 sẽ kéo thêm Depth Anything).
    "background": {"background": {"blur": 60.0, "blur_depth": 0.0}},
    "reshape":    {"reshape": {"jaw_l": -55.0, "jaw_r": -55.0,
                               "v_shape_l": -45.0, "v_shape_r": -45.0}},
}


def render_like_export(src: Path, params: dict, max_size: int | None) -> np.ndarray:
    """Đúng chuỗi render_file dựng: faces_at chung + subject.at chung + rs_caches từ nguồn."""
    bgr, _ = PL._load(src, max_size)
    p = RetouchParams.from_dict(params)
    t = PL._tuning()
    faces = PL.faces_at(src, max(bgr.shape[:2]), t)
    sub = None
    if background.needs_matte(p.background):
        coarse = PL.subject_at(src)
        if coarse is not None:
            sub = subject.at(coarse, bgr.shape[:2], guide=bgr,
                             ipd=(float(faces[0].ipd) if faces else None))
    rs = ([masks.MaskCache(bgr, f, t) for f in faces]
          if faces and not reshape.is_identity(p.reshape) else None)
    out = PL.apply(bgr, p, t, quality="exact", faces=faces,
                   backdrop=(background.measure(bgr)
                             if background.touched(p.background) else None),
                   subject_alpha=sub, skin_field=None, reshape_caches=rs)
    return out


def fit(img: np.ndarray, long_edge: int) -> np.ndarray:
    h, w = img.shape[:2]
    if max(h, w) <= long_edge:
        return img
    k = long_edge / max(h, w)
    return cv2.resize(img, (max(1, round(w * k)), max(1, round(h * k))),
                      interpolation=cv2.INTER_AREA)


def main() -> int:
    rows = []
    print(f"LUT dùng: {LUT or 'KHÔNG TÌM THẤY — ô lut sẽ hỏng'}")
    for name in PHOTOS:
        src = DIR / name
        for group, preset in GROUPS.items():
            t0 = time.perf_counter()
            a_full = render_like_export(src, preset, None)
            t_a = time.perf_counter() - t0
            a = fit(a_full, LONG)

            # TỰ KIỂM PRESET CÂM: (a) phải khác ảnh gốc thu về cùng khổ.
            base, _ = PL._load(src, None)
            base_fit = fit(base, LONG)
            eff = float(np.abs(a - base_fit).max()) * 255.0
            del a_full, base, base_fit
            gc.collect()

            t0 = time.perf_counter()
            b = render_like_export(src, preset, LONG)
            t_b = time.perf_counter() - t0

            if a.shape != b.shape:
                rows.append({"photo": name, "group": group, "khop_kho": False,
                             "shape_a": list(a.shape), "shape_b": list(b.shape)})
                print(f"  {name[:14]} · {group:10s}  KHÁC KHỔ {a.shape} vs {b.shape}")
                del a, b
                gc.collect()
                continue

            d = np.abs(a.astype(np.float64) - b.astype(np.float64)) * 255.0
            row = {"photo": name, "group": group, "khop_kho": True,
                   "mean": float(d.mean()), "p99": float(np.percentile(d, 99)),
                   "max": float(d.max()), "hieu_ung_max": eff,
                   "t_a_s": round(t_a, 1), "t_b_s": round(t_b, 1),
                   "dat": bool(d.mean() <= 1.0 and np.percentile(d, 99) <= 4.0),
                   "preset_cam": bool(eff < 1.0)}
            rows.append(row)
            tag = "ĐẠT " if row["dat"] else "HỎNG"
            cam = "  ⚠️PRESET CÂM" if row["preset_cam"] else ""
            print(f"  {tag} {name[:14]} · {group:10s} mean={row['mean']:.3f} "
                  f"p99={row['p99']:.2f} max={row['max']:.1f} "
                  f"| hiệu ứng {eff:.1f}/255 | (a) {t_a:.0f}s → (b) {t_b:.1f}s{cam}")
            del a, b, d
            gc.collect()

    out = Path(__file__).parent / "ma_tran_nhanh-ketqua.json"
    out.write_text(json.dumps(rows, indent=1))
    good = [r for r in rows if r.get("khop_kho")]
    ok = all(r["dat"] and not r["preset_cam"] for r in good) and len(good) == len(rows)
    print("=" * 70)
    print(f"{'ĐẠT HẾT' if ok else 'CÓ Ô KHÔNG ĐẠT'} — {sum(r.get('dat', False) for r in rows)}"
          f"/{len(rows)} ô đạt · kết quả thô → {out}")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
