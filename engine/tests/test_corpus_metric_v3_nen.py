#!/usr/bin/env python3
"""
THƯỚC CORPUS BẢN 3 — dải nền «sát silhouette» đo từ MÉP CHỦ THỂ, không từ vòng oval (Q1/E4, 26/09).

Bản 2 đo `bg_peak_ipd` trên nền cách VÒNG OVAL MESH ≥ `protect.BG_FADE_IN`. Tóc đi theo mặt (03/08)
và đuôi trường kéo tóc (04/08), nên mép ĐANG DỊCH là mép tóc/da — vòng oval nằm thụt vào trong đó
0,4–0,9 IPD. Thước bản 2 vì thế chấm cả nền KỀ tóc (1–9 px ngoài mép tóc ở 19/24 pixel đỉnh dò
26/09), thứ trường liên tục buộc phải dời theo. Bản 3 đo từ `ctx.zone` (mọi pixel không-nền).

MỖI MỤC CÓ ĐỐI CHỨNG (luật của `test_corpus_metrics_headpose.py`):
  ① ÂM — trường tổng hợp chỉ dời chủ thể + dải 0,45 IPD sát mép: thước bản 3 đọc 0, thước bản 2
     (`bg_peak_oval_ipd`) đỏ ⇒ đây đúng là chỗ hai thước khác nhau.
  ② DƯƠNG — trường dời nền XA mép (≥ 0,5 IPD): thước bản 3 phải đỏ đúng biên độ.
  ③ DƯƠNG TRÊN TRƯỜNG THẬT — công thức 7 (đuôi còn kéo phông) phải VẪN ĐỎ trên thước bản 3:
     thước mới không tẩy trắng hình học cũ. Công thức 8 xanh, biên độ mặt không đổi.

Ảnh: `ffhq_04686` (calibration, tóc dày tràn xa oval, tường cam sát đầu) và `ffhq_12008`
(calibration, tấm biển màu da góc phải — mảnh `body` rời khỏi người mà hàng rào bản 8 phải loại).

Chạy:  engine/.venv/bin/python engine/tests/test_corpus_metric_v3_nen.py   (~30 s)
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "bench" / "corpus"))

from retouch import protect, tuning                                  # noqa: E402
from retouch.params import PIPELINE_VERSION_BAN_8, PIPELINE_VERSION_MAT_LON_RAW_SAU  # noqa: E402

ANH = "ffhq_04686"
ANH_BIEN = "ffhq_12008"
#: Cổng nền của `verdict()`. Chép lại CHỦ Ý — ai hạ cổng bên `metrics.GATES` thì mục cuối lộ ra.
CONG_NEN = 2.0
#: Biên độ trường tổng hợp, %IPD — cỡ đỉnh nền thật của nhóm viền (bản 7: 4,7–6,7).
A = 5.0
#: Thanh không cặp: trường giả không phải đi qua `raw_peak_of` của phép đo đối xứng.
THANH_GIA = "forehead_height"


def _ctx(X, M, iid):
    es = {e.id: e for e in M.load()}
    e = es.get(iid)
    if e is None or not e.abspath().exists():
        return None
    assert e.split == "calibration", f"{iid}: chỉ đo trên calibration (holdout không bao giờ)"
    protect.reset()
    c = X._load_ctx(e, tuning.EngineTuning())
    return c if (c is not None and c.ok) else None


def _do_voi_truong(X, ctx, u):
    """`measure_slider` trên trường DỰNG SẴN: dời mọi pixel theo x một lượng `A·u` (%IPD)."""
    ipd = float(ctx.face.ipd)
    dx = (A / 100.0 * ipd * u).astype(np.float32)
    dy = np.zeros_like(dx)
    that = X.field_of
    X.field_of = lambda *a, **k: (dx, dy)
    try:
        return X.measure_slider(ctx, THANH_GIA, recipe_version=PIPELINE_VERSION_BAN_8)
    finally:
        X.field_of = that


def _chay() -> list[tuple[str, bool, str]]:
    ra: list[tuple[str, bool, str]] = []
    try:
        import manifest as M
        import metrics as X
    except Exception as e:                                           # pragma: no cover
        return [("nạp được thước corpus", False, f"{e!r}")]

    ra.append(("thước bản 3 và có dòng `METRIC_CHANGES`",
               X.METRIC_VERSION == 3 and 3 in X.METRIC_CHANGES, f"bản {X.METRIC_VERSION}"))
    ra.append(("cổng nền trong file này khớp `metrics.GATES`",
               abs(float(X.GATES["bg_peak_ipd"]) - CONG_NEN) < 1e-9, f"{X.GATES['bg_peak_ipd']}"))

    ctx = _ctx(X, M, ANH)
    if ctx is None:
        return ra + [(f"[{ANH}] nạp được ảnh corpus — KHÔNG coi là đạt", False, "thiếu ảnh")]
    bg = ctx.zone == X.ZONE_BG
    ra.append(("`bg_dist` = 0 ngoài nền, > 0 trong nền",
               float(ctx.bg_dist[~bg].max()) == 0.0 and float(ctx.bg_dist[bg].min()) > 0.0,
               f"max ngoài nền {float(ctx.bg_dist[~bg].max())}"))

    # ① ÂM: chủ thể + dải sát mép dời A, tắt tuyến tính 0,20 → 0,44 IPD, nền xa đứng yên.
    u = np.clip((0.44 - ctx.bg_dist) / 0.24, 0.0, 1.0)
    r = _do_voi_truong(X, ctx, u)
    ra.append(("① âm: chỉ dải sát silhouette dời ⇒ thước bản 3 đọc ~0",
               r["bg_peak_ipd"] < 0.01, f"bg_peak_ipd {r['bg_peak_ipd']:.4f}"))
    ra.append(("① đối chứng: CHÍNH trường ấy làm thước bản 2 (oval) đỏ",
               r["bg_peak_oval_ipd"] > CONG_NEN, f"bg_peak_oval_ipd {r['bg_peak_oval_ipd']:.3f}"))
    ra.append(("① dải sát mép vẫn được ghi (không mất thông tin)",
               abs(r["bg_near_peak_ipd"] - A) < 0.01, f"bg_near_peak_ipd {r['bg_near_peak_ipd']:.3f}"))

    # ② DƯƠNG: chỉ nền cách mép ≥ 0,5 IPD dời A.
    r = _do_voi_truong(X, ctx, (ctx.bg_dist >= 0.5).astype(np.float32))
    ra.append(("② dương: nền xa mép dời ⇒ thước bản 3 đỏ đúng biên độ",
               abs(r["bg_peak_ipd"] - A) < 0.01, f"bg_peak_ipd {r['bg_peak_ipd']:.3f}"))

    # ③ TRƯỜNG THẬT: công thức 7 vẫn đỏ, công thức 8 xanh, biên độ mặt giữ nguyên.
    for iid, c in ((ANH, ctx), (ANH_BIEN, None)):
        if c is None:
            c = _ctx(X, M, iid)
            if c is None:
                ra.append((f"[{iid}] nạp được ảnh corpus — KHÔNG coi là đạt", False, "thiếu ảnh"))
                continue
        r7 = X.measure_slider(c, "face_width_l", recipe_version=PIPELINE_VERSION_MAT_LON_RAW_SAU)
        r8 = X.measure_slider(c, "face_width_l", recipe_version=PIPELINE_VERSION_BAN_8)
        ra.append((f"③ [{iid}] công thức 7 VẪN đỏ trên thước bản 3 (không tẩy trắng)",
                   r7["bg_peak_ipd"] > CONG_NEN, f"{r7['bg_peak_ipd']:.3f} %IPD"))
        ra.append((f"③ [{iid}] công thức 8: nền xa ≤ cổng",
                   r8["bg_peak_ipd"] <= CONG_NEN, f"{r8['bg_peak_ipd']:.3f} %IPD"))
        ra.append((f"③ [{iid}] biên độ mặt 7 = 8 (không đóng băng hiệu ứng)",
                   abs(r7["amp_ipd_pct"] - r8["amp_ipd_pct"]) < 1e-3 and r8["fold_pixels"] == 0,
                   f"amp {r7['amp_ipd_pct']:.3f} / {r8['amp_ipd_pct']:.3f}, fold {r8['fold_pixels']}"))
    return ra


def test_corpus_metric_v3_nen():
    xau = [r for r in _chay() if not r[1]]
    assert not xau, "; ".join(f"{n}: {d}" for n, _, d in xau)


def main() -> int:
    rows = _chay()
    for ten, ok, chi_tiet in rows:
        print(f"  [{'  ok  ' if ok else ' HỎNG '}] {ten:70s} {chi_tiet}")
    xau = [r for r in rows if not r[1]]
    print("ĐẠT" if not xau else f"HỎNG — {len(xau)}/{len(rows)} mục")
    return 0 if not xau else 1


if __name__ == "__main__":
    raise SystemExit(main())
