#!/usr/bin/env python3
"""
THƯỚC CORPUS PHIÊN BẢN 2 — ghim phép sửa phân loại của QA-01 (18/09/2026).

VÌ SAO FILE NÀY TỒN TẠI. `bench/corpus/metrics.py` đổi NGHĨA của hai chỉ số cho bốn slider
(`head_pitch/yaw/roll` và `face_size`), thêm `iris_follow_px`/`teeth_follow_px`, thêm
`METRIC_VERSION`, và `baseline.compare` học cách từ chối so hai bảng khác thước. Sau lượt rà
soát đối kháng 18/09 thì KHÔNG MỘT DÒNG NÀO trong đó có người gọi trong bộ kiểm:
  · `test_reshape_regression.py` §1.8 chỉ mượn `ImageCtx` / `measure_preview_export` / `STRESS`;
  · tầng 3 — chỗ DUY NHẤT gọi `metrics.run` — nay dừng TRƯỚC khi đo, vì mốc trên đĩa chốt
    02/08 không đóng dấu thước (đọc là phiên bản 1) còn mã là phiên bản 2.
Tức cùng một lượt vừa đổi thước vừa tắt cái cổng đáng lẽ canh thước. Chính chú thích của
`metrics.IRIS_SCALED` lại dẫn «`tests/test_corpus_metrics_headpose.py` ghim điều đó» — một lời
dẫn tới file KHÔNG TỒN TẠI. File này là file đó.

MỖI MỤC ĐỀU CÓ ĐỐI CHỨNG DƯƠNG: thước CŨ phải ĐỎ ở đúng chỗ thước MỚI xanh, nếu không thì phép
sửa không sửa gì. Đối chứng lấy ngay trong một tiến trình, không cần cây thứ hai — thước cũ của
Head Pose chính là `max|d|` trong mống mắt, mà phiên bản 2 vẫn ghi lại dưới tên `iris_follow_px`.

ĐO 18/09 (khổ corpus 1024, `BCPP_03062026_L3_8` và `demo_train_27`), cổng `verdict()` là 0,5 px:
    slider       iris_px MỚI   iris_px CŨ (= follow)   teeth_follow
    head_yaw       0,3234            10,8905              7,5571 (dt_27)
    head_pitch     0,1806            10,0368              6,9253
    head_roll      0,0265             9,0473              5,8429
    face_size      0,0164 (đồng dạng) 1,0950 (rigid)      —
Sáu dòng đỏ vĩnh viễn của lượt 446 ảnh 25/08 (iris 9,1–9,6 · teeth 7,8–10,1) là ĐÚNG HÀNH VI
THIẾT KẾ CŨ, không phải hồi quy sản phẩm — đó là lý do phải sửa chỗ PHÂN LOẠI.

Chạy:  engine/.venv/bin/python engine/tests/test_corpus_metrics_headpose.py   (~1 phút, 2 ảnh)
       hoặc `pytest engine/tests/test_corpus_metrics_headpose.py`
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "bench" / "corpus"))

from retouch import core, protect, reshape, tuning       # noqa: E402
from retouch.params import PIPELINE_VERSION_HEADPOSE_CANONICAL  # noqa: E402

STUDIO = ROOT.parent / "Demo" / "Ảnh Raw demo"
#: Ảnh đối chứng chuẩn của cả kho — mống mắt rõ, chính diện. KHÔNG có răng lộ, nên phần răng đo
#: trên ảnh thứ hai.
ANH_MAT = "BCPP_03062026_L3_8.JPG"
#: Ảnh nhiều răng nhất trong bộ demo (`test_makeup_gates.py`: dt_27 diện tích răng 0,0957 IPD²,
#: lớn nhất trong 54 ảnh) — cần một ảnh THẬT SỰ có răng thì hợp đồng «răng đi theo» mới đo được.
ANH_RANG = "demo_train_27.JPG"

#: Cổng «giữ HÌNH» của `verdict()`. Chép lại ở đây CHỦ Ý: nếu ai hạ cổng bên `metrics.GATES` thì
#: file này vẫn đòi đúng con số đã duyệt, và chênh lệch sẽ lộ ra ở mục cuối.
CONG_GIU_HINH_PX = 0.5
#: «Đã dịch» — cùng con số 1e-4 mà bộ kiểm §1.5 dùng cho hai gate «kéo … đi cùng».
SAN_DI_THEO_PX = 1e-4
#: Đối chứng dương phải ĐỎ RÕ RỆT, không đỏ sát mép: thước cũ đo được 9,0–10,9 px trên cổng 0,5.
BOI_DOI_CHUNG = 5.0
#: Bản công thức mọi phép đo ở file này chạy: đường Head Pose chính tắc (bản 6), nơi hợp đồng «giữ
#: hình + đi theo» đang sống. Gọi TÊN — `metrics` không có bản mặc định (xem `metrics._recipe`).
CONG_THUC = PIPELINE_VERSION_HEADPOSE_CANONICAL


def _ctx(X, ten: str):
    f = STUDIO / ten
    if not f.exists():
        return None
    bgr = core.imread(str(f))
    if bgr is None:
        return None
    protect.reset()
    c = X.build_ctx(ten, bgr, tuning.EngineTuning())
    return c if (c is not None and c.ok) else None


def _thuoc_dong_dang(X, ra: list) -> None:
    """
    `allow_scale=True` CHỈ được nuốt đúng MỘT hệ số phóng ĐỀU — không hơn.

    Không dùng ảnh: bốn trường tổng hợp dưới đây có đáp số ĐÓNG, nên mục này không phụ thuộc
    landmark, phân vùng hay máy. Với một đĩa bán kính r quanh gốc và trường kéo giãn
    `sx` theo trục x: hệ số đồng dạng tối ưu là (sx+1)/2 và dư lượng RMS đúng bằng
    |sx−1|/2 · r/√2. Đó là con số mục «KHÔNG ĐỀU» phải vượt cổng, và nó vượt vì hình tròn
    thành ELLIPSE — đúng cái mà thước giữ-hình sinh ra để bắt.
    """
    n = 121
    yy, xx = np.mgrid[0:n, 0:n]
    cx = cy = (n - 1) / 2.0
    X0, Y0 = xx - cx, yy - cy
    r = 26.0                                   # cỡ bán kính mống mắt thật ở khổ 1024 (đo 26,0 px)
    vung = (X0 ** 2 + Y0 ** 2) <= r ** 2
    z = np.zeros((n, n), np.float32)

    def du(ux, uy, cho_phong):
        return X._rigid_residual(np.asarray(ux, np.float32), np.asarray(uy, np.float32),
                                 vung, allow_scale=cho_phong)

    # (a) PHÓNG ĐỀU 1,10 — thước đồng dạng phải thấy ~0, thước rigid phải thấy rõ.
    a_sim, a_rig = du(0.10 * X0, 0.10 * Y0, True), du(0.10 * X0, 0.10 * Y0, False)
    ra.append(("đồng dạng: phóng ĐỀU ×1,10 ⇒ dư lượng ~0", a_sim <= 0.01, f"{a_sim:.4f} px"))
    ra.append(("đối chứng dương: chính trường ấy làm thước RIGID đỏ",
               a_rig >= CONG_GIU_HINH_PX, f"rigid {a_rig:.4f} px (cổng {CONG_GIU_HINH_PX})"))

    # (b) KHÔNG ĐỀU sx=1,10 sy=1,00 — thước đồng dạng vẫn PHẢI đỏ (tròn hoá ellipse).
    b_sim = du(0.10 * X0, np.zeros_like(Y0), True)
    ly_thuyet = 0.10 / 2.0 * r / np.sqrt(2.0)
    ra.append(("đồng dạng KHÔNG nuốt co dãn không đều (sx 1,10 / sy 1,00)",
               b_sim >= CONG_GIU_HINH_PX,
               f"{b_sim:.4f} px (lý thuyết {ly_thuyet:.4f}, cổng {CONG_GIU_HINH_PX})"))
    ra.append(("đồng dạng: số đo khớp đáp số đóng trong 5 %",
               abs(b_sim - ly_thuyet) <= 0.05 * ly_thuyet, f"lệch {b_sim - ly_thuyet:+.4f} px"))

    # (c) XOAY THUẦN 5° — cả hai thước phải thấy ~0 (xoay là phần được phép của cả hai).
    th = np.radians(5.0)
    c_sim = du(np.cos(th) * X0 - np.sin(th) * Y0 - X0,
               np.sin(th) * X0 + np.cos(th) * Y0 - Y0, True)
    ra.append(("đồng dạng: xoay thuần 5° ⇒ dư lượng ~0", c_sim <= 0.01, f"{c_sim:.4f} px"))

    # (d) LẬT GƯƠNG — phép sửa dấu phản xạ (`sv[-1] *= -1`) phải giữ cho LẬT là một cái HỎNG LỚN.
    # Không có dòng đó thì hệ số phóng nhận dấu của một phép phản xạ và dư lượng tụt xuống — tức
    # một trường lộn mặt sẽ được chấm là «giữ hình». Đáp số đóng ở đây: hệ số tối ưu bằng 0 nên
    # dư lượng đúng bằng r/√2 ≈ 18,4 px.
    d_sim = du(-2.0 * X0, np.zeros_like(Y0), True)
    ra.append(("đồng dạng: trường LẬT GƯƠNG vẫn là hỏng lớn (dấu phản xạ được sửa đúng)",
               d_sim >= r / np.sqrt(2.0) * 0.9, f"{d_sim:.4f} px (chờ ≈ {r / np.sqrt(2.0):.2f})"))


def _chay() -> list[tuple[str, bool, str]]:
    ra: list[tuple[str, bool, str]] = []
    try:
        import metrics as X
    except Exception as e:                                       # pragma: no cover
        return [("nạp được thước corpus", False, f"{e!r}")]

    # ── 0. RỌ PHẢI ĐỌC TỪ NGUỒN, VÀ KHÔNG ĐƯỢC RỖNG ───────────────────────────────────────
    # Một `frozenset()` rỗng làm MỌI mục dưới đây xanh mà không đo gì — đúng kiểu hỏng câm mà
    # cả đợt này sinh ra để chặn.
    ra.append(("rọ HEADPOSE đọc thẳng từ `reshape.HEADPOSE_KEYS` và không rỗng",
               X.HEADPOSE == frozenset(reshape.HEADPOSE_KEYS) and len(X.HEADPOSE) == 3,
               f"{sorted(X.HEADPOSE)}"))
    ra.append(("rọ IRIS_SCALED chứa `face_size`", "face_size" in X.IRIS_SCALED,
               f"{sorted(X.IRIS_SCALED)}"))
    ra.append(("phiên bản thước có dòng giải thích trong `METRIC_CHANGES`",
               X.METRIC_VERSION in X.METRIC_CHANGES,
               f"phiên bản {X.METRIC_VERSION}"))

    # ── 1. THƯỚC ĐỒNG DẠNG — đáp số đóng, không cần ảnh ────────────────────────────────────
    _thuoc_dong_dang(X, ra)

    # ── 2. HEAD POSE TRÊN ẢNH THẬT: GIỮ HÌNH + PHẢI ĐI THEO ───────────────────────────────
    ctx = _ctx(X, ANH_MAT)
    if ctx is None:
        ra.append((f"[{ANH_MAT}] nạp được ảnh — KHÔNG coi là đạt", False, "thiếu ảnh mẫu"))
    else:
        for sl in sorted(X.HEADPOSE):
            r = X.measure_slider(ctx, sl, recipe_version=CONG_THUC)
            iris, follow = r["iris_px"], r["iris_follow_px"]
            ra.append((f"[{sl}] mống mắt GIỮ HÌNH ≤ {CONG_GIU_HINH_PX} px (dư lượng rigid)",
                       iris <= CONG_GIU_HINH_PX, f"iris_px {iris:.4f}"))
            ra.append((f"[{sl}] mống mắt PHẢI đi theo khối đầu (> {SAN_DI_THEO_PX})",
                       follow is not None and follow > SAN_DI_THEO_PX,
                       f"iris_follow_px {follow:.4f}" if follow is not None else "None"))
            # ĐỐI CHỨNG DƯƠNG: `iris_follow_px` CHÍNH LÀ con số thước cũ ghi vào `iris_px`.
            ra.append((f"[{sl}] đối chứng dương: thước CŨ đỏ ≥ {BOI_DOI_CHUNG}× cổng ở đúng ô này",
                       follow is not None and follow >= BOI_DOI_CHUNG * CONG_GIU_HINH_PX,
                       f"thước cũ {follow:.3f} px trên cổng {CONG_GIU_HINH_PX}"))
            ra.append((f"[{sl}] răng KHÔNG bị chấm «đứng yên» (hợp đồng sai đã gỡ)",
                       r["teeth_px"] is None, f"teeth_px {r['teeth_px']}"))

        # ── 3. face_size: thước ĐỒNG DẠNG, và thước rigid cũ đỏ trên CÙNG MỘT trường ──────
        r = X.measure_slider(ctx, "face_size", recipe_version=CONG_THUC)
        ra.append((f"[face_size] mống mắt giữ hình ≤ {CONG_GIU_HINH_PX} px (thước đồng dạng)",
                   r["iris_px"] <= CONG_GIU_HINH_PX, f"iris_px {r['iris_px']:.4f}"))
        dx, dy = X.field_of(ctx.bgr.shape[:2], ctx.face, X.ReshapeParams(face_size=X.SLIDER_MAX),
                            ctx.t, ctx.mc, recipe_version=CONG_THUC)
        parts = ctx.iris_parts or ((ctx.iris,) if ctx.iris.any() else ())
        rigid = max((X._rigid_residual(dx, dy, p, allow_scale=False) for p in parts), default=0.0)
        ra.append(("[face_size] đối chứng dương: thước RIGID cũ đỏ trên CHÍNH trường ấy",
                   rigid > CONG_GIU_HINH_PX, f"rigid {rigid:.4f} px / đồng dạng "
                                             f"{r['iris_px']:.4f} px"))
        ra.append(("[face_size] KHÔNG ghi hai khoá «đi theo» (chỉ Head Pose mới có)",
                   "iris_follow_px" not in r and "teeth_follow_px" not in r, ""))

    # ── 4. RĂNG PHẢI ĐI THEO — cần một ảnh THẬT SỰ có răng ───────────────────────────────
    ctxr = _ctx(X, ANH_RANG)
    if ctxr is None:
        ra.append((f"[{ANH_RANG}] nạp được ảnh — KHÔNG coi là đạt", False, "thiếu ảnh mẫu"))
    elif ctxr.teeth is None or not ctxr.teeth.any():
        ra.append((f"[{ANH_RANG}] ảnh này phải CÓ răng thì mục răng mới có nghĩa", False,
                   "mặt nạ răng rỗng — đổi ảnh, đừng bỏ qua mục này"))
    else:
        for sl in sorted(X.HEADPOSE):
            tf = X.measure_slider(ctxr, sl, recipe_version=CONG_THUC)["teeth_follow_px"]
            ra.append((f"[{sl}] răng PHẢI đi theo khối đầu (> {SAN_DI_THEO_PX})",
                       tf is not None and tf > SAN_DI_THEO_PX,
                       f"teeth_follow_px {tf:.4f}" if tf is not None else "None"))

    # ── 5. CỔNG Ở ĐÂY PHẢI LÀ CỔNG CỦA KHO ───────────────────────────────────────────────
    ra.append(("cổng giữ-hình trong file này khớp `metrics.GATES`",
               abs(float(X.GATES["iris_px"]) - CONG_GIU_HINH_PX) < 1e-9,
               f"GATES['iris_px'] = {X.GATES['iris_px']}"))
    ra.append(("sàn «đã đi theo» khớp `metrics.FOLLOW_MIN_PX`",
               abs(float(X.FOLLOW_MIN_PX) - SAN_DI_THEO_PX) < 1e-12, f"{X.FOLLOW_MIN_PX}"))
    return ra


def test_corpus_metrics_headpose():
    xau = [r for r in _chay() if not r[1]]
    assert not xau, "; ".join(f"{n}: {d}" for n, _, d in xau)


def main() -> int:
    rows = _chay()
    print("=" * 112)
    for ten, ok, chi_tiet in rows:
        print(f"  [{'  ok  ' if ok else ' HỎNG '}] {ten:74s} {chi_tiet}")
    xau = [r for r in rows if not r[1]]
    print("=" * 112)
    print("ĐẠT" if not xau else f"HỎNG — {len(xau)}/{len(rows)} mục")
    return 0 if not xau else 1


if __name__ == "__main__":
    raise SystemExit(main())
